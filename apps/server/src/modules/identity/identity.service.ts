import type { ErrorCode } from '@interior-studio/contracts';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../../config';
import { AppError } from '../../http/errors';
import { AUTH, CONFIG } from '../../tokens';
import { CLIENT_IP_HEADER, type Auth } from './auth';

export interface SignedIn {
  id: string;
  name: string;
  email: string;
  secondFactor: boolean;
}

const ERRORS: Record<string, ErrorCode> = {
  INVALID_EMAIL_OR_PASSWORD: 'invalid-credentials',
  INVALID_PASSWORD: 'invalid-credentials',
  INVALID_CODE: 'invalid-code',
  INVALID_BACKUP_CODE: 'invalid-code',
  INVALID_TWO_FACTOR_COOKIE: 'sign-in-expired',
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: 'sign-in-expired',
  INVALID_TOKEN: 'reset-invalid',
};

function errorCode(status: number, code: unknown): ErrorCode {
  const known = typeof code === 'string' ? ERRORS[code] : undefined;
  if (known) return known;
  if (status === 429) return 'too-many-requests';
  if (status === 401) return 'not-signed-in';
  if (status === 403) return 'forbidden';
  return status < 500 ? 'invalid-input' : 'internal';
}

/** Einzige Verbindung zur Anmeldebibliothek. */
@Injectable()
export class IdentityService implements OnApplicationShutdown {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  onApplicationShutdown(): Promise<void> {
    return this.auth.close();
  }

  private headers(request: FastifyRequest): Headers {
    const headers = new Headers({
      'content-type': 'application/json',
      origin: this.config.PUBLIC_URL,
      [CLIENT_IP_HEADER]: request.ip,
    });
    const { cookie, 'user-agent': agent } = request.headers;
    if (cookie) headers.set('cookie', cookie);
    if (agent) headers.set('user-agent', agent);
    return headers;
  }

  /**
   * Ruft eine Adresse der Bibliothek auf. Cookies gehen an den Browser weiter, der Inhalt nur an
   * den Aufrufer: Er enthält unter anderem den Sitzungsschlüssel.
   */
  async call(
    request: FastifyRequest,
    reply: FastifyReply,
    path: string,
    body: object = {},
  ): Promise<Record<string, unknown>> {
    const response = await this.auth.auth.handler(
      new Request(`${this.config.PUBLIC_URL}/api/auth/${path}`, {
        method: 'POST',
        headers: this.headers(request),
        body: JSON.stringify(body),
      }),
    );
    for (const cookie of response.headers.getSetCookie()) void reply.header('set-cookie', cookie);
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new AppError(errorCode(response.status, result.code));
    return result;
  }

  async findSession(request: FastifyRequest, reply: FastifyReply): Promise<SignedIn | undefined> {
    if (!request.headers.cookie) return undefined;
    const { headers, response } = await this.auth.auth.api.getSession({
      headers: this.headers(request),
      returnHeaders: true,
    });
    for (const cookie of headers.getSetCookie()) void reply.header('set-cookie', cookie);
    if (!response) return undefined;
    const { id, name, email, twoFactorEnabled } = response.user;
    return { id, name, email, secondFactor: twoFactorEnabled === true };
  }

  async requireSession(request: FastifyRequest, reply: FastifyReply): Promise<SignedIn> {
    const user = await this.findSession(request, reply);
    if (!user) throw new AppError('not-signed-in');
    return user;
  }

  async hasAccount(email: string): Promise<boolean> {
    const { internalAdapter } = await this.auth.auth.$context;
    return (await internalAdapter.findUserByEmail(email)) !== null;
  }

  /** Nur für angenommene Einladungen: Der Link kam per E-Mail an, die Adresse ist also bestätigt. */
  async createAccount(account: { name: string; email: string; password: string }): Promise<string> {
    const context = await this.auth.auth.$context;
    const hash = await context.password.hash(account.password);
    const user = await context.internalAdapter.createUser(
      { name: account.name, email: account.email, emailVerified: true },
      { method: 'email-password' },
    );
    await context.internalAdapter.linkAccount({
      userId: user.id,
      accountId: user.id,
      providerId: 'credential',
      password: hash,
    });
    return user.id;
  }

  /** Rettung für Personen ohne zweiten Faktor und ohne Ersatzcodes. Beendet alle Sitzungen. */
  async removeSecondFactor(email: string): Promise<string | undefined> {
    const { adapter, internalAdapter } = await this.auth.auth.$context;
    const found = await internalAdapter.findUserByEmail(email);
    if (!found) return undefined;
    const userId = found.user.id;
    await adapter.deleteMany({ model: 'twoFactor', where: [{ field: 'userId', value: userId }] });
    await internalAdapter.updateUser(userId, { twoFactorEnabled: false });
    await internalAdapter.deleteUserSessions(userId);
    return userId;
  }
}
