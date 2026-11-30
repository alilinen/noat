import type { Quote, PegQuote } from './rates.ts';
import type { Asset } from './catalog.ts';
import { isAssetCode } from './catalog.ts';

export interface PegRule {
  version: string;
  assetCode: string;
  anchor: string;
  unitsPerAnchor: string;
  effectiveFrom: string;
  effectiveTo?: string;
  authority: string;
  sourceUrl: string;
  verifiedOn: string;
}

const verifiedOn = '2026-11-18';
export const officialPegs: readonly PegRule[] = [
  ['SAR', 'USD', '3.75', '1986-07-01', 'Saudi Central Bank', 'https://www.sama.gov.sa/en-US/MediaCenter/News/Pages/news-557.aspx'],
  ['XOF', 'EUR', '655.957', '1999-01-01', 'BCEAO', 'https://www.bceao.int/fr/content/histoire-du-franc-cfa'],
  ['XAF', 'EUR', '655.957', '1999-01-01', 'BEAC', 'https://www.beac.int/billets-pieces/histoire-franc-cfa/'],
  ['BAM', 'EUR', '1.95583', '2002-01-01', 'Central Bank of Bosnia and Herzegovina', 'https://www.cbbh.ba/content/DownloadAttachment/?id=0481f01f-515c-4693-9a80-ac3cef587c9d&langTag=en'],
  ['GIP', 'GBP', '1', '2011-02-10', 'Government of Gibraltar', 'https://www.gibraltarlaws.gov.gi/legislations/currency-notes-act-2011-2665/download'],
  ['NAD', 'ZAR', '1', '1993-09-15', 'Bank of Namibia', 'https://www.bon.com.na/Learn/Explore-Currency.aspx'],
  ['XCD', 'USD', '2.70', '1976-07-07', 'Eastern Caribbean Central Bank', 'https://cdn.eccb-centralbank.org/documents/2022-05-11-10-14-55-sijul09.pdf'],
  ['BZD', 'USD', '2', '1976-05-11', 'Central Bank of Belize', 'https://www.centralbank.org.bz/detail-pages/news/2026/05/11/belize-commemorates-50-years-of-exchange-rate-stability'],
  ['BBD', 'USD', '2', '1975-07-05', 'Central Bank of Barbados', 'https://cdn.centralbank.org.bb/documents/2022-02-15-09-47-04-EFSMAR2009.pdf']
].map(([assetCode, anchor, unitsPerAnchor, effectiveFrom, authority, sourceUrl]) => ({
  version: assetCode + '-2026-11-18', assetCode, anchor, unitsPerAnchor, effectiveFrom, authority, sourceUrl, verifiedOn
}));

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function activePeg(code: string, at: string, rules: readonly PegRule[] = officialPegs): PegRule | undefined {
  const date = at.slice(0, 10);
  if (!validDate(date)) return undefined;
  return rules.find(rule => rule.assetCode === code && rule.effectiveFrom <= date && (!rule.effectiveTo || date < rule.effectiveTo));
}

export function validatePegRegister(rules: readonly PegRule[], codes?: ReadonlySet<string>): boolean {
  const versions = new Set<string>();
  for (const rule of rules) {
    if (!isAssetCode(rule.assetCode) || !isAssetCode(rule.anchor) || rule.assetCode === 'USD'
      || !rule.version || versions.has(rule.version) || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rule.unitsPerAnchor)
      || rule.unitsPerAnchor.length > 40 || !(Number(rule.unitsPerAnchor) > 0) || !Number.isFinite(Number(rule.unitsPerAnchor))
      || !validDate(rule.effectiveFrom) || !validDate(rule.verifiedOn) || !rule.authority.trim()
      || !/^https:\/\/[^\s]+$/.test(rule.sourceUrl)
      || (rule.effectiveTo !== undefined && (!validDate(rule.effectiveTo) || rule.effectiveTo <= rule.effectiveFrom))
      || (codes && (!codes.has(rule.assetCode) || !codes.has(rule.anchor)))) return false;
    versions.add(rule.version);
    if (rules.some(other => other !== rule && other.assetCode === rule.assetCode
      && other.effectiveFrom < (rule.effectiveTo ?? '9999-12-31') && rule.effectiveFrom < (other.effectiveTo ?? '9999-12-31'))) return false;
  }
  // Checking each regime boundary also catches cycles which exist only during part of the register.
  for (const date of new Set(rules.flatMap(rule => [rule.effectiveFrom, ...(rule.effectiveTo ? [rule.effectiveTo] : [])]))) {
    for (const rule of rules) {
      const seen = new Set<string>();
      let code = rule.assetCode;
      for (let next = activePeg(code, date, rules); next; next = activePeg(code, date, rules)) {
        if (seen.has(code)) return false;
        seen.add(code);
        code = next.anchor;
      }
    }
  }
  return true;
}

function fraction(decimal: string): [bigint, bigint] {
  const [whole, digits = ''] = decimal.split('.');
  return [BigInt(whole + digits), 10n ** BigInt(digits.length)];
}

export function pegPath(code: string, at: string, rules: readonly PegRule[] = officialPegs) {
  const path: PegRule[] = [];
  let numerator = 1n, denominator = 1n;
  for (let rule = activePeg(code, at, rules); rule; rule = activePeg(code, at, rules)) {
    if (path.some(previous => previous.assetCode === code)) throw new TypeError('Cyclic peg path');
    path.push(rule);
    const [n, d] = fraction(rule.unitsPerAnchor);
    numerator *= n; denominator *= d;
    code = rule.anchor;
  }
  return { anchor: code, numerator, denominator, rules: path };
}

export function fixedCross(from: string, to: string, at: string, rules: readonly PegRule[] = officialPegs) {
  const source = pegPath(from, at, rules), target = pegPath(to, at, rules);
  if (source.anchor !== target.anchor || (!source.rules.length && !target.rules.length)) return null;
  return { rate: Number(target.numerator * source.denominator) / Number(target.denominator * source.numerator),
    rules: [...source.rules, ...target.rules] };
}

/** Resolve at each historical observation date; a closed interval resumes the direct code. */
export function requestPegAnchors(codes: Iterable<string>, at: string, rules: readonly PegRule[] = officialPegs): string[] {
  return [...new Set([...codes].map(code => pegPath(code, at, rules).anchor))];
}

if (!validatePegRegister(officialPegs)) throw new TypeError('Invalid official peg register');

/** Derive every dependant before publishing, dropping expired or unavailable paths. */
export function applyPegQuotes(current: Record<string, Quote>, catalog: Asset[], at: string,
  rules: readonly PegRule[] = officialPegs): Record<string, Quote> {
  let selected = current;
  function remove(code: string) {
    if (!(code in selected)) return;
    if (selected === current) selected = { ...current };
    delete selected[code];
  }
  for (const [code, quote] of Object.entries(current)) {
    if (quote?.source === 'official-peg' && !activePeg(code, at, rules)) remove(code);
  }
  for (const asset of catalog) {
    const path = pegPath(asset.code, at, rules);
    if (!path.rules.length) continue;
    const anchor = current[path.anchor];
    if (!anchor || anchor.source === 'official-peg') { remove(asset.code); continue; }
    const usdRate = anchor.usdRate * Number(path.numerator) / Number(path.denominator);
    if (!(usdRate > 0) || !Number.isFinite(usdRate)) { remove(asset.code); continue; }
    const quote: PegQuote = { assetCode: asset.code, usdRate, source: 'official-peg', cadence: 'fixed',
      peg: { anchor: path.anchor, rules: path.rules, ...(anchor.source === 'identity' ? {} : { market: anchor }) } };
    if (JSON.stringify(selected[asset.code]) === JSON.stringify(quote)) continue;
    if (selected === current) selected = { ...current };
    selected[asset.code] = quote;
  }
  return selected;
}
