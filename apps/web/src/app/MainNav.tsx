import { Button } from '@/ui/button';
import { clientsHref, DASHBOARD_HREF, libraryHref, planningHref } from './route';

/** Wechsel zwischen den Übersichten. Neue Übersichten folgen mit ihren Modulen (ADR-0008). */
export function MainNav({ current }: { current: 'projects' | 'planning' | 'clients' | 'library' }) {
  const link = (page: typeof current, href: string, label: string) => (
    <Button asChild variant={page === current ? 'secondary' : 'ghost'} size="sm">
      <a href={href} aria-current={page === current ? 'page' : undefined}>
        {label}
      </a>
    </Button>
  );
  return (
    <nav aria-label="Übersichten" className="flex flex-1 items-center gap-1">
      {link('projects', DASHBOARD_HREF, 'Projekte')}
      {link('planning', planningHref(), 'Planung')}
      {link('clients', clientsHref(), 'Kunden')}
      {link('library', libraryHref(), 'Bibliothek')}
    </nav>
  );
}
