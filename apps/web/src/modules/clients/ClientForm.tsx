import { clientFieldsSchema } from '@interior-studio/contracts';
import type { ClientFields } from '@interior-studio/io';
import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { Input } from '@/ui/input';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Textarea } from '@/ui/textarea';
import { FIELD_LABELS, KIND_LABELS } from './client-fields';
import { registerFailure } from './places';

interface Props {
  fields: ClientFields;
  submitLabel: string;
  /** Scheitert das Speichern, steht der Grund im Formular und die Eingabe bleibt. */
  onSubmit: (fields: ClientFields) => Promise<void>;
  onEdit?: () => void;
  /** Ohne Recht zum Ändern ist alles nur zu lesen. */
  readOnly?: boolean;
  extra?: ReactNode;
}

const KINDS = Object.keys(KIND_LABELS) as ClientFields['kind'][];

export function ClientForm({ fields, submitLabel, onSubmit, onEdit, readOnly, extra }: Props) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '');
    const result = clientFieldsSchema.safeParse({
      kind: text('kind'),
      name: text('name'),
      company: text('company'),
      address: {
        street: text('street'),
        zip: text('zip'),
        city: text('city'),
        country: text('country'),
      },
      // Leerzeichen allein sind keine Adresse.
      email: text('email').trim(),
      phone: text('phone'),
      notes: text('notes'),
    });
    if (!result.success) {
      const invalid = new Set(result.error.issues.map(({ path }) => path[0]));
      setErrors({
        ...(invalid.has('name') && { name: 'Ein Name ist nötig.' }),
        ...(invalid.has('email') && { email: 'Diese E-Mail-Adresse ist nicht gültig.' }),
      });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await onSubmit(result.data);
    } catch (error) {
      setErrors({ form: registerFailure(error) });
    } finally {
      setBusy(false);
    }
  };

  const input = (
    name: 'name' | 'company' | 'email' | 'phone' | keyof ClientFields['address'],
    maxLength: number,
    props: ComponentProps<typeof Input> = {},
  ) => (
    <Field label={FIELD_LABELS[name]} error={errors[name]}>
      {(control) => (
        <Input
          name={name}
          maxLength={maxLength}
          autoComplete="off"
          readOnly={readOnly}
          defaultValue={name in fields.address ? '' : fields[name as 'name']}
          {...props}
          {...control}
        />
      )}
    </Field>
  );
  const { address } = fields;

  return (
    <form
      noValidate
      className="grid max-w-3xl gap-4"
      onChange={onEdit}
      onSubmit={(event) => void submit(event)}
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-4">
        {input('name', 200, { required: true })}
        <Field label={FIELD_LABELS.kind}>
          {(control) => (
            <NativeSelect name="kind" defaultValue={fields.kind} disabled={readOnly} {...control}>
              {KINDS.map((kind) => (
                <NativeSelectOption key={kind} value={kind}>
                  {KIND_LABELS[kind]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </Field>
        {input('company', 200)}
        {input('street', 200, { defaultValue: address.street })}
        {input('zip', 20, { defaultValue: address.zip })}
        {input('city', 100, { defaultValue: address.city })}
        {input('country', 100, { defaultValue: address.country })}
        {input('email', 254, { type: 'email' })}
        {input('phone', 50, { type: 'tel' })}
      </div>
      <Field label={FIELD_LABELS.notes}>
        {(control) => (
          <Textarea
            name="notes"
            maxLength={5000}
            readOnly={readOnly}
            defaultValue={fields.notes}
            {...control}
          />
        )}
      </Field>
      {errors.form !== undefined && (
        <p role="alert" className="text-destructive">
          {errors.form}
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {submitLabel}
          </Button>
          {extra}
        </div>
      )}
    </form>
  );
}
