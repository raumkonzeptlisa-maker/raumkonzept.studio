import { needsSecondFactor, type Me } from '@interior-studio/contracts';
import { useEffect } from 'react';
import { refreshAccount } from '@/app/account';
import { api } from '@/app/api';
import { ACCOUNT_HREF, orgHref, replaceRoute } from '@/app/route';
import { ROLE_LABELS } from '@/app/texts';
import { Form, TextField } from './form';
import { NewPasswordFields, newPassword } from './PasswordFields';
import { SecondFactorSection } from './SecondFactorSection';

interface AccountPageProps {
  me: Me;
  /** Steht für eine andere Adresse ein. Die Seite bleibt dabei stehen und behält alle Eingaben. */
  redirected: boolean;
}

export function AccountPage({ me: { user, memberships }, redirected }: AccountPageProps) {
  useEffect(() => {
    if (redirected) replaceRoute(ACCOUNT_HREF);
  }, [redirected]);

  return (
    <>
      <h1 className="text-xl font-semibold">Konto und Sicherheit</h1>
      <p>
        {user.name}, {user.email}
      </p>

      <section className="grid gap-3" aria-labelledby="orgs">
        <h2 id="orgs" className="text-base font-semibold">
          Studios
        </h2>
        {memberships.length === 0 && <p>Dieses Konto gehört zu keinem Studio.</p>}
        <ul className="grid gap-1">
          {memberships.map(({ orgId, orgName, role }) => (
            <li key={orgId}>
              <a href={orgHref(orgId)} className="font-medium underline underline-offset-4">
                {orgName}
              </a>
              , {ROLE_LABELS[role]}
            </li>
          ))}
        </ul>
      </section>

      <SecondFactorSection
        active={user.secondFactor}
        required={memberships.some(({ role }) => needsSecondFactor(role))}
      />

      <section className="grid gap-4" aria-labelledby="password">
        <h2 id="password" className="text-base font-semibold">
          Passwort ändern
        </h2>
        <Form
          submitLabel="Passwort ändern"
          action={async (values) => {
            await api.post('auth/change-password', {
              currentPassword: values.current,
              newPassword: newPassword(values),
            });
            await refreshAccount();
            return 'Das Passwort ist geändert. Alle anderen Geräte sind abgemeldet.';
          }}
        >
          <TextField
            label="Aktuelles Passwort"
            name="current"
            type="password"
            autoComplete="current-password"
          />
          <NewPasswordFields />
        </Form>
      </section>

      <section className="grid gap-4" aria-labelledby="sessions">
        <h2 id="sessions" className="text-base font-semibold">
          Andere Geräte
        </h2>
        <Form
          submitLabel="Alle anderen Geräte abmelden"
          variant="outline"
          action={async () => {
            await api.post('auth/sign-out-others');
            return 'Alle anderen Geräte sind abgemeldet.';
          }}
        />
      </section>
    </>
  );
}
