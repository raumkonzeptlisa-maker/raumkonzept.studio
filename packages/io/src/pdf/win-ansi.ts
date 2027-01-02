/** Zeichenbreiten der eingebauten PDF-Schriften, in Tausendstel der Schriftgröße, ab Leerzeichen. */
const REGULAR =
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584';
const BOLD =
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584';
const WIDTHS = [REGULAR, BOLD].map((list) => list.split(' ').map(Number)) as [number[], number[]];

/** Sonderzeichen: Stelle in der Windows-Kodierung und Breiten normal und fett. */
const SPECIAL: Record<string, [number, number, number]> = {
  '€': [0x80, 556, 556],
  '‚': [0x82, 222, 278],
  '„': [0x84, 333, 500],
  '…': [0x85, 1000, 1000],
  '‘': [0x91, 222, 278],
  '’': [0x92, 222, 278],
  '“': [0x93, 333, 500],
  '”': [0x94, 333, 500],
  '•': [0x95, 350, 350],
  '–': [0x96, 556, 556],
  '—': [0x97, 1000, 1000],
  ' ': [0xa0, 278, 278],
  '§': [0xa7, 556, 556],
  '«': [0xab, 556, 556],
  '»': [0xbb, 556, 556],
  '°': [0xb0, 400, 400],
  '±': [0xb1, 584, 584],
  '²': [0xb2, 333, 333],
  '³': [0xb3, 333, 333],
  '·': [0xb7, 278, 278],
  '½': [0xbd, 834, 834],
  '¼': [0xbc, 834, 834],
  '¾': [0xbe, 834, 834],
  Æ: [0xc6, 1000, 1000],
  '×': [0xd7, 584, 584],
  Ø: [0xd8, 778, 778],
  Ð: [0xd0, 722, 722],
  Þ: [0xde, 667, 667],
  ß: [0xdf, 611, 611],
  æ: [0xe6, 889, 889],
  ø: [0xf8, 611, 611],
  ð: [0xf0, 556, 611],
  þ: [0xfe, 556, 611],
  Œ: [0x8c, 1000, 1000],
  œ: [0x9c, 944, 944],
  Š: [0x8a, 667, 667],
  š: [0x9a, 500, 556],
  Ž: [0x8e, 611, 611],
  ž: [0x9e, 500, 500],
  Ÿ: [0x9f, 667, 667],
};
/** Buchstaben, die sich nicht in Grundbuchstabe und Zeichen darüber zerlegen lassen. */
const PLAIN: Record<string, string> = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i', ẞ: 'SS' };

export interface Encoded {
  bytes: number[];
  /** Breite in Vielfachen der Schriftgröße. */
  width: number;
  /** Zeichen, die es in der Schrift nicht gibt und die vereinfacht oder ersetzt wurden. */
  replaced: string[];
}

export function encodeText(text: string, bold: boolean): Encoded {
  const result: Encoded = { bytes: [], width: 0, replaced: [] };
  const index = bold ? 1 : 0;
  const ascii = (char: string): boolean => {
    const code = char.charCodeAt(0);
    if (char.length !== 1 || code < 0x20 || code > 0x7e) return false;
    result.bytes.push(code);
    result.width += WIDTHS[index][code - 0x20]! / 1000;
    return true;
  };
  for (const char of text.normalize('NFC')) {
    if (ascii(char)) continue;
    const special = SPECIAL[char];
    const code = char.codePointAt(0)!;
    const base = char.normalize('NFD')[0]!;
    if (special) {
      result.bytes.push(special[0]);
      result.width += special[index + 1]! / 1000;
    } else if (code >= 0xc0 && code <= 0xff) {
      // Ein Buchstabe mit Zeichen darüber ist so breit wie der Buchstabe selbst.
      result.bytes.push(code);
      const wide = base.charCodeAt(0) - 0x20;
      result.width += (WIDTHS[index][wide] ?? 556) / 1000;
    } else {
      if (!/\p{M}|\p{C}/u.test(char)) result.replaced.push(char);
      for (const letter of PLAIN[char] ?? (base === char ? '?' : base))
        if (!ascii(letter)) ascii('?');
    }
  }
  return result;
}
