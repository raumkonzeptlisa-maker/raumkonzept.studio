import { ArrowLeftIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Header } from '@/app/Header';
import { PRODUCT_NAME } from '@/app/product';
import { DASHBOARD_HREF, replaceRoute } from '@/app/route';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { searchChapters } from './chapters';

/** In der Desktop-App gibt es keine Zurück-Taste des Browsers. */
const goBack = () =>
  window.history.length > 1 ? window.history.back() : replaceRoute(DASHBOARD_HREF);

const jumpTo = (id: string) => {
  const heading = document.getElementById(`kapitel-${id}`);
  heading?.scrollIntoView({ block: 'start' });
  heading?.focus({ preventScroll: true });
};

export function HandbookPage({ chapter }: { chapter: string | undefined }) {
  const [query, setQuery] = useState('');
  const chapters = searchChapters(query);

  useEffect(() => {
    if (chapter) jumpTo(chapter);
  }, [chapter]);

  return (
    <div className="flex h-full flex-col">
      <Header>
        <span className="text-base font-semibold tracking-[0.14em]">{PRODUCT_NAME}</span>
        <span className="flex-1">
          <Button variant="ghost" size="sm" onClick={goBack}>
            <ArrowLeftIcon /> Zurück
          </Button>
        </span>
      </Header>
      <main className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto grid max-w-5xl gap-8 px-6 py-8 md:grid-cols-[14rem_1fr]">
          <div className="grid content-start gap-4 self-start md:sticky md:top-8">
            <h1 className="text-2xl font-semibold">Handbuch</h1>
            <Input
              type="search"
              aria-label="Handbuch durchsuchen"
              placeholder="Suchen"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <nav aria-label="Kapitel" className="grid justify-items-start">
              {chapters.map(({ id, title }) => (
                <Button
                  key={id}
                  variant="ghost"
                  size="sm"
                  className="h-auto min-h-7 py-1 text-left whitespace-normal"
                  onClick={() => jumpTo(id)}
                >
                  {title}
                </Button>
              ))}
            </nav>
          </div>
          <div className="grid max-w-[68ch] content-start gap-10">
            {chapters.length === 0 && <p role="status">Dazu steht nichts im Handbuch.</p>}
            {chapters.map(({ id, title, intro, steps, entries }) => (
              <section key={id} aria-labelledby={`kapitel-${id}`} className="grid gap-4">
                <h2
                  id={`kapitel-${id}`}
                  tabIndex={-1}
                  className="scroll-mt-8 text-lg font-semibold outline-none"
                >
                  {title}
                </h2>
                <p>{intro}</p>
                {steps && (
                  <ol className="grid list-decimal gap-1.5 pl-5">
                    {steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                )}
                {entries.length > 0 && (
                  <dl className="grid gap-3">
                    {entries.map(([term, text]) => (
                      <div key={term}>
                        <dt className="font-medium">{term}</dt>
                        <dd className="text-muted-foreground">{text}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
