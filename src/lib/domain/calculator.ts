const limit = 1_000_000_000_000n;
const rangeError = 'Each amount and the result must be between −1 trillion and 1 trillion.';
const syntaxError = 'Use decimal numbers with +, −, × or ÷.';

type Fraction = { numerator: bigint; denominator: bigint };
export type Calculation = { error: string; total?: never; complete?: never } | { total: string | null; complete: boolean; error?: never };

function add(left: Fraction, right: Fraction) {
  return {
    numerator: left.numerator * right.denominator + right.numerator * left.denominator,
    denominator: left.denominator * right.denominator
  };
}

function decimalResult({ numerator, denominator }: Fraction) {
  if (denominator < 0n) { numerator = -numerator; denominator = -denominator; }
  const sign = numerator < 0n ? '-' : '';
  const magnitude = numerator < 0n ? -numerator : numerator;
  if (magnitude > limit * denominator) return null;
  let digits = magnitude / denominator;
  let remainder = magnitude % denominator;
  if (remainder === 0n) return sign + digits;

  // A reduced fraction terminates when its denominator contains only factors of 2 and 5.
  let otherFactors = denominator;
  for (const factor of [2n, 5n]) {
    while (otherFactors % factor === 0n) otherFactors /= factor;
  }
  const terminates = magnitude % otherFactors === 0n;
  let places = 0;
  while (remainder !== 0n && (terminates || digits < 1_000_000_000_000_000n)) {
    remainder *= 10n;
    digits = digits * 10n + remainder / denominator;
    remainder %= denominator;
    places++;
  }
  if (remainder * 2n >= denominator) digits++;
  const text = digits.toString().padStart(places + 1, '0');
  const fraction = text.slice(-places).replace(/0+$/, '');
  return sign + text.slice(0, -places) + (fraction ? '.' + fraction : '');
}

export function calculateExpression(expression: unknown): Calculation {
  if (typeof expression !== 'string' || expression.length > 512) return { error: syntaxError };
  const text = expression.trim().replaceAll('−', '-').replaceAll('×', '*').replaceAll('÷', '/');
  const operand = /\s*(-?)\s*(\d+(?:\.\d*)?|\.\d+)\s*/y;
  let sum = { numerator: 0n, denominator: 1n };
  let term = { numerator: 0n, denominator: 1n };
  let operator = '+', offset = 0, complete = false;

  // Accumulate a product or quotient before folding it into the sum.
  while (true) {
    operand.lastIndex = offset;
    const match = operand.exec(text);
    if (!match) {
      if (!/^\s*-?\s*\.?$/.test(text.slice(offset))) return { error: syntaxError };
      if (offset === 0) return { total: null, complete: false };
      break;
    }
    const [whole, fraction = ''] = match[2].split('.');
    const denominator = 10n ** BigInt(fraction.length);
    const units = BigInt(whole + fraction);
    if (units > limit * denominator) return { error: rangeError };
    const numerator = match[1] ? -units : units;
    if (operator === '+' || operator === '-') {
      sum = add(sum, term);
      term = { numerator: operator === '-' ? -numerator : numerator, denominator };
    } else if (operator === '*') {
      term.numerator *= numerator;
      term.denominator *= denominator;
    } else {
      if (numerator === 0n) return { error: 'Cannot divide by zero.' };
      term.numerator *= denominator;
      term.denominator *= numerator;
    }
    offset = operand.lastIndex;
    if (offset === text.length) { complete = true; break; }
    operator = text[offset++];
    if (!'+-*/'.includes(operator)) return { error: syntaxError };
  }

  const total = decimalResult(add(sum, term));
  return total === null ? { error: rangeError } : { total, complete };
}

// Decimal strings retain differences smaller than floating point can represent.
export function equalDecimals(left: string, right: string): boolean {
  function canonical(raw: string) {
    const match = raw.trim().match(/^(-?)(\d*)(?:\.(\d*))?$/);
    if (!match || !(match[2] || match[3])) return null;
    const whole = match[2].replace(/^0+/, '') || '0';
    const fraction = (match[3] ?? '').replace(/0+$/, '');
    return (match[1] && (whole !== '0' || fraction) ? '-' : '') + whole + (fraction ? '.' + fraction : '');
  }
  const value = canonical(left);
  return value !== null && value === canonical(right);
}
