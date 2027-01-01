import { needsSecondFactor } from '@interior-studio/contracts';
import { useEffect, type ReactNode } from 'react';
import { useAccount, type Account } from '@/app/account';
import { Header } from '@/app/Header';
import { PRODUCT_NAME } from '@/app/product';
import { ACCOUNT_HREF, DASHBOARD_HREF, replaceRoute, type Route } from '@/app/route';
import { API_ERRORS } from '@/app/texts';
import { Button } from '@/ui/button';
import { AccountPage } from './AccountPage';
import { InvitationPage } from './InvitationPage';
import { OrgPage } from './OrgPage';
import { RequestResetPage, ResetPage } from './ResetPages';
import { SignInForm } from './SignInForm';

/** Alle Seiten rund um Konto und Studio. Ohne Server erklären sie, dass er fehlt. */
export function AccountPages({ route }: { route: Route }) {
  const account = useAccount();
  useEffect(() => {
    document.title = `Konto – ${PRODUCT_NAME}`;
  }, []);
  return (
    <div className="flex h-full flex-col">
      <Header>
        <div className="flex-1">
          <Button asChild variant="ghost" size="sm">
            <a href={DASHBOARD_HREF}>Projekte</a>
          </Button>
        </div>
      </Header>
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-3xl gap-8 px-6 py-8">
          <Page route={route} account={account} />
        </div>
      </main>
    </div>
  );
}

function Page({ route, account }: { route: Route; account: Account }): ReactNode {
  if (account.status === 'loading') return null;
  if (account.status === 'unavailable') {
    return (
      <>
        <h1 className="text-xl font-semibold">Konto</h1>
        <p role="alert">{API_ERRORS.offline} Projekte auf diesem Gerät bleiben nutzbar.</p>
      </>
    );
  }
  if (route.page === 'invitation') {
    return <InvitationPage key={route.token} token={route.token} account={account} />;
  }
  if (route.page === 'reset') return <ResetPage key={route.token} token={route.token} />;
  if (route.page === 'request-reset') return <RequestResetPage />;
  if (account.status !== 'signed-in') {
    return (
      <>
        <h1 className="text-xl font-semibold">Anmelden</h1>
        <SignInForm />
      </>
    );
  }
  const { me } = account;
  if (route.page === 'org') {
    const org = me.memberships.find(({ orgId }) => orgId === route.id);
    // Ohne den Pflichtfaktor lehnt der Server alles ab. Dann zuerst zur Einrichtung.
    if (org && needsSecondFactor(org.role) && !me.user.secondFactor) return <ToAccount />;
    if (org) return <OrgPage key={org.orgId} me={me} org={org} />;
    return <p role="alert">{API_ERRORS['not-found']}</p>;
  }
  if (route.page === 'sign-in') return <ToAccount />;
  return <AccountPage me={me} />;
}

function ToAccount() {
  useEffect(() => replaceRoute(ACCOUNT_HREF), []);
  return null;
}
