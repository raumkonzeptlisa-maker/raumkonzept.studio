/** Eine Zelle: Zahlen stehen mit Komma, wie es deutsche Tabellenprogramme erwarten. */
export type Cell = string | number;

/**
 * Schreibt eine Tabelle mit Semikolon und Kennung für UTF-8. Text, den ein Tabellenprogramm als
 * Formel ausführen würde, bekommt einen Apostroph davor.
 */
export function writeCsv(rows: readonly (readonly Cell[])[]): string {
  const cell = (value: Cell): string => {
    if (typeof value === 'number') return String(value).replace('.', ',');
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}

export interface Table {
  rows: string[][];
  separator: ';' | ',' | '\t';
}

/**
 * Liest eine Tabelle, wie Händler und Tabellenprogramme sie ausgeben: UTF-8 oder Windows-Kodierung,
 * getrennt durch Semikolon, Komma oder Tabulator.
 */
export function readCsv(bytes: Uint8Array): Table {
  const text = decode(bytes).replace(/^\uFEFF/, '');
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    // Der Apostroph, den `writeCsv` vor Formeln setzt, gehört nicht zum Text.
    row.push(/^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === separator) endCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) endRow();
  return { rows, separator };
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Das Zeichen, das in der ersten Zeile außerhalb von Anführungszeichen am häufigsten steht. */
function separatorOf(text: string): Table['separator'] {
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '\n' || char === '\r')) break;
    else if (!quoted && char in counts) counts[char as Table['separator']] += 1;
  }
  return (Object.entries(counts) as [Table['separator'], number][]).reduce((best, next) =>
    next[1] > best[1] ? next : best,
  )[0];
}
