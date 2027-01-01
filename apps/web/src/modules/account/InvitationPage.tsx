import {
  invitationPreviewSchema,
  signInResultSchema,
  type InvitationPreview,
} from '@interior-studio/contracts';
import { useEffect, useState } from 'react';
import { refreshAccount, signOut, type Account } from '@/app/account';
import { api } from '@/app/api';
import { ACCOUNT_HREF, replaceRoute, SIGN_IN_HREF } from '@/app/route';
import { messageOf, ROLE_LABELS } from '@/app/texts';
import { Button } from '@/ui/button';
import { Form, TextField } from './form';
import { NewPasswordFields, newPassword } from './PasswordFields';
import { SignInForm } from './SignInForm';

export function InvitationPage({ token, account }: { token: string; account: Account }) {
  const [preview, setPreview] = useState<InvitationPreview>();
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    let active = true;
    api.ask('invitations/preview', { token }, invitationPreviewSchema).then(
      (result) => active && setPreview(result),
      (error: unknown) => active && setFailure(messageOf(error)),
    );
    return () => {
      active = false;
    };
  }, [token]);

  const finish = async () => {
    await refreshAccount();
    replaceRoute(ACCOUNT_HREF);
  };

  const heading = <h1 className="text-xl font-semibold">Einladung</h1>;
  if (failure !== undefined) {
    return (
      <>
        {heading}
        <p role="alert">{failure}</p>
      </>
    );
  }
  if (!preview) return heading;

  const signedInAs = account.status === 'signed-in' ? account.me.user.email : undefined;
  return (
    <>
      {heading}
      <p className="max-w-prose">
        <strong>{preview.orgName}</strong> lädt {preview.email} zur Zusammenarbeit ein. Rolle:{' '}
        {ROLE_LABELS[preview.role]}.
      </p>
      {!preview.hasAccount && (
        <Form
          submitLabel="Konto anlegen und beitreten"
          action={async (values) => {
            const password = newPassword(values);
            await api.post('invitations/accept', {
              token,
              account: { name: values.name, password },
            });
            try {
              await api.ask('auth/sign-in', { email: preview.email, password }, signInResultSchema);
            } catch {
              // Das Konto steht schon, und die Einladung ist verbraucht. Nur die Anmeldung fehlt.
              return replaceRoute(SIGN_IN_HREF);
            }
            await finish();
          }}
        >
          <TextField label="Name" name="name" autoComplete="name" maxLength={200} />
          {/* Damit ein Passwortspeicher weiß, zu welchem Konto das Passwort gehört. */}
          <input type="hidden" name="email" autoComplete="username" value={preview.email} />
          <NewPasswordFields label="Passwort" />
        </Form>
      )}
      {preview.hasAccount && signedInAs === preview.email && (
        <Form
          submitLabel="Einladung annehmen"
          action={async () => {
            await api.post('invitations/accept', { token });
            await finish();
          }}
        />
      )}
      {preview.hasAccount && signedInAs === undefined && (
        <>
          <p>Zu dieser Adresse gibt es schon ein Konto. Bitte damit anmelden.</p>
          <SignInForm email={preview.email} />
        </>
      )}
      {preview.hasAccount && signedInAs !== undefined && signedInAs !== preview.email && (
        <>
          <p>Angemeldet ist {signedInAs}. Die Einladung gilt für eine andere Adresse.</p>
          <div>
            <Button onClick={() => void signOut()}>Abmelden</Button>
          </div>
        </>
      )}
    </>
  );
}
