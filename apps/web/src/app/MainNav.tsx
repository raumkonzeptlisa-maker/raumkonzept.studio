import { Button } from '@/ui/button';
import { clientsHref, DASHBOARD_HREF } from './route';

/** Wechsel zwischen den Übersichten. Neue Übersichten folgen mit ihren Modulen (ADR-0008). */
export function MainNav({ current }: { current: 'projects' | 'clients' }) {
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
      {link('clients', clientsHref(), 'Kunden')}
    </nav>
  );
}
