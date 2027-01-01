import { useState } from 'react';
import { api } from '@/app/api';
import { SIGN_IN_HREF } from '@/app/route';
import { Button } from '@/ui/button';
import { Form, TextField } from './form';
import { NewPasswordFields, newPassword } from './PasswordFields';

export function RequestResetPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Passwort vergessen</h1>
      <Form
        submitLabel="Link anfordern"
        action={async (values) => {
          await api.post('auth/request-password-reset', values);
          return 'Falls es zu dieser Adresse ein Konto gibt, ist eine E-Mail mit einem Link unterwegs. Er gilt eine Stunde.';
        }}
      >
        <TextField label="E-Mail-Adresse" name="email" type="email" autoComplete="username" />
      </Form>
    </>
  );
}

export function ResetPage({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  return (
    <>
      <h1 className="text-xl font-semibold">Neues Passwort festlegen</h1>
      {done ? (
        <>
          <p role="status">Das Passwort ist geändert. Alle Geräte sind abgemeldet.</p>
          <div>
            <Button asChild>
              <a href={SIGN_IN_HREF}>Anmelden</a>
            </Button>
          </div>
        </>
      ) : (
        <Form
          submitLabel="Passwort festlegen"
          action={async (values) => {
            await api.post('auth/reset-password', { token, newPassword: newPassword(values) });
            setDone(true);
          }}
        >
          <NewPasswordFields />
        </Form>
      )}
    </>
  );
}
