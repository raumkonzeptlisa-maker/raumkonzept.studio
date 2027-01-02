/** Warum eine Formel nichts ergibt. Die Texte dazu stehen in der App. */
export class FormulaError extends Error {
  override name = 'FormulaError';
  constructor(
    readonly code: 'syntax' | 'unknown' | 'cycle' | 'number',
    /** Die Stelle oder der Name, um den es geht. */
    readonly detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

type Node =
  | { kind: 'number'; value: number }
  | { kind: 'name'; name: string }
  | { kind: 'unary'; value: Node }
  | { kind: 'binary'; operator: string; left: Node; right: Node }
  | { kind: 'call'; name: string; values: Node[] };

const MAX_LENGTH = 500;
const MAX_DEPTH = 40;
const TOKEN = /\s*(?:(\d+(?:[.,]\d+)?)|([\p{L}_][\p{L}\d_]*)|(<=|>=|<>|[-+*/%()<>=;]))/uy;

const FUNCTIONS: Record<string, { count: [number, number]; run: (...values: number[]) => number }> =
  {
    min: { count: [1, 20], run: Math.min },
    max: { count: [1, 20], run: Math.max },
    abrunden: { count: [1, 1], run: (value) => Math.floor(value! + 1e-9) },
    aufrunden: { count: [1, 1], run: (value) => Math.ceil(value! - 1e-9) },
    runden: { count: [1, 1], run: (value) => Math.round(value!) },
  };
/** `wenn(Bedingung; dann; sonst)` rechnet nur den zutreffenden Teil aus. */
const IF = 'wenn';

const parsed = new Map<string, Node>();

/** Zerlegt eine Formel. Es wird nie Programmcode ausgeführt, nur diese Sprache. */
function parse(text: string): Node {
  const known = parsed.get(text);
  if (known) return known;
  if (text.length > MAX_LENGTH) throw new FormulaError('syntax', text.slice(0, 40));
  const tokens: { text: string; kind: 'number' | 'name' | 'sign' }[] = [];
  const end = text.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw new FormulaError('syntax', text.slice(at, at + 20).trim());
    const [, number, name, sign] = match;
    if (number !== undefined) tokens.push({ text: number, kind: 'number' });
    else if (name !== undefined) tokens.push({ text: name.toLowerCase(), kind: 'name' });
    else tokens.push({ text: sign!, kind: 'sign' });
  }

  let position = 0;
  let depth = 0;
  const next = () => tokens[position]?.text;
  const take = (wanted?: string) => {
    const token = tokens[position];
    if (!token || (wanted !== undefined && token.text !== wanted))
      throw new FormulaError('syntax', token?.text ?? text);
    position += 1;
    return token;
  };
  const chain = (operators: readonly string[], inner: () => Node) => (): Node => {
    let left = inner();
    while (operators.includes(next() ?? '')) {
      const operator = take().text;
      left = { kind: 'binary', operator, left, right: inner() };
    }
    return left;
  };
  const atom = (): Node => {
    depth += 1;
    if (depth > MAX_DEPTH) throw new FormulaError('syntax', text.slice(0, 40));
    try {
      const token = take();
      if (token.kind === 'number')
        return { kind: 'number', value: Number(token.text.replace(',', '.')) };
      if (token.text === '-') return { kind: 'unary', value: atom() };
      if (token.text === '(') {
        const inner = expression();
        take(')');
        return inner;
      }
      if (token.kind !== 'name') throw new FormulaError('syntax', token.text);
      if (next() !== '(') return { kind: 'name', name: token.text };
      take('(');
      const values = [expression()];
      while (next() === ';') {
        take();
        values.push(expression());
      }
      take(')');
      const [least, most] =
        token.text === IF
          ? [3, 3]
          : Object.hasOwn(FUNCTIONS, token.text)
            ? FUNCTIONS[token.text]!.count
            : [0, -1];
      if (most < 0) throw new FormulaError('unknown', token.text);
      if (values.length < least || values.length > most)
        throw new FormulaError('syntax', token.text);
      return { kind: 'call', name: token.text, values };
    } finally {
      depth -= 1;
    }
  };
  const expression: () => Node = chain(
    ['<', '>', '<=', '>=', '=', '<>'],
    chain(['+', '-'], chain(['*', '/', '%'], atom)),
  );
  const result = expression();
  if (position < tokens.length) throw new FormulaError('syntax', next()!);
  if (parsed.size > 5000) parsed.clear();
  parsed.set(text, result);
  return result;
}

function compute(node: Node, lookup: (name: string) => number): number {
  switch (node.kind) {
    case 'number':
      return node.value;
    case 'name':
      return lookup(node.name);
    case 'unary':
      return -compute(node.value, lookup);
    case 'call': {
      const [first, second, third] = node.values as [Node, Node, Node];
      if (node.name === IF) return compute(compute(first, lookup) !== 0 ? second : third, lookup);
      return FUNCTIONS[node.name]!.run(...node.values.map((value) => compute(value, lookup)));
    }
    case 'binary': {
      const [a, b] = [compute(node.left, lookup), compute(node.right, lookup)];
      switch (node.operator) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return a / b;
        case '%':
          return a % b;
        case '<':
          return Number(a < b);
        case '>':
          return Number(a > b);
        case '<=':
          return Number(a <= b);
        case '>=':
          return Number(a >= b);
        case '=':
          return Number(a === b);
        default:
          return Number(a !== b);
      }
    }
  }
}

export type Value = number | string;

/** Rechnet eine Zahl oder Formel aus. Die Namen liefert `lookup`. */
export function evaluate(value: Value, lookup: (name: string) => number): number {
  const result = typeof value === 'number' ? value : compute(parse(value), lookup);
  if (!Number.isFinite(result)) throw new FormulaError('number', String(value));
  return result;
}

/**
 * Löst Werte auf, die sich aufeinander beziehen dürfen. Ein Kreis wird mit allen beteiligten Namen
 * gemeldet, statt endlos zu rechnen.
 */
export function resolve(values: Readonly<Record<string, Value>>): (name: string) => number {
  const known = new Map<string, number>();
  const open: string[] = [];
  const lookup = (name: string): number => {
    const ready = known.get(name);
    if (ready !== undefined) return ready;
    if (!Object.hasOwn(values, name)) throw new FormulaError('unknown', name);
    const start = open.indexOf(name);
    if (start >= 0) throw new FormulaError('cycle', [...open.slice(start), name].join(' → '));
    open.push(name);
    const result = evaluate(values[name]!, lookup);
    open.pop();
    known.set(name, result);
    return result;
  };
  return lookup;
}
