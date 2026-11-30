import { resolve } from 'node:path';
import { SqliteDatabase } from './database.ts';
import { openFinnhub } from './finnhub.ts';
import { FinnhubConnection } from '../providers/finnhub-connection.ts';
import { subscriptionInstruments } from '../providers/finnhub.ts';
import { catalogWithPegs, observedCatalog, pollMatrices } from '../providers/matrices.ts';
import { applyPegQuotes } from '../../domain/pegs.ts';
import { mergeQuotes, parseSnapshot, USD_IDENTITY, type MarketQuote, type Snapshot } from '../../domain/rates.ts';
import type { Asset } from '../../domain/catalog.ts';
import { readCatalog, readPublishedRates, writeMarketSnapshot } from '../rates.ts';
import { responseCache } from './response-cache.ts';
import { checkpointHistory } from '../intraday.ts';
import { refreshArchive } from '../reference-archive.ts';

export class RateRuntime {
  readonly db: SqliteDatabase;
  readonly cache = responseCache();
  private catalog: Asset[] = [];
  private snapshot: Snapshot | null = null;
  private pending: MarketQuote[] = [];
  private feed?: FinnhubConnection;
  private timer?: ReturnType<typeof setInterval>;
  private wake?: ReturnType<typeof setTimeout>;
  private wakeAt = Infinity;
  private stopped = false;
  private work?: Promise<void>;
  private lastCapture = 0;
  private lastArchive = 0;
  private restored?: Promise<void>;
  private indicesTimer?: ReturnType<typeof setInterval>;
  private indicesStart?: ReturnType<typeof setTimeout>;
  private indicesWork?: Promise<void>;
  private matrixWork?: Promise<void>;
  private matrixQuotes: MarketQuote[] = [];
  private archiveWork?: Promise<void>;
  private sockets = new Set<{ close(): void }>();
  private instruments;
  private state;
  readonly settings: Partial<NodeJS.ProcessEnv>;
  constructor(settings: Partial<NodeJS.ProcessEnv> = process.env, path = settings.NOAT_DATABASE_PATH ?? resolve('.data/rates.sqlite')) {
    this.settings = settings;
    this.db = new SqliteDatabase(path);
    this.db.migrate();
    this.state = this.db.keyValues();
    this.instruments = subscriptionInstruments(settings.FINNHUB_INSTRUMENTS, Date.now());
  }
  private restore() {
    return this.restored ??= readPublishedRates(this.db).then(async saved => {
      if (saved) { this.catalog = await readCatalog(this.db); this.snapshot = saved.snapshot; }
    });
  }
  start() {
    if (this.timer || this.settings.NOAT_DISABLE_INGEST === 'true') return;
    this.timer = setInterval(() => void this.tick().catch(() => console.warn('Scheduled rate update failed')), 60_000);
    this.timer.unref();
    void this.tick().catch(() => console.warn('Initial rate update failed'));
    // Indices have their own daily publication and never block currency startup or minute updates.
    // The seed and ingestion code stay in an independently loaded server chunk.
    const indices = () => {
      if (this.stopped || this.indicesWork) return;
      this.indicesWork = import('../indices/service.ts').then(module => this.stopped ? undefined : module.refreshIndices(this.db))
        .catch(() => console.warn('Index refresh unavailable; keeping stored history'))
        .finally(() => this.indicesWork = undefined);
    };
    this.indicesStart = setTimeout(indices, 30_000); this.indicesStart.unref();
    this.indicesTimer = setInterval(indices, 900_000); this.indicesTimer.unref();
  }
  private async wakeBy(at: number) {
    if (this.stopped || at >= this.wakeAt) return;
    clearTimeout(this.wake); this.wakeAt = at;
    this.wake = setTimeout(() => {
      this.wakeAt = Infinity;
      if (!this.stopped) void this.feed?.maintain().catch(() => console.warn('Feed maintenance failed'));
    }, Math.max(0, at - Date.now()));
    this.wake.unref();
  }
  async tick() {
    if (this.stopped) return;
    if (this.work) return this.work;
    this.work = this.update().finally(() => this.work = undefined);
    return this.work;
  }
  private async update() {
    await this.restore();
    const key = this.settings.FINNHUB_API_KEY;
    if (key && this.instruments.size && !this.feed) {
      this.feed = new FinnhubConnection({ instruments: this.instruments, storage: this.state,
        open: async () => {
          const result = await openFinnhub(key);
          if (result.webSocket) {
            const socket = result.webSocket;
            this.sockets.add(socket);
            socket.addEventListener('close', () => this.sockets.delete(socket));
            if (this.stopped) socket.close();
          }
          return result;
        }, wakeBy: at => this.wakeBy(at),
        commit: async quotes => {
          // Keep only the newest tick per asset between minute publications.
          const latest = new Map(this.pending.map(quote => [quote.assetCode, quote]));
          for (const quote of quotes) {
            const previous = latest.get(quote.assetCode);
            if (!previous || Date.parse(quote.observedAt ?? '') >= Date.parse(previous.observedAt ?? '')) latest.set(quote.assetCode, quote);
          }
          this.pending = [...latest.values()];
        }, waitUntil: work => { void work.catch(() => console.warn('Feed task failed')); }
      });
    }
    if (!this.matrixWork) {
      this.matrixWork = pollMatrices(this.state, this.settings.OXR_APP_ID)
        .then(quotes => { if (!this.stopped) this.matrixQuotes.push(...quotes); })
        .catch(() => console.warn('Reference refresh unavailable; keeping stored rates'))
        .finally(() => this.matrixWork = undefined);
    }
    // The first publication needs some data. Subsequent minute publications use
    // completed provider work and never wait for the next hourly/daily request.
    if (!this.snapshot) await this.matrixWork;
    if (this.stopped) return;
    await this.feed?.maintain();
    const candidates = [...this.matrixQuotes, ...this.pending]; this.matrixQuotes = []; this.pending = [];
    const at = new Date().toISOString();
    const liveCodes = [...this.instruments.values()].map(item => item.assetCode);
    const catalog = catalogWithPegs(observedCatalog(this.catalog, candidates, liveCodes), at);
    const current = this.snapshot?.quotes ?? { USD: USD_IDENTITY };
    const merged = mergeQuotes(current, candidates, catalog);
    const quotes = merged && applyPegQuotes(merged, catalog, at);
    if (catalog.length && quotes && (quotes !== current || catalog !== this.catalog)) {
      const snapshot = parseSnapshot({ schemaVersion: 1, dataKind: 'market', revision: (this.snapshot?.revision ?? 0) + 1, generatedAt: at, quotes }, catalog);
      if (!snapshot) throw new Error('Invalid collected snapshot');
      // Persist before any HTTP caller can retrieve the new rates.
      await writeMarketSnapshot(this.db, snapshot, catalog);
      this.snapshot = snapshot; this.catalog = catalog;
    }
    const now = Date.now();
    if (this.snapshot && now - this.lastCapture >= 900_000) {
      await checkpointHistory(this.db, this.snapshot, this.catalog); this.lastCapture = now;
    }
    if (this.catalog.length && !this.archiveWork && now - this.lastArchive >= 900_000) {
      this.lastArchive = now;
      this.archiveWork = refreshArchive(this.db, this.catalog)
        .catch(() => console.warn('Archive refresh unavailable; keeping stored history'))
        .finally(() => this.archiveWork = undefined);
    }
  }
  async stop() {
    this.stopped = true;
    clearInterval(this.timer); clearTimeout(this.wake);
    clearInterval(this.indicesTimer); clearTimeout(this.indicesStart);
    for (const socket of this.sockets) socket.close();
    await this.work;
    await this.matrixWork;
    await this.archiveWork;
    await this.indicesWork;
    this.db.close();
  }
}

const symbol = Symbol.for('noat.rate-runtime');
const globals = globalThis as typeof globalThis & { [symbol]?: RateRuntime };
export function getRuntime(settings: NodeJS.ProcessEnv = process.env) {
  const runtime = globals[symbol] ??= new RateRuntime(settings);
  runtime.start();
  return runtime;
}
