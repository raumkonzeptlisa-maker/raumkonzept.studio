/** Nächste freie Nummer im Muster JJJJ-NNN. Andere Nummernmuster bleiben unbeachtet. */
export function nextProjectNumber(existing: Iterable<string>, year: number): string {
  let highest = 0;
  for (const number of existing) {
    const match = /^(\d{4})-(\d{3,})$/.exec(number);
    if (match && Number(match[1]) === year) highest = Math.max(highest, Number(match[2]));
  }
  return `${year}-${String(highest + 1).padStart(3, '0')}`;
}
