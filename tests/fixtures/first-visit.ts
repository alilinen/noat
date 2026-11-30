import { pocketAssets, type Asset } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from './pocket.ts';

export const firstVisitCatalog: Asset[] = [...pocketAssets, { code: 'CNY', name: 'Chinese yuan', symbol: '¥',
  type: 'fiat', precision: 2, sources: ['oxr'], history: { intraday: false, reference: false } }];
export const firstVisitSnapshot = { ...fixtureSnapshot,
  quotes: { ...fixtureSnapshot.quotes, CNY: { ...fixtureSnapshot.quotes.GBP, assetCode: 'CNY', sourceSymbol: 'CNY', usdRate: 7.2 } } };
