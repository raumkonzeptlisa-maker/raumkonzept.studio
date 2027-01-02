/** Verweis auf eine andere Zeile der Datei. */
export class Ref {
  constructor(readonly id: number) {}
}
/** Ein Wert aus einer festen Liste, in der Datei zwischen Punkten. */
export class Word {
  constructor(readonly name: string) {}
}
/** Ein Wert mit Angabe seiner Art, zum Beispiel `LENGTH_MEASURE(0.001)`. */
export class Typed {
  constructor(
    readonly type: string,
    readonly value: Value,
  ) {}
}
/** `null` heißt ohne Angabe, `undefined` abgeleitet. */
export type Value =
  string | number | Int | Ref | Word | Typed | readonly Value[] | null | undefined;
/** Eine ganze Zahl. Andere Zahlen schreibt das Format immer mit Punkt. */
export class Int {
  constructor(readonly value: number) {}
}

/** Nur ASCII, andere Zeichen als UTF-16 in der Schreibweise des Formats. */
export const stepString = (text: string): string =>
  `'${text
    .replace(/[\r\n\t]+/g, ' ')
    .replaceAll('\\', '\\\\')
    .replaceAll("'", "''")
    .replace(/[^ -~]+/g, (part) => {
      const codes = Array.from({ length: part.length }, (_, i) =>
        part.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0'),
      );
      return `\\X2\\${codes.join('')}\\X0\\`;
    })}'`;

const real = (value: number): string => {
  const rounded = Math.round(value * 1e9) / 1e9;
  const text = String(Object.is(rounded, -0) ? 0 : rounded);
  if (text.includes('e')) return `${text.replace('e', text.includes('.') ? 'E' : '.E')}`;
  return text.includes('.') ? text : `${text}.`;
};

export function stepValue(value: Value): string {
  if (value === null) return '$';
  if (value === undefined) return '*';
  if (typeof value === 'string') return stepString(value);
  if (typeof value === 'number') return real(value);
  if (value instanceof Int) return String(value.value);
  if (value instanceof Ref) return `#${value.id}`;
  if (value instanceof Word) return `.${value.name}.`;
  if (value instanceof Typed) return `${value.type}(${stepValue(value.value)})`;
  return `(${value.map(stepValue).join(',')})`;
}

/** Sammelt die Zeilen einer Datei nach ISO 10303-21. */
export class StepText {
  private readonly lines: string[] = [];
  private readonly known = new Map<string, Ref>();

  add(type: string, ...values: Value[]): Ref {
    this.lines.push(`#${this.lines.length + 1}=${type}(${values.map(stepValue).join(',')});`);
    return new Ref(this.lines.length);
  }
  /** Wie `add`, gleiche Angaben stehen aber nur einmal in der Datei. */
  once(type: string, ...values: Value[]): Ref {
    const key = `${type}${values.map(stepValue).join(',')}`;
    const ref = this.known.get(key) ?? this.add(type, ...values);
    this.known.set(key, ref);
    return ref;
  }
  /** Eine Zeile mit mehreren Arten zugleich. */
  addMixed(parts: readonly [type: string, ...values: Value[]][]): Ref {
    const text = parts.map(([type, ...values]) => `${type}(${values.map(stepValue).join(',')})`);
    this.lines.push(`#${this.lines.length + 1}=(${text.join('')});`);
    return new Ref(this.lines.length);
  }

  finish(head: {
    description: readonly string[];
    name: string;
    at: string;
    schema: string;
  }): string {
    const { description, name, at, schema } = head;
    const program = 'INTERIOR STUDIO';
    return [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION(${stepValue(description)},'2;1');`,
      `FILE_NAME(${stepValue(name)},${stepValue(at.slice(0, 19))},(''),(''),'${program}','${program}','');`,
      `FILE_SCHEMA((${stepValue(schema)}));`,
      'ENDSEC;',
      'DATA;',
      ...this.lines,
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ].join('\n');
  }
}
