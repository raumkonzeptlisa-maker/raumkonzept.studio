import type { Definition } from '@interior-studio/core';
import type { DefinitionChanges } from './BodyForm';
import { MaterialSelect } from './MaterialSelect';
import { useModelParts } from './use-models';

interface Props {
  definition: Extract<Definition, { kind: 'model' }>;
  disabled: boolean;
  change: (changes: DefinitionChanges) => string | undefined;
}

/** Die Teile eines 3D-Modells und ihre Materialien. Die Modelldatei selbst bleibt unverändert. */
export function ModelPartsForm({ definition, disabled, change }: Props) {
  const parts = useModelParts(definition.sha256);
  const { materials = {}, colors = {} } = definition;
  const changed = [...new Set([...Object.keys(materials), ...Object.keys(colors)])];
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-medium">Materialien am Modell</legend>
      {parts === 'missing' && (
        <p className="text-muted-foreground">
          Die Modelldatei fehlt auf diesem Gerät oder ist beschädigt.
        </p>
      )}
      {Array.isArray(parts) && parts.length === 1 && (
        <p className="text-muted-foreground">
          Dieses Modell besteht aus einem einzigen Teil und ändert sich deshalb als Ganzes.
        </p>
      )}
      {Array.isArray(parts) &&
        parts.map(({ name, color }) => {
          const own = Object.hasOwn(colors, name) ? colors[name] : undefined;
          return (
            <MaterialSelect
              key={name}
              label={name}
              none={own ? 'Farbe der Ausführung' : 'Wie in der Datei'}
              noneColor={own ?? color}
              value={Object.hasOwn(materials, name) ? materials[name] : undefined}
              disabled={disabled}
              onChange={(materialId) => change({ materials: { [name]: materialId } })}
            />
          );
        })}
      {changed.length > 0 && (
        <button
          type="button"
          disabled={disabled}
          className="justify-self-start text-xs underline disabled:opacity-50"
          onClick={() => {
            const none = Object.fromEntries(changed.map((name) => [name, null]));
            change({ materials: none, colors: none });
          }}
        >
          Alles wie in der Datei
        </button>
      )}
    </fieldset>
  );
}
