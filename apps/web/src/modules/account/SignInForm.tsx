import { signInResultSchema } from '@interior-studio/contracts';
import { useState } from 'react';
import { refreshAccount } from '@/app/account';
import { api, ApiError } from '@/app/api';
import { REQUEST_RESET_HREF } from '@/app/route';
import { Button } from '@/ui/button';
import { Form, TextField } from './form';

/** Anmeldung in einem oder zwei Schritten. `email` legt die Adresse fest. */
export function SignInForm({ email, onSignedIn }: { email?: string; onSignedIn?: () => void }) {
  const [step, setStep] = useState<'password' | 'code' | 'backup'>('password');
  const [expired, setExpired] = useState(false);

  const finish = async () => {
    await refreshAccount();
    onSignedIn?.();
  };

  if (step === 'password') {
    return (
      <Form
        key="password"
        submitLabel="Anmelden"
        extra={
          <Button asChild variant="link" size="sm">
            <a href={REQUEST_RESET_HREF}>Passwort vergessen</a>
          </Button>
        }
        action={async (values) => {
          setExpired(false);
          const { secondFactor } = await api.ask(
            'auth/sign-in',
            { email: email ?? values.email, password: values.password },
            signInResultSchema,
          );
          if (secondFactor) setStep('code');
          else await finish();
        }}
      >
        {expired && <p role="alert">Die Anmeldung ist abgelaufen. Bitte von vorn beginnen.</p>}
        {email === undefined && (
          <TextField label="E-Mail-Adresse" name="email" type="email" autoComplete="username" />
        )}
        <TextField
          label="Passwort"
          name="password"
          type="password"
          autoComplete="current-password"
        />
      </Form>
    );
  }

  const backup = step === 'backup';
  return (
    <Form
      key={step}
      submitLabel="Bestätigen"
      extra={
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={() => setStep(backup ? 'code' : 'backup')}
        >
          {backup ? 'Code aus der App verwenden' : 'Ersatzcode verwenden'}
        </Button>
      }
      action={async ({ code }) => {
        try {
          await api.post(`auth/second-factor/${backup ? 'verify-backup' : 'verify'}`, { code });
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== 'sign-in-expired') throw error;
          setExpired(true);
          setStep('password');
          return;
        }
        await finish();
      }}
    >
      {backup ? (
        <TextField label="Ersatzcode" name="code" autoComplete="off" autoFocus />
      ) : (
        <CodeField autoFocus />
      )}
    </Form>
  );
}

export function CodeField({ autoFocus = false }: { autoFocus?: boolean }) {
  return (
    <TextField
      label="Code aus der Authenticator-App"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      title="Sechs Ziffern"
      autoFocus={autoFocus}
    />
  );
}
