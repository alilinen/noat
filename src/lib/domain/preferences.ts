import { isRecord, type Asset } from './catalog.ts';
import { parseAmount } from './conversion.ts';

export type PreviewRange = '24H' | '7D' | '1M' | '5Y';
export type CountdownStyle = 'rail' | 'dots';
export type Theme = 'pocket' | 'signal';
export type AppModule = 'converter' | 'indices';
export type Amounts = Record<string, string>;
export interface Preferences { v: 2; home: string; codes: string[] }
export const maxBases = 5;
export const defaultAmount = '1';
export const startingCodes = ['USD', 'EUR', 'JPY', 'GBP', 'CNY'];
export const initialBases = ['USD', 'EUR'];

export function parsePreferences(input: unknown, catalog: readonly Pick<Asset, 'code'>[]): Preferences | null {
  if (!isRecord(input) || (input.v !== 1 && input.v !== 2) || Object.keys(input).length !== 3) return null;
  const known = new Set(catalog.map(asset => asset.code));
  const { home, codes } = input;
  if (typeof home !== 'string' || !known.has(home) || !Array.isArray(codes) || codes.length > known.size
      || !codes.every(code => typeof code === 'string' && known.has(code)) || new Set(codes).size !== codes.length) return null;
  if (input.v === 1 && !codes.includes(home)) return null;
  return { v: 2, home, codes: input.v === 1 ? codes.filter(code => code !== home) : [...codes] };
}

function validAmount(raw: unknown, length = 1024): raw is string {
  return typeof raw === 'string' && raw.length <= length && parseAmount(raw) !== null;
}
function readAmounts(input: unknown, catalog: readonly Asset[], length: number): Amounts {
  return Object.fromEntries(isRecord(input) ? catalog.flatMap(({ code }) => {
    const raw = input[code];
    return validAmount(raw, length) ? [[code, raw.trim()]] : [];
  }) : []);
}

export function restoreDevice(stored: unknown, local: unknown, working: unknown, catalog: readonly Asset[]) {
  const preferences = parsePreferences(stored, catalog);
  const settings = isRecord(local) ? local : {};
  const conversion = isRecord(working) ? working : {};
  // Preserve implicit defaults from saved setups as well as explicit amounts.
  const legacyDefaults = (stored != null || local != null || working != null) && settings.defaultsVersion !== 1;
  const defaultBases = legacyDefaults ? ['GBP', 'USD', 'EUR', 'JPY', 'CAD'] : initialBases;
  const { home, codes } = preferences ?? { home: defaultBases[0], codes: legacyDefaults ? ['USD', 'EUR', 'JPY', 'CAD', 'AUD'] : [...startingCodes] };
  const previousChoices = preferences && isRecord(stored) && stored.v === 1 && Array.isArray(stored.codes) ? stored.codes : null;
  const choices = Array.isArray(settings.bases) ? settings.bases : previousChoices ?? (preferences ? [home] : defaultBases);
  const known = new Set(catalog.map(asset => asset.code));
  const bases = [...new Set(choices.filter((code: unknown): code is string => typeof code === 'string' && known.has(code)))].slice(0, maxBases);
  if (!bases.includes(home)) bases.splice(Math.min(bases.length, maxBases - 1), 1, home);
  const amounts = readAmounts(settings.amounts, catalog, 32);
  if (legacyDefaults) for (const code of bases) amounts[code] ??= '100';
  const baseEdits = readAmounts(conversion.baseEdits, catalog, 1024);
  const calculatorAmount = validAmount(conversion.calculatorAmount) ? conversion.calculatorAmount : null;
  let edited = home;
  let raw = baseEdits[home] ?? calculatorAmount ?? amounts[home] ?? defaultAmount;
  if (typeof conversion.code === 'string' && (conversion.code === home || codes.includes(conversion.code)) && validAmount(conversion.raw)) {
    edited = conversion.code;
    raw = conversion.raw;
    if (edited === home && !Object.hasOwn(conversion, 'baseEdits') && raw !== (amounts[home] ?? defaultAmount)) baseEdits[home] = raw;
  }
  const theme: Theme = settings.theme === 'signal' ? 'signal' : 'pocket';
  const defaultModule: AppModule = settings.defaultModule === 'indices' ? 'indices' : 'converter';
  const decimals = [2, 3, 4].includes(Number(settings.decimals)) ? Number(settings.decimals) : 2;
  const previewRange: PreviewRange = ['24H', '7D', '1M', '5Y'].includes(String(settings.previewRange)) ? settings.previewRange as PreviewRange : '24H';
  const countdownStyle: CountdownStyle = settings.countdownStyle === 'dots' ? 'dots' : 'rail';
  return { countdownStyle, home, codes, bases, amounts, baseEdits, calculatorAmount, edited, raw, theme, defaultModule, decimals, previewRange, chartUseAmount: settings.chartUseAmount === true };
}
