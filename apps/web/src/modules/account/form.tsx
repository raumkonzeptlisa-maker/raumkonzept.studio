import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { refreshAccount } from '@/app/account';
import { ApiError } from '@/app/api';
import { messageOf } from '@/app/texts';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';

interface FormProps {
  submitLabel: string;
  /** Eine zurückgegebene Zeichenkette erscheint als Bestätigung. */
  action: (values: Record<string, string>) => Promise<string | void>;
  children?: ReactNode;
  /** Weitere Knöpfe neben dem Absenden. */
  extra?: ReactNode;
  variant?: ComponentProps<typeof Button>['variant'];
}

/** Formular für Anfragen an den Server: sperrt doppeltes Absenden, zeigt Erfolg und Ablehnung. */
export function Form({ submitLabel, action, children, extra, variant }: FormProps) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ failed: boolean; text: string }>();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(
      [...new FormData(form)].map(([name, value]) => [name, String(value)]),
    );
    setBusy(true);
    setResult(undefined);
    try {
      const text = await action(values);
      if (text) {
        form.reset();
        setResult({ failed: false, text });
      }
    } catch (error) {
      setResult({ failed: true, text: messageOf(error) });
      if (error instanceof ApiError && error.code === 'not-signed-in') void refreshAccount();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="grid max-w-sm gap-4">
      {children}
      {result && (
        <p
          role={result.failed ? 'alert' : 'status'}
          className={result.failed ? 'text-destructive' : ''}
        >
          {result.text}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} disabled={busy}>
          {submitLabel}
        </Button>
        {extra}
      </div>
    </form>
  );
}

export function TextField({ label, ...props }: { label: string } & ComponentProps<typeof Input>) {
  return <Field label={label}>{(control) => <Input required {...props} {...control} />}</Field>;
}
