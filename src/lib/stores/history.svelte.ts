import { compactTime } from '../domain/history-view';
import type { Asset } from '../domain/catalog';
import { fetchPackedHistory } from './history-compute';
import { HistoryTransportError } from './history-error';
import { bucketAt, parseIntraday, parsePreviews, parseReferenceHistory, type ReferenceHistory, type ReferenceRange, type IntradayBatch, type PreviewBatch } from '../domain/history';
import { readHistoryCache, saveHistoryCache } from '../storage/public-cache';

export class History {
  batch = $state<IntradayBatch | null>(null);
  loading = $state(false);
  error = $state('');
  storageIssue = $state('');
  reference = $state<ReferenceHistory | null>(null);
  referenceLoading = $state(false);
  referenceError = $state('');
  private referenceLast = '';
  private referenceVersion = 0;
  private last = '';
  private version = 0;

  async load(base: string, codes: string[], at: number, catalog: readonly Pick<Asset, 'code'>[]) {
    const known = new Set(catalog.map(asset => asset.code));
    const symbols = known.has(base) ? [...new Set(codes.filter(code => code !== base && known.has(code)))].sort() : [];
    const key = `${base}:${symbols.join(',')}:${bucketAt(at)}`;
    if (key === this.last) return;
    this.last = key;
    const version = ++this.version;
    if (this.batch?.base !== base || !symbols.length) this.batch = null;
    else this.batch = { ...this.batch, series: Object.fromEntries(Object.entries(this.batch.series).filter(([code]) => symbols.includes(code))) };
    this.error = '';
    if (!symbols.length) { this.loading = false; return; }
    this.loading = true;
    const merge = (next: IntradayBatch) => {
      this.batch = { ...next, series: { ...this.batch?.series, ...next.series } };
    };
    const chunks: string[][] = [];
    for (let i = 0; i < symbols.length; i += 50) chunks.push(symbols.slice(i, i + 50));
    const results = await Promise.all(chunks.map(async chunk => {
      const request = '/api/rates/intraday?' + new URLSearchParams({ base, symbols: chunk.join(','), range: '24H' });
      const validate = (input: unknown) => {
        const data = parseIntraday(input);
        return data?.base === base && data.range === '24H' && chunk.every(code => data.series[code])
          && Object.keys(data.series).length === chunk.length ? data : null;
      };
      try {
        const cached = await readHistoryCache(request, validate, 300_000);
        if (version !== this.version) return {};
        if (cached) {
          merge(cached.data);
          if (!navigator.onLine || !cached.stale) return { fetchedAt: cached.fetchedAt };
        }
      } catch { if (version === this.version) this.storageIssue = 'History cannot be read from this device.'; }
      if (version !== this.version) return {};
      try {
        if (!navigator.onLine) throw new Error('Offline');
        const response = await fetch(request);
        if (!response.ok) throw new Error('History unavailable');
        const next = validate(await response.json());
        if (!next) throw new Error('Invalid history');
        if (version !== this.version) return {};
        merge(next);
        try { await saveHistoryCache(request, next, validate); }
        catch { if (version === this.version) this.storageIssue = 'History cannot be saved on this device. This visit can still show observations.'; }
        return {};
      } catch { return { failed: true }; }
    }));
    if (version !== this.version) return;
    const saved = results.flatMap(result => result.fetchedAt === undefined ? [] : [result.fetchedAt]);
    this.error = results.some(result => result.failed)
      ? this.batch && Object.keys(this.batch.series).length ? 'Update unavailable · saved history' : 'History is unavailable.'
      : saved.length ? `Saved · ${compactTime(Math.min(...saved))}` : '';
    this.loading = false;
  }

  previews = $state<Record<string, ReferenceHistory>>({});
  previewsBase = $state('');
  previewsRange = $state<PreviewBatch['range']>('7D');
  previewsLoading = $state(false);
  previewsError = $state('');
  private previewLast = '';
  private previewVersion = 0;

  async loadPreviews(base: string, codes: string[], at: number, catalog: readonly Pick<Asset, 'code'>[], range: PreviewBatch['range'] = '7D') {
    const known = new Set(catalog.map(a => a.code));
    const symbols = known.has(base) ? [...new Set(codes.filter(code => code !== base && known.has(code)))].sort() : [];
    const key = `${base}:${range}:${symbols.join(',')}:${Math.floor(at / 3_600_000)}`;
    if (key === this.previewLast) return;
    this.previewLast = key;
    const version = ++this.previewVersion;
    this.previews = this.previewsBase === base && this.previewsRange === range ? Object.fromEntries(Object.entries(this.previews).filter(([code]) => symbols.includes(code))) : {};
    this.previewsBase = base; this.previewsRange = range; this.previewsError = ''; this.previewsLoading = !!symbols.length;
    const saved: number[] = [];
    const chunks: string[][] = [];
    for (let i = 0; i < symbols.length; i += 50) chunks.push(symbols.slice(i, i + 50));
    const results = await Promise.all(chunks.map(async chunk => {
      const request = '/api/rates/previews?' + new URLSearchParams({ base, symbols: chunk.join(','), ...(range === '7D' ? {} : { range }) });
      const validate = (input: unknown) => {
        const data = parsePreviews(input);
        return data?.base === base && data.range === range && chunk.every(code => data.series[code]) && Object.keys(data.series).length === chunk.length ? data : null;
      };
      try {
        const cached = await readHistoryCache(request, validate, 3_600_000);
        if (version !== this.previewVersion) return false;
        if (cached) {
          this.previews = { ...this.previews, ...cached.data.series };
          if (!navigator.onLine || !cached.stale) { saved.push(cached.fetchedAt); return false; }
        }
      } catch { if (version === this.previewVersion) this.storageIssue = 'History cannot be read from this device.'; }
      if (version !== this.previewVersion) return false;
      try {
        if (!navigator.onLine) throw new Error('Offline');
        let input: unknown;
        try { input = await fetchPackedHistory(request); }
        catch(error) { if(error instanceof HistoryTransportError && !(error.status===404 && error.path==='/api/rates/archive'))throw error; const response = await fetch(request, { signal: AbortSignal.timeout(15_000) }); if (!response.ok) throw new Error('History unavailable'); input = await response.json(); }
        const data = validate(input);
        if (!data) throw new Error('Invalid history');
        if (version !== this.previewVersion) return false;
        this.previews = { ...this.previews, ...data.series };
        try { await saveHistoryCache(request, data, validate); }
        catch { if (version === this.previewVersion) this.storageIssue = 'History cannot be saved on this device.'; }
        return false;
      } catch { return true; }
    }));
    if (version !== this.previewVersion) return;
    this.previewsLoading = false;
    this.previewsError = results.some(Boolean) ? Object.keys(this.previews).length ? 'Update unavailable · saved history' : 'History is unavailable.' : saved.length ? `Saved · ${compactTime(Math.min(...saved))}` : '';
  }

  async loadReference(base: string, target: string, range: ReferenceRange, at: number) {
    const request = '/api/rates/history?' + new URLSearchParams({ base, target, range, archive: '1' });
    const key = `${request}:${Math.floor(at / (this.reference?.archive?.complete === false ? 60_000 : 3_600_000))}`;
    if (key === this.referenceLast) return;
    this.referenceLast = key;
    const version = ++this.referenceVersion;
    if (this.reference?.series.base !== base || this.reference.series.target !== target || this.reference.series.range !== range) this.reference = null;
    this.referenceLoading = true; this.referenceError = '';
    const validate = (input: unknown) => {
      const data = parseReferenceHistory(input);
      return data?.series.base === base && data.series.target === target && data.series.range === range ? data : null;
    };
    let fetchedAt: number | null = null;
    try {
      const cached = await readHistoryCache(request, validate, 3_600_000);
      if (version !== this.referenceVersion) return;
      if (cached) {
        this.reference = cached.data; fetchedAt = cached.fetchedAt;
        this.referenceError = `Saved · ${compactTime(cached.fetchedAt)}`;
        if (!navigator.onLine || !cached.stale && (cached.data.archive?.complete !== false || at - cached.fetchedAt < 60_000)) { this.referenceLoading = false; return; }
      }
    } catch { if (version === this.referenceVersion) this.storageIssue = 'Reference history cannot be read from this device.'; }
    if (version !== this.referenceVersion) return;
    try {
      if (!navigator.onLine) throw new Error('Offline');
      let input: unknown;
      try { input = await fetchPackedHistory(request); }
      catch(error) { if(error instanceof HistoryTransportError && !(error.status===404 && error.path==='/api/rates/archive'))throw error; const response = await fetch(request, { signal: AbortSignal.timeout(15_000) }); if (!response.ok) throw new Error('Reference history unavailable'); input = await response.json(); }
      const next = validate(input);
      if (!next) throw new Error('Invalid reference history');
      if (version !== this.referenceVersion) return;
      this.reference = next; this.referenceError = '';
      try { await saveHistoryCache(request, next, validate); }
      catch { if (version === this.referenceVersion) this.storageIssue = 'Reference history cannot be saved on this device. This visit can still show observations.'; }
    } catch {
      if (version === this.referenceVersion) this.referenceError = this.reference
        ? `Update unavailable · saved ${compactTime(fetchedAt ?? Date.parse(this.reference.generatedAt))}` : 'Reference history is unavailable.';
    } finally { if (version === this.referenceVersion) this.referenceLoading = false; }
  }

}
