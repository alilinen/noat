import { USD_IDENTITY, type MarketQuote, type Snapshot } from '../../src/lib/domain/rates.ts';

// Synthetic observations use a fixed date so running the local seed never refreshes their age.
const observedAt = '2026-11-09T12:00:00.000Z';
const receivedAt = '2026-11-09T12:01:00.000Z';
function hourly(assetCode: string, usdRate: number): MarketQuote {
  return { assetCode, usdRate, source: 'oxr', sourceSymbol: assetCode,
    timePrecision: 'timestamp', observedAt, receivedAt, cadence: 'hourly' };
}
export const fixtureSnapshot: Snapshot = {
  schemaVersion: 1, revision: 1, dataKind: 'fixture', generatedAt: receivedAt,
  quotes: {
    USD: USD_IDENTITY, GBP: hourly('GBP', 0.8), EUR: hourly('EUR', 0.92),
    JPY: hourly('JPY', 150), CAD: hourly('CAD', 1.39), AUD: hourly('AUD', 1.54)
  }
};
