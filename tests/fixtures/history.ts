import { assetIdentities } from '../../src/lib/domain/asset-identities.ts';
import { buildIntraday, bucketAt, type Checkpoint } from '../../src/lib/domain/history.ts';
import type { Asset } from '../../src/lib/domain/catalog.ts';
import type { MarketQuote, Snapshot } from '../../src/lib/domain/rates.ts';

export const historyAssets: Asset[] = [...assetIdentities.values()].filter(asset => asset.type === 'fiat' && asset.code !== 'GBP' && asset.code !== 'USD')
  .sort((a, b) => a.code.localeCompare(b.code)).slice(0, 60).map(asset => ({ ...asset, sources: ['oxr'], history: { intraday: true, reference: false } }));
export function populatedHistory(codes: string[], base = 'GBP', now = Date.now()) {
  const end = bucketAt(now);
  const checkpoints: Checkpoint[] = Array.from({ length: 193 }, (_, i) => {
    const bucket = end - (192 - i) * 900_000, capturedAt = new Date(bucket).toISOString();
    const quotes = Object.fromEntries([base, ...codes].map((assetCode, n) => [assetCode, {
      assetCode, usdRate: 0.8 + n * 0.2 + i * 0.0001, source: 'oxr', sourceSymbol: assetCode,
      timePrecision: 'timestamp', observedAt: capturedAt, receivedAt: capturedAt, cadence: 'hourly'
    } satisfies MarketQuote]));
    const snapshot: Snapshot = { schemaVersion: 1, revision: i + 1, dataKind: 'market', generatedAt: capturedAt, quotes };
    return { bucket, capturedAt, snapshot };
  });
  return buildIntraday(checkpoints, base, codes, '48H', end);
}

import { fixedCross, pegPath } from '../../src/lib/domain/pegs.ts';
import type { PreviewBatch, HistoryPoint } from '../../src/lib/domain/history.ts';
import { packPeriod } from '../../src/lib/domain/history-packs.ts';
export function reusablePackFixture(period: string, codes: string[], count = 100, now = Date.now()) {
  const span = packPeriod(period)!;
  const days = Array.from({ length: count }, (_, i) => new Date(now - (count - i) * 86400000).toISOString().slice(0, 10));
  return { v: 2, period, packs: codes.map(code => ({ v: 2, code, period, fetchedAt: new Date(now).toISOString(),
    values: days.map((day, i) => [day, code === 'GBP' ? .8 : .9 + i * .001]).filter(([day]) => String(day) >= span.from && String(day) <= span.to)
  })) };
}
export function populatedPreviews(codes: string[], base = 'GBP', count = 8): PreviewBatch {
  const generatedAt = new Date().toISOString(), today = Date.parse(generatedAt.slice(0,10));
  const series = Object.fromEntries(codes.map(target => {
    const points: HistoryPoint[] = Array.from({length: count}, (_, i) => {
      const day = new Date(today - (count - 1 - i) * 86400000).toISOString().slice(0,10);
      const a = pegPath(base, day), b = pegPath(target, day), fixed = fixedCross(base,target,day);
      const rate = base === target || fixed ? 1 : 1.15 + i * .01;
      return { time: day+'T00:00:00.000Z', capturedAt: generatedAt, carried: false, sourceKey: `${a.anchor}/${b.anchor}`,
        value: base === target ? 1 : fixed?.rate ?? rate * Number(b.numerator*a.denominator) / Number(b.denominator*a.numerator),
        reference: { policy: base === target ? 'identity' : fixed ? 'official-peg' : 'frankfurter-usd-cross', base:a.anchor,quote:b.anchor,rate,observedOn:day,pegRules:[...a.rules,...b.rules] } };
    });
    return [target,{schemaVersion:1 as const, generatedAt,requested:{from:points[0].time.slice(0,10),to:generatedAt.slice(0,10),group:'day' as const},series:{base,target,range:'7D' as const,points,change:null,coverage:{from:points[0].time,to:points.at(-1)!.time,available:count,expected:count}}}];
  }));
  return {schemaVersion:1,base,range:'7D',generatedAt,series};
}
