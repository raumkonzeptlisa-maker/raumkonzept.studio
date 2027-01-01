import { openProjectStore, type ProjectStore } from '@interior-studio/io';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Dashboard } from '@/modules/dashboard/Dashboard';
import { useRoute } from './route';

/** Die Arbeitsfläche ist groß und wird erst mit dem ersten geöffneten Projekt geladen. */
const ProjectPage = lazy(async () => {
  const { ProjectPage } = await import('@/modules/projects/ProjectPage');
  return { default: ProjectPage };
});

const ClientsPage = lazy(async () => {
  const { ClientsPage } = await import('@/modules/clients/ClientsPage');
  return { default: ClientsPage };
});

const AccountPages = lazy(async () => {
  const { AccountPages } = await import('@/modules/account/AccountPages');
  return { default: AccountPages };
});

/** Eine Verbindung für die ganze Laufzeit. */
let connection: Promise<ProjectStore> | undefined;

export function App() {
  const [store, setStore] = useState<ProjectStore>();
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const route = useRoute();

  useEffect(() => {
    connection ??= openProjectStore(undefined, () => setBlocked(true));
    connection.then(setStore, () => setFailed(true));
  }, []);

  // Das Konto braucht den lokalen Speicher nicht.
  if (route.page !== 'dashboard' && route.page !== 'project' && route.page !== 'clients') {
    return (
      <Suspense>
        <AccountPages route={route} />
      </Suspense>
    );
  }
  if (failed) {
    return (
      <p role="alert" className="max-w-prose p-6 text-base">
        Der lokale Speicher ist nicht verfügbar. Im privaten Modus oder bei gesperrten Website-Daten
        lassen sich keine Projekte und Kunden speichern.
      </p>
    );
  }
  if (!store) {
    return blocked ? (
      <p role="alert" className="max-w-prose p-6 text-base">
        INTERIOR STUDIO ist noch in einem anderen Fenster mit einer älteren Version geöffnet. Bitte
        alle anderen Fenster schließen, dann geht es hier von selbst weiter.
      </p>
    ) : null;
  }
  if (route.page === 'clients') {
    return (
      <Suspense>
        <ClientsPage store={store} place={route.place} client={route.client} />
      </Suspense>
    );
  }
  return route.page === 'project' ? (
    <Suspense>
      <ProjectPage key={route.id} store={store} id={route.id} />
    </Suspense>
  ) : (
    <Dashboard store={store} />
  );
}
