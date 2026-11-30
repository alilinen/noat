import type { Asset } from './catalog.ts';
import type { Conversion } from './conversion.ts';
import { observationTime, type MarketQuote, type ObservationTime, type Snapshot } from './rates.ts';
import { fxWeekendClose, streamSession } from './stream.ts';

const day = 86_400_000;

// USD's arithmetic identity has no timestamp. Its UI freshness follows the latest
// real FX observation in the dataset, never publication/download time or crypto ticks.
export function usdDatasetObservation(snapshot: Snapshot | null, catalog: Asset[]): MarketQuote | undefined {
  const fiat = new Set(catalog.filter(asset => asset.type === 'fiat').map(asset => asset.code));
  let latest: MarketQuote | undefined;
  for (const quote of Object.values(snapshot?.quotes ?? {})) {
    if (quote.source === 'identity' || quote.source === 'official-peg' || !fiat.has(quote.assetCode)) continue;
    if (!latest || Date.parse(observationTime(quote)) > Date.parse(observationTime(latest))) latest = quote;
  }
  return latest;
}

export function compactAge(quote: ObservationTime, now: number): string {
  const elapsed = Math.max(0, now - Date.parse(observationTime(quote)));
  // Daily observations have no intraday timestamp: compare UTC calendar dates.
  const days = quote.timePrecision === 'date'
    ? Math.floor(now / day) - Math.floor(Date.parse(quote.observedOn) / day)
    : Math.floor(elapsed / day);
  if (days >= 30) return `${Math.floor(days / 30)}m`;
  if (days >= 7) return `${Math.floor(days / 7)}w`;
  if (days >= 1) return `${days}d`;
  if (quote.timePrecision === 'date') return 'Today';
  if (elapsed >= 3_600_000) return `${Math.floor(elapsed / 3_600_000)}h`;
  if (elapsed >= 60_000) return `${Math.floor(elapsed / 60_000)}min`;
  return 'Now';
}

export function delayedRate(quote: MarketQuote, now: number, catalog: Asset[]): boolean {
  const age = now - Date.parse(observationTime(quote));
  if (age > 7 * day) return true;
  const kind = catalog.find(asset => asset.code === quote.assetCode)?.type;
  const close = kind === 'fiat' ? fxWeekendClose(now) : null;
  if (close !== null) {
    // A normal close must not erase a feed problem that already existed on Friday.
    const tolerance = quote.cadence === 'streaming' ? 5 * 60_000 : quote.cadence === 'hourly' ? 2 * 3_600_000 : 3 * day;
    return close - Date.parse(observationTime(quote)) > tolerance;
  }
  if (quote.cadence === 'streaming') {
    return streamSession(quote, kind, now) === 'No recent trade';
  }
  return age > (quote.cadence === 'hourly' ? 2 * 3_600_000 : 3 * day);
}

/** Describe the displayed base pair, using its slowest required market feed. */
export function conversionCadence(result: Conversion, catalog: Asset[], now: number,
  state: 'online' | 'offline' | 'unavailable' = 'online') {
  if (result.value === null) return null;
  if (!result.legs.length) return { label: 'Fixed', title: 'Fixed conversion rate' };
  if (state !== 'online') return { label: 'Saved', title: 'Using saved rates' };
  if (result.legs.some(quote => delayedRate(quote, now, catalog))) return { label: 'Delayed', title: 'Rate updates are delayed' };
  if (result.legs.some(quote => quote.cadence === 'daily')) return { label: 'Daily', title: 'Daily reference rates' };
  if (result.legs.some(quote => quote.cadence === 'hourly')) return { label: 'Hourly', title: 'Hourly rate updates' };
  if (result.legs.some(quote => streamSession(quote, catalog.find(asset => asset.code === quote.assetCode)?.type, now) === 'Outside regular FX hours')) {
    return { label: 'Closed', title: 'Outside regular FX hours' };
  }
  return { label: 'Live', title: 'Live feed · delivered every minute' };
}
