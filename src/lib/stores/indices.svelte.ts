import { parseIndexSummary, parseIndexHistory, type IndexSummary, type IndexHistory, type IndexPeriod } from '../domain/indices';
import { readIndexSummary, readIndexHistories, saveIndexSummary, saveIndexHistory } from '../storage/indices-cache';
import { showSavedFirst } from '../storage/saved-first';

export class Indices {
  summary = $state<IndexSummary | null>(null);
  history = $state<IndexHistory | null>(null);
  loading = $state(false);
  historyLoading = $state(false);
  error = $state('');
  historyError = $state('');
  storageIssue = $state('');
  offline = $state(false);
  private summarySaved = $state(false);
  private summaryController?: AbortController;
  private historyController?: AbortController;
  private summaries = new Map<IndexPeriod, { data: IndexSummary; checked: number }>();
  private histories = new Map<string, IndexHistory>();
  private stopped = false;

  get saved() {
    return this.summarySaved || !!this.history && !!this.summary && (this.history.latestDate !== this.summary.latestDate
      || Date.parse(this.history.fetchedAt) < Date.parse(this.summary.fetchedAt));
  }

  async loadSummary(period: IndexPeriod, force = false) {
    this.summaryController?.abort();
    const controller = this.summaryController = new AbortController();
    const current = () => !this.stopped && !controller.signal.aborted;
    this.offline = !navigator.onLine; this.error = '';
    const memory = this.summaries.get(period);
    this.summary = memory?.data ?? (this.summary?.period === period ? this.summary : null);
    if (memory) this.summarySaved = false;
    if (memory && !force && Date.now() - memory.checked < 900_000) { this.loading = false; return; }
    this.loading = true;
    let received = false;
    const cached = readIndexSummary(period).then(saved => {
      if (this.summaryController === controller && !this.stopped && saved
        && (!received || Date.parse(saved.fetchedAt) > Date.parse(this.summary?.fetchedAt ?? ''))) {
        if (!this.summary || Date.parse(saved.fetchedAt) >= Date.parse(this.summary.fetchedAt)) {
          this.summary = saved; this.summarySaved = true;
        }
        if (this.error) this.error = !navigator.onLine ? 'Offline · saved indices' : 'Update unavailable · saved indices';
      }
    }).catch(() => { if (current()) this.storageIssue = 'Indices cannot be saved on this device.'; });
    await showSavedFirst(cached);
    if (!current()) return;
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      if (!navigator.onLine) throw new Error('Offline');
      const response = await fetch(`/api/indices/summary?period=${period}`, { signal: controller.signal });
      if (!response.ok) throw new Error('Unavailable');
      const next = parseIndexSummary(await response.json(), period); if (!next) throw new Error('Invalid summary');
      if (!current()) return;
      received = true;
      if (this.summary && Date.parse(next.fetchedAt) < Date.parse(this.summary.fetchedAt)) {
        this.summarySaved = true; this.error = 'Update unavailable · saved indices'; return;
      }
      this.summary = next; this.summarySaved = false;
      this.summaries.set(period, { data: next, checked: Date.now() });
      void saveIndexSummary(next).catch(() => { if (current()) this.storageIssue = 'Indices cannot be saved on this device.'; });
    } catch {
      await Promise.race([cached, new Promise(resolve => setTimeout(resolve, 150))]);
      if (this.summaryController === controller && !this.stopped) this.error = !navigator.onLine ? this.summary ? 'Offline · saved indices' : 'Offline · no saved indices' : this.summary ? 'Update unavailable · saved indices' : 'Indices unavailable';
    } finally {
      clearTimeout(timeout);
      if (this.summaryController === controller && !this.stopped) this.loading = false;
    }
  }
  async loadHistory(period: IndexPeriod, codes: string[], latestDate: string, fetchedAt: string) {
    this.historyController?.abort();
    const controller = this.historyController = new AbortController();
    const current = () => !this.stopped && !controller.signal.aborted;
    this.historyError = ''; this.historyLoading = true;
    const key = (code: string) => `${period}:${code}`;
    const acceptable = (value: IndexHistory) => value.latestDate === latestDate && (!navigator.onLine || Date.parse(value.fetchedAt) >= Date.parse(fetchedAt));
    const assemble = () => {
      const values = codes.map(code => this.histories.get(key(code)));
      const complete = values.every(value => value);
      const fresh = complete && values.every(value => acceptable(value!));
      const savedTogether = complete && values.every(value => value!.latestDate === values[0]!.latestDate && value!.fetchedAt === values[0]!.fetchedAt);
      if (fresh || savedTogether) this.history = { ...values[0]!, series: values.flatMap(value => value!.series) };
      else if (this.history?.period !== period || codes.some(code => !this.history!.series.some(series => series.code === code))) this.history = null;
      // Keep the last complete comparison visible while newer observations load.
      // Never construct a saved comparison from currencies captured on different days.
    };
    assemble();
    let received = false;
    const cached = readIndexHistories(period, codes).then(saved => {
      if (this.historyController !== controller || this.stopped || received) return;
      for (const data of saved) {
        const id = key(data.series[0].code), previous = this.histories.get(id);
        if (!previous || Date.parse(data.fetchedAt) >= Date.parse(previous.fetchedAt)) this.histories.set(id, data);
      }
      assemble();
      if (this.history) this.historyError = '';
    }).catch(() => { if (current()) this.storageIssue = 'Indices cannot be saved on this device.'; });
    await showSavedFirst(cached);
    if (!current()) return;
    const missing = codes.filter(code => !this.histories.has(key(code)) || !acceptable(this.histories.get(key(code))!));
    if (!missing.length) { this.historyLoading = false; return; }
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      if (!navigator.onLine) throw new Error('Offline');
      const response = await fetch('/api/indices/history?' + new URLSearchParams({ period, codes: missing.join(',') }), { signal: controller.signal });
      if (!response.ok) throw new Error('Unavailable');
      const next = parseIndexHistory(await response.json(), period, missing); if (!next) throw new Error('Invalid history');
      if (!current()) return;
      // The summary may have crossed a daily publication; reload it before mixing versions.
      if (next.latestDate !== latestDate) { void this.loadSummary(period, true); return; }
      received = true;
      for (const series of next.series) {
        const previous = this.histories.get(key(series.code));
        if (!previous || Date.parse(next.fetchedAt) >= Date.parse(previous.fetchedAt)) this.histories.set(key(series.code), { ...next, series: [series] });
      }
      while (this.histories.size > 80) this.histories.delete(this.histories.keys().next().value!);
      assemble();
      void saveIndexHistory(next).catch(() => { if (current()) this.storageIssue = 'Indices cannot be saved on this device.'; });
    } catch { if (this.historyController === controller && !this.stopped) this.historyError = this.history
      ? !navigator.onLine ? 'Offline · saved history' : 'Update unavailable · saved history'
      : !navigator.onLine ? 'Open this period and these currencies online to save their history.' : 'History unavailable. Try again.'; }
    finally { clearTimeout(timeout); if (this.historyController === controller && !this.stopped) this.historyLoading = false; }
  }
  stop() { this.stopped = true; this.summaryController?.abort(); this.historyController?.abort(); }
}
