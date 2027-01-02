import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Me, Role, SecondFactorSetup } from '@interior-studio/contracts';
import { newId } from '@interior-studio/core';
import { inject, vi } from 'vitest';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import type { DbAccount } from '../src/db/setup';
import type { AiProvider } from '../src/modules/assistant/provider';
import { InvitationsService } from '../src/modules/orgs/invitations.service';
import { totp } from './totp';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = randomBytes(12).toString('hex');
export const newEmail = () => `${newId()}@test.invalid`;

// Testdateien laufen gleichzeitig. Gleiche Adressen würden sich gegenseitig ausbremsen.
const network = `10.${randomBytes(2).join('.')}`;
let lastAddress = 0;

interface ServerOptions {
  /** Eine andere Datenbank als die gemeinsame. */
  urls?: Record<DbAccount, string>;
  AUTH_SECRET?: string;
  /** Gehört dann dem Test und bleibt beim Beenden liegen. */
  FILES_FOLDER?: string;
  ai?: AiProvider;
}

/** Der echte Server gegen das echte PostgreSQL, nur ohne Netzwerk dazwischen. */
export async function startServer({ urls = inject('urls'), ai, ...overrides }: ServerOptions = {}) {
  const mailFolder = mkdtempSync(path.join(tmpdir(), 'istudio-post-'));
  const filesFolder = mkdtempSync(path.join(tmpdir(), 'istudio-dateien-'));
  const env = {
    PUBLIC_URL: ORIGIN,
    DATABASE_APP_URL: urls.istudio_app,
    DATABASE_AUTH_URL: urls.istudio_auth,
    AUTH_SECRET: randomBytes(32).toString('hex'),
    MAIL_FOLDER: mailFolder,
    FILES_FOLDER: filesFolder,
    ...overrides,
  };
  const { app, routes } = await createApp(readConfig(env), ai && { ai });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  const mails = (to: string) =>
    readdirSync(mailFolder)
      .sort()
      .map((file) => readFileSync(path.join(mailFolder, file), 'utf8'))
      .filter((text) => text.startsWith(`An: ${to}\n`));

  /** Schlüssel aus dem Link der neuesten E-Mail. */
  const mailedToken = (to: string) =>
    vi.waitFor(() => {
      const token = /#\/(?:einladung|passwort)\/(\S+)/.exec(mails(to).at(-1) ?? '')?.[1];
      if (!token) throw new Error('Noch keine E-Mail');
      return token;
    });

  /** Ein Browser: eigene Cookies und eigene Netzwerkadresse. */
  function newClient(remoteAddress = `${network}.${++lastAddress}`) {
    const cookies = new Map<string, string>();
    return {
      cookies,
      async send(
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
        url: string,
        body: object = {},
        headers = {},
      ) {
        const response = await app.inject({
          method,
          url: `/api/${url}`,
          remoteAddress,
          headers: {
            origin: ORIGIN,
            cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
            ...headers,
          },
          ...(method === 'GET' ? {} : { payload: body }),
        });
        for (const { name, value, maxAge } of response.cookies) {
          if (value && maxAge !== 0) cookies.set(name, value);
          else cookies.delete(name);
        }
        return {
          status: response.statusCode,
          // Inhalte sind keine Antwort in JSON.
          body: (/json/.test(String(response.headers['content-type']))
            ? response.json()
            : undefined) as never,
          bytes: response.rawPayload,
          text: response.body,
          headers: response.headers,
        };
      },
    };
  }
  type Client = ReturnType<typeof newClient>;

  const signIn = (client: Client, email: string, password = PASSWORD) =>
    client.send('POST', 'auth/sign-in', { email, password });

  async function enableSecondFactor(client: Client): Promise<SecondFactorSetup> {
    const setup = await client.send('POST', 'auth/second-factor/enable', { password: PASSWORD });
    const { totpUri } = setup.body as SecondFactorSetup;
    await client.send('POST', 'auth/second-factor/verify', { code: totp(totpUri) });
    return setup.body;
  }

  /** Nimmt eine Einladung mit neuem Konto an und meldet an, bei Bedarf mit zweitem Faktor. */
  async function join(token: string, email: string, secondFactor: boolean) {
    const client = newClient();
    const accepted = await client.send('POST', 'invitations/accept', {
      token,
      account: { name: `Name ${email.slice(0, 8)}`, password: PASSWORD },
    });
    if (accepted.status !== 204) throw new Error(accepted.text);
    const signedIn = await signIn(client, email);
    if (signedIn.status !== 200) throw new Error(signedIn.text);
    const setup = secondFactor ? await enableSecondFactor(client) : undefined;
    const me: Me = (await client.send('GET', 'me')).body;
    return { ...client, email, id: me.user.id, setup };
  }

  async function createStudio(name = 'Studio') {
    const email = newEmail();
    const link = await app.get(InvitationsService).createOrg(name, email);
    const owner = await join(link.split('/').at(-1) ?? '', email, true);
    const me: Me = (await owner.send('GET', 'me')).body;
    const orgId = me.memberships[0]?.orgId ?? '';
    const invite = async (role: Role) => {
      const address = newEmail();
      await owner.send('POST', `orgs/${orgId}/invitations`, { email: address, role });
      return { email: address, token: await mailedToken(address) };
    };
    const add = async (role: Role, secondFactor = role === 'owner' || role === 'admin') => {
      const { email: address, token } = await invite(role);
      return join(token, address, secondFactor);
    };
    return { orgId, owner, invite, add };
  }

  return {
    app,
    env,
    routes,
    mails,
    mailedToken,
    newClient,
    signIn,
    createStudio,
    async stop() {
      await app.close();
      rmSync(mailFolder, { recursive: true, force: true });
      rmSync(filesFolder, { recursive: true, force: true });
    },
  };
}
