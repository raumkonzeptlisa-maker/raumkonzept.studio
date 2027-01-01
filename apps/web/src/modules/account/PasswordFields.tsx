import { PASSWORD_MAX, PASSWORD_MIN } from '@interior-studio/contracts';
import { TextField } from './form';

/** Neues Passwort mit Wiederholung. Auswerten mit `newPassword`. */
export function NewPasswordFields({ label = 'Neues Passwort' }: { label?: string }) {
  const limits = {
    type: 'password',
    autoComplete: 'new-password',
    minLength: PASSWORD_MIN,
    maxLength: PASSWORD_MAX,
  };
  return (
    <>
      <TextField label={`${label} (mindestens ${PASSWORD_MIN} Zeichen)`} name="next" {...limits} />
      <TextField label="Passwort wiederholen" name="repeated" {...limits} />
    </>
  );
}

export function newPassword(values: Record<string, string>): string {
  const { next = '', repeated } = values;
  if (next !== repeated) throw new Error('Die beiden Passwörter sind nicht gleich.');
  return next;
}
