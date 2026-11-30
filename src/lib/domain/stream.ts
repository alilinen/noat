import { isRecord, type Asset } from './catalog.ts';
import { parseSnapshot, type MarketQuote, type Snapshot } from './rates.ts';

export const maxStreamChars = 512 * 1024;
const newYork = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

/** Latest Friday close, only during the regular FX weekend (New York time). */
export function fxWeekendClose(now: number): number | null {
  const parts = Object.fromEntries(newYork.formatToParts(now).map(part => [part.type, part.value]));
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const days = parts.weekday === 'Fri' && minute >= 16 * 60 + 59 ? 0 : parts.weekday === 'Sat' ? 1
    : parts.weekday === 'Sun' && minute < 17 * 60 + 5 ? 2 : null;
  if (days === null) return null;
  const friday = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) - days);
  // Use Friday's offset: US daylight saving can change during this weekend.
  const noon = newYork.formatToParts(friday + 12 * 3_600_000);
  const offset = 12 - Number(noon.find(part => part.type === 'hour')!.value);
  return friday + ((16 + offset) * 60 + 59) * 60_000;
}

export function streamSession(quote: Pick<MarketQuote, 'source' | 'sourceSymbol' | 'observedAt'>, kind: Asset['type'] | undefined, now: number) {
  if (quote.source !== 'finnhub' || !quote.observedAt) return null;
  if (now - Date.parse(quote.observedAt) <= 5 * 60_000) return 'Recent trade';
  if (kind === 'fiat' && /^OANDA:[A-Z]{3}_[A-Z]{3}$/.test(quote.sourceSymbol) && !quote.sourceSymbol.includes('TRY')) {
    const parts = Object.fromEntries(newYork.formatToParts(now).map(part => [part.type, part.value]));
    const minute = Number(parts.hour) * 60 + Number(parts.minute);
    const close = 16 * 60 + 59, open = 17 * 60 + 5;
    if (parts.weekday === 'Sat' || (parts.weekday === 'Fri' && minute >= close)
      || (parts.weekday === 'Sun' && minute < open) || (minute >= close && minute < open)) return 'Outside regular FX hours';
  }
  return 'No recent trade';
}

export function applyStreamFrame(data: unknown, current: Snapshot | null, catalog: Asset[], expectSnapshot: boolean): Snapshot | null {
  if (typeof data !== 'string' || data.length > maxStreamChars) return null;
  let frame: unknown;
  try { frame = JSON.parse(data); } catch { return null; }
  if (!isRecord(frame)) return null;
  if (frame.type === 'snapshot') {
    const next = parseSnapshot(frame.snapshot, catalog);
    if (!next) return null;
    return current?.dataKind === 'market' && next.revision <= current.revision ? current : next;
  }
  if (expectSnapshot || !current || current.dataKind !== 'market' || frame.type !== 'delta' || frame.schemaVersion !== 1
    || frame.previousRevision !== current.revision || typeof frame.revision !== 'number' || frame.revision <= current.revision
    || !isRecord(frame.quotes) || Object.keys(frame.quotes).length === 0) return null;
  return parseSnapshot({ ...current, revision: frame.revision, generatedAt: frame.generatedAt,
    quotes: { ...current.quotes, ...frame.quotes } }, catalog);
}
