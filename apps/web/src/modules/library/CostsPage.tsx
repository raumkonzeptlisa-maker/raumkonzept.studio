import { exampleCosts, newId } from '@interior-studio/core';
import { ChevronLeftIcon } from 'lucide-react';
import { useState } from 'react';
import { libraryHref } from '@/app/route';
import { API_ERRORS } from '@/app/texts';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/notice';
import { CostRulesForm } from './CostRulesForm';
import type { LibraryPlace } from './places';
import { useSingle } from './use-single';

/** Allgemeine Regeln, nach denen Möbel nach Maß kalkuliert werden. */
export function CostsPage({ place }: { place: LibraryPlace }) {
  const { record, loaded, failure, save } = useSingle(place, 'costs');
  const [example] = useState(() => exampleCosts(newId));
  const [notice, setNotice] = useState<string>();
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <a href={libraryHref(place.id)}>
          <ChevronLeftIcon /> Alle Artikel
        </a>
      </Button>
      <h2 className="text-xl font-semibold">Kosten für Möbel nach Maß</h2>
      <p className="text-muted-foreground">Gilt für: {place.label}</p>
      {!place.can('costs', 'read') && <p role="alert">{API_ERRORS.forbidden}</p>}
      {failure !== undefined && <p role="alert">{failure}</p>}
      {notice !== undefined && (
        <Notice kind="info" onClose={() => setNotice(undefined)}>
          {notice}
        </Notice>
      )}
      {loaded && (
        <CostRulesForm
          key={record?.version ?? 0}
          rules={record?.fields ?? example}
          readOnly={!place.can('costs', 'edit')}
          onSubmit={async (rules) => {
            await save(rules, record);
            setNotice('Gespeichert. Alle Kalkulationen rechnen ab jetzt damit.');
          }}
        />
      )}
    </>
  );
}
