import { recordSchemas, type Sender } from '@interior-studio/core';
import { ChevronLeftIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { libraryHref } from '@/app/route';
import { registerFailure } from '@/modules/clients/places';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { Notice } from '@/ui/notice';
import { Textarea } from '@/ui/textarea';
import type { LibraryPlace } from './places';
import { useSingle } from './use-single';

const LABELS = {
  name: ['Name oder Firma', 200],
  street: ['Straße und Nummer', 200],
  zip: ['PLZ', 20],
  city: ['Ort', 100],
  phone: ['Telefon', 50],
  email: ['E-Mail', 254],
  website: ['Webseite', 200],
  validDays: ['Angebote gelten so viele Tage', 3],
} as const;
const LONG = {
  intro: ['Einleitung für neue Angebote', 2000],
  terms: ['Bedingungen für neue Angebote', 5000],
  footer: ['Fußzeile, zum Beispiel Steuernummer und Bankverbindung', 500],
} as const;

/** Absender und Textvorschläge für Angebote. */
export function SenderPage({ place }: { place: LibraryPlace }) {
  const { record, loaded, failure, save } = useSingle(place, 'sender');
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string }>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const readOnly = !place.can('sender', 'edit');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const result = recordSchemas.sender.safeParse({ ...data, validDays: Number(data.validDays) });
    if (!result.success) {
      const keys = new Set(result.error.issues.map(({ path }) => path[0]));
      return setErrors({
        ...(keys.has('name') && { name: 'Ein Name ist nötig.' }),
        ...(keys.has('validDays') && { validDays: 'Möglich sind 1 bis 365 Tage.' }),
      });
    }
    setErrors({});
    try {
      await save(result.data, record);
      setNotice({ kind: 'info', text: 'Gespeichert. Neue Angebote verwenden diesen Absender.' });
    } catch (error) {
      setNotice({ kind: 'error', text: registerFailure(error) });
    }
  };
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <a href={libraryHref(place.id)}>
          <ChevronLeftIcon /> Alle Artikel
        </a>
      </Button>
      <h2 className="text-xl font-semibold">Absender für Angebote</h2>
      <p className="text-muted-foreground">Gilt für: {place.label}</p>
      {failure !== undefined && <p role="alert">{failure}</p>}
      {notice && (
        <Notice kind={notice.kind} onClose={() => setNotice(undefined)}>
          {notice.text}
        </Notice>
      )}
      {loaded && (
        <form noValidate className="grid max-w-3xl gap-4" onSubmit={(event) => void submit(event)}>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-4">
            {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((key) => (
              <Field key={key} label={LABELS[key][0]} error={errors[key]}>
                {(control) => (
                  <Input
                    name={key}
                    maxLength={LABELS[key][1]}
                    inputMode={key === 'validDays' ? 'numeric' : undefined}
                    autoComplete="off"
                    readOnly={readOnly}
                    defaultValue={record?.fields[key] ?? (key === 'validDays' ? 30 : '')}
                    {...control}
                  />
                )}
              </Field>
            ))}
          </div>
          {(Object.keys(LONG) as (keyof typeof LONG & keyof Sender)[]).map((key) => (
            <Field key={key} label={LONG[key][0]}>
              {(control) => (
                <Textarea
                  name={key}
                  maxLength={LONG[key][1]}
                  readOnly={readOnly}
                  defaultValue={record?.fields[key]}
                  {...control}
                />
              )}
            </Field>
          ))}
          {!readOnly && (
            <Button type="submit" className="justify-self-start">
              Speichern
            </Button>
          )}
        </form>
      )}
    </>
  );
}
