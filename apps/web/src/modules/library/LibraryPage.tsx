import type { ProjectStore } from '@interior-studio/io';
import { ChevronLeftIcon, FileUpIcon, PlusIcon } from 'lucide-react';
import { useEffect } from 'react';
import { useAccount } from '@/app/account';
import { Header } from '@/app/Header';
import { MainNav } from '@/app/MainNav';
import { PRODUCT_NAME } from '@/app/product';
import { libraryHref, SIGN_IN_HREF } from '@/app/route';
import { DEVICE } from '@/app/studios';
import { CatalogSearch } from '@/modules/catalog/CatalogSearch';
import { Button } from '@/ui/button';
import { AccountingPage } from './AccountingPage';
import { CostsPage } from './CostsPage';
import { ImportPage } from './ImportPage';
import { useLibraryPlaces } from './places';
import { ProductList } from './ProductList';
import { ProductPage } from './ProductPage';
import { SenderPage } from './SenderPage';

interface Props {
  store: ProjectStore;
  place: string | undefined;
  /** Kennung eines Artikels oder eine Unterseite. */
  view: string | undefined;
}

export function LibraryPage({ store, place: placeId = DEVICE, view }: Props) {
  const account = useAccount();
  const places = useLibraryPlaces(store.records);
  const place = places.find(({ id }) => id === placeId);
  useEffect(() => {
    document.title = `Bibliothek – ${PRODUCT_NAME}`;
  }, []);

  const content = () => {
    if (!place) {
      if (account.status === 'loading') return null;
      return (
        <div className="grid justify-items-start gap-4">
          <p role="alert">Diese Bibliothek gehört zu einem Studio und ist nicht offen.</p>
          <div className="flex flex-wrap gap-3">
            {account.status === 'signed-out' && (
              <Button asChild>
                <a href={SIGN_IN_HREF}>Anmelden</a>
              </Button>
            )}
            <Button asChild variant="outline">
              <a href={libraryHref()}>Bibliothek auf diesem Gerät</a>
            </Button>
          </div>
        </div>
      );
    }
    if (view === undefined) return <ProductList key={place.id} place={place} places={places} />;
    if (view === 'buchhaltung') return <AccountingPage place={place} />;
    if (view === 'absender') return <SenderPage place={place} />;
    if (view === 'kosten') return <CostsPage place={place} />;
    if (view === 'import' && place.can('product', 'edit')) return <ImportPage place={place} />;
    if (view === 'suchen' && place.can('product', 'edit'))
      return (
        <>
          <Button asChild variant="ghost" size="sm" className="justify-self-start">
            <a href={libraryHref(place.id)}>
              <ChevronLeftIcon /> Alle Artikel
            </a>
          </Button>
          <div className="grid gap-1">
            <h2 className="text-xl font-semibold">Möbel suchen</h2>
            <p className="text-muted-foreground">Bibliothek: {place.label}</p>
          </div>
          <CatalogSearch key={place.id} place={place} />
        </>
      );
    if (view === 'neu' && place.can('product', 'edit'))
      return <ProductPage key="neu" place={place} id={undefined} />;
    return <ProductPage key={view} place={place} id={view} />;
  };

  return (
    <div className="flex h-full flex-col">
      <Header>
        <h1 className="text-base font-semibold tracking-[0.14em]">{PRODUCT_NAME}</h1>
        <MainNav current="library" />
        {place && view === undefined && (
          <>
            {place.can('costs', 'read') && (
              <Button asChild size="sm" variant="ghost">
                <a href={libraryHref(place.id, 'kosten')}>Kosten</a>
              </Button>
            )}
            <Button asChild size="sm" variant="ghost">
              <a href={libraryHref(place.id, 'absender')}>Absender</a>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <a href={libraryHref(place.id, 'buchhaltung')}>Buchhaltung</a>
            </Button>
            {place.can('product', 'edit') && (
              <>
                <Button asChild size="sm" variant="outline">
                  <a href={libraryHref(place.id, 'import')}>
                    <FileUpIcon /> Importieren
                  </a>
                </Button>
                <Button asChild size="sm">
                  <a href={libraryHref(place.id, 'neu')}>
                    <PlusIcon /> Artikel anlegen
                  </a>
                </Button>
              </>
            )}
          </>
        )}
      </Header>
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-6xl gap-5 px-6 py-8">{content()}</div>
      </main>
    </div>
  );
}
