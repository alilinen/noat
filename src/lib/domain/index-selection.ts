import { assetIdentities } from './asset-identities.ts';

export const initialIndexCodes = ['GBP', 'EUR', 'USD'];
export const indexSetupKey = 'noat-indices-view';
// Keep selection validation independent of history data and chart code.
export function parseIndexCodes(value: unknown): string[] | null {
  return Array.isArray(value) && value.length > 0 && value.length <= 8
    && new Set(value).size === value.length
    && value.every(code => typeof code === 'string' && /^[A-Z]{3}$/.test(code) && assetIdentities.get(code)?.type === 'fiat')
    ? [...value] : null;
}
