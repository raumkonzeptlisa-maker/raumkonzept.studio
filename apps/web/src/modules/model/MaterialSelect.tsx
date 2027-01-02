import { useOpenProject } from '@/modules/projects/project-context';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';

interface Props {
  label: string;
  /** Leer heißt: Die gewählten Bauteile haben verschiedene. */
  value: string | undefined;
  disabled: boolean;
  /** Was ohne Zuweisung gilt, und wie es aussieht. */
  none?: string;
  noneColor?: string;
  onChange: (materialId: string | null) => void;
}

export function MaterialSelect({
  label,
  value,
  disabled,
  none = 'ohne Material',
  noneColor,
  onChange,
}: Props) {
  const { document } = useOpenProject();
  const materials = Object.values(document.entities.materials);
  const color = materials.find(({ id }) => id === value)?.color ?? noneColor;
  return (
    <label className="flex flex-wrap items-center gap-2">
      {label}
      <NativeSelect
        size="sm"
        value={value ?? 'ohne'}
        disabled={disabled || materials.length === 0}
        title={materials.length === 0 ? 'Zuerst unter „Materialien“ eines anlegen' : undefined}
        onChange={(event) => onChange(event.target.value === 'ohne' ? null : event.target.value)}
      >
        {value === '' && (
          <NativeSelectOption value="" disabled>
            verschieden
          </NativeSelectOption>
        )}
        <NativeSelectOption value="ohne">{none}</NativeSelectOption>
        {materials.map(({ id, name }) => (
          <NativeSelectOption key={id} value={id}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {color !== undefined && (
        <span aria-hidden className="size-4 rounded-sm border" style={{ backgroundColor: color }} />
      )}
    </label>
  );
}
