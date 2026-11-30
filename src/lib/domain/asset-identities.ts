import identities from './asset-identities.json' with { type: 'json' };
import { pocketAssets, type Asset } from './catalog.ts';

// Locally bundled names and precision let a returning device open its setup before the catalog request.
const specialSymbols: Record<string, string> = { BTC: '₿', ETH: 'ETH', SOL: 'SOL', CHF: 'Fr', AED: 'Dh', INR: '₹', THB: '฿' };
export const assetIdentities = new Map<string, Asset>(identities.map(([code, name, group, minorUnits]) => {
  const type = group === 'crypto' ? 'crypto' : 'fiat';
  const key = String(code);
  return [key, { code: key, name: String(name), type, symbol: specialSymbols[key] ?? key,
    precision: typeof minorUnits === 'number' ? minorUnits : 8, sources: [], history: { intraday: false, reference: false } }];
}));
for (const asset of pocketAssets) assetIdentities.set(asset.code, asset);
