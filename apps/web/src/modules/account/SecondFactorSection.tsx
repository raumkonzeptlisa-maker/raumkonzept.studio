import {
  backupCodesSchema,
  secondFactorSetupSchema,
  type SecondFactorSetup,
} from '@interior-studio/contracts';
import { useState } from 'react';
import { encode } from 'uqr';
import { refreshAccount } from '@/app/account';
import { api } from '@/app/api';
import { Button } from '@/ui/button';
import { Form, TextField } from './form';
import { CodeField } from './SignInForm';

type Step = { kind: 'renew' | 'disable' } | { kind: 'setup'; setup: SecondFactorSetup };

/** `required`: Mindestens eine Rolle dieser Person verlangt den zweiten Faktor. */
export function SecondFactorSection({ active, required }: { active: boolean; required: boolean }) {
  const [step, setStep] = useState<Step>();
  const [codes, setCodes] = useState<string[]>();
  const password = (
    <TextField label="Passwort" name="password" type="password" autoComplete="current-password" />
  );
  const cancel = (
    <Button type="button" variant="outline" onClick={() => setStep(undefined)}>
      Abbrechen
    </Button>
  );

  return (
    <section className="grid gap-4" aria-labelledby="second-factor">
      <h2 id="second-factor" className="text-base font-semibold">
        Zweiter Faktor
      </h2>
      <p className="max-w-prose">
        {active
          ? 'Eingerichtet. Die Anmeldung verlangt zusätzlich einen Code aus der Authenticator-App.'
          : required
            ? 'Für Inhaber und Verwaltung ist er Pflicht. Bis er eingerichtet ist, bleibt der Zugang zum Studio gesperrt.'
            : 'Nicht eingerichtet. Ein Code aus einer Authenticator-App schützt das Konto auch dann, wenn jemand das Passwort kennt.'}
      </p>
      {codes && <BackupCodes codes={codes} />}

      {!active && step?.kind !== 'setup' && (
        <Form
          submitLabel="Zweiten Faktor einrichten"
          action={async (values) =>
            setStep({
              kind: 'setup',
              setup: await api.ask('auth/second-factor/enable', values, secondFactorSetupSchema),
            })
          }
        >
          {password}
        </Form>
      )}
      {!active && step?.kind === 'setup' && (
        <>
          <Secret uri={step.setup.totpUri} />
          <Form
            submitLabel="Einrichtung abschließen"
            extra={cancel}
            action={async (values) => {
              await api.post('auth/second-factor/verify', values);
              // Zuerst der neue Stand: Sonst führt ein schneller Klick aufs Studio hierher zurück,
              // und die Ersatzcodes sind verloren.
              await refreshAccount();
              setCodes(step.setup.backupCodes);
              setStep(undefined);
            }}
          >
            <CodeField />
          </Form>
        </>
      )}

      {active && !step && (
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => setStep({ kind: 'renew' })}>
            Neue Ersatzcodes
          </Button>
          <Button variant="outline" onClick={() => setStep({ kind: 'disable' })}>
            Abschalten oder Gerät wechseln
          </Button>
        </div>
      )}
      {active && step?.kind === 'renew' && (
        <Form
          submitLabel="Ersatzcodes erneuern"
          extra={cancel}
          action={async (values) => {
            const result = await api.ask(
              'auth/second-factor/backup-codes',
              values,
              backupCodesSchema,
            );
            setCodes(result.backupCodes);
            setStep(undefined);
          }}
        >
          <p>Die bisherigen Ersatzcodes werden ungültig.</p>
          {password}
        </Form>
      )}
      {active && step?.kind === 'disable' && (
        <Form
          submitLabel="Zweiten Faktor abschalten"
          variant="destructive"
          extra={cancel}
          action={async (values) => {
            await api.post('auth/second-factor/disable', values);
            setCodes(undefined);
            setStep(undefined);
            await refreshAccount();
          }}
        >
          <p>
            Danach lässt er sich mit einem neuen Gerät wieder einrichten.
            {required && ' Bis dahin ist der Zugang zum Studio gesperrt.'}
          </p>
          {password}
        </Form>
      )}
    </section>
  );
}

function Secret({ uri }: { uri: string }) {
  const secret = new URL(uri).searchParams.get('secret') ?? '';
  return (
    <div className="grid max-w-prose gap-2">
      <p>Diesen Code mit einer Authenticator-App scannen:</p>
      <QrCode text={uri} />
      <p>Ohne Kamera den Schlüssel dort von Hand eintragen:</p>
      <code
        data-testid="totp-secret"
        className="rounded-md border bg-muted p-3 break-all select-all"
      >
        {secret}
      </code>
    </div>
  );
}

/** Immer dunkel auf hell: Viele Apps lesen umgekehrte Codes nicht. */
function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 4 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      role="img"
      aria-label="QR-Code für die Authenticator-App"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-56 rounded-md"
    >
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path fill="#000" d={path} />
    </svg>
  );
}

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div role="status" className="grid max-w-prose gap-3 rounded-md border bg-muted p-4">
      <p>
        <strong>Ersatzcodes jetzt sicher aufbewahren.</strong> Sie erscheinen nur dieses eine Mal.
        Jeder Code ersetzt einmal die Authenticator-App, falls das Gerät verloren geht.
      </p>
      <ul data-testid="backup-codes" className="grid grid-cols-2 gap-1 font-mono select-all">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
    </div>
  );
}
