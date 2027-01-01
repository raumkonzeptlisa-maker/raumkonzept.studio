import { openProjectStore, type ProjectStore } from '@interior-studio/io';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Dashboard } from '@/modules/dashboard/Dashboard';
import { useRoute } from './route';

/** Die Arbeitsfläche ist groß und wird erst mit dem ersten geöffneten Projekt geladen. */
const ProjectPage = lazy(async () => {
  const { ProjectPage } = await import('@/modules/projects/ProjectPage');
  return { default: ProjectPage };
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
  const route = useRoute();

  useEffect(() => {
    connection ??= openProjectStore();
    connection.then(setStore, () => setFailed(true));
  }, []);

  // Das Konto braucht den lokalen Speicher nicht.
  if (route.page !== 'dashboard' && route.page !== 'project') {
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
        lassen sich keine Projekte speichern.
      </p>
    );
  }
  if (!store) return null;
  return route.page === 'project' ? (
    <Suspense>
      <ProjectPage key={route.id} store={store} id={route.id} />
    </Suspense>
  ) : (
    <Dashboard store={store} />
  );
}
