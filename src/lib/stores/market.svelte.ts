import { dev } from '$app/env';
import { isRecord, parseCatalog, pocketAssets, type Asset } from '../domain/catalog';
import { parseSnapshot, type Snapshot } from '../domain/rates';
import { parseMarketCache, readMarketCache, saveMarketCache, selectSnapshot } from '../storage/public-cache';
import { applyStreamFrame } from '../domain/stream';
import { showSavedFirst } from '../storage/saved-first';
import { convert } from '../domain/conversion';

export class Market {
  catalog = $state<Asset[]>(pocketAssets);
  snapshot = $state<Snapshot | null>(null);
  status = $state<'loading' | 'ready' | 'unavailable'>('loading');
  stream = $state<'connecting' | 'connected' | 'retrying' | 'offline'>('connecting');
  storageIssue = $state('');
  cacheReady = $state(false);
  backgroundReady = $state(false);
  checking = $state(true);
  confirmed = $state(false);
  receipt = $state(0);
  initialCurrency = $state<string | null | undefined>(undefined);
  private persistTimer: number | undefined;
  private refreshing: Promise<void> | undefined;
  private streaming = false;
  private online = true;
  private lastHttpSuccess: number | null = null;
  private capabilitiesReady?: () => void;

  // Presentation describes usable delivery, independently of the preferred transport.
  private updateConnection() {
    this.stream = !this.online ? 'offline' : this.streaming
      || this.lastHttpSuccess !== null && Date.now() - this.lastHttpSuccess < 90_000 ? 'connected'
      : !this.snapshot && this.status === 'loading' ? 'connecting' : 'retrying';
    if (this.stream === 'retrying' || this.stream === 'offline') this.confirmed = false;
  }

  private confirm(next: Snapshot) {
    // A late HTTP response must not confirm or replace a newer streamed revision.
    if (this.snapshot?.dataKind !== next.dataKind || next.revision < this.snapshot.revision) return;
    this.confirmed = true;
    this.receipt++;
  }

  private persist() {
    window.clearTimeout(this.persistTimer);
    this.persistTimer = window.setTimeout(() => { void this.save(); }, 500);
  }

  private async save() {
    if (!this.snapshot) return;
    try {
      await saveMarketCache({ schemaVersion: 1, catalog: this.catalog, snapshot: this.snapshot }, dev);
    } catch { this.storageIssue = 'Rates cannot be saved on this device. This visit can still convert.'; }
  }

  refresh() {
    return this.refreshing ??= this.fetchLatest().finally(() => { this.refreshing = undefined; });
  }

  private async fetchLatest() {
    const before = this.snapshot;
    this.checking = true;
    if (!this.snapshot) this.status = 'loading';
    const signal = AbortSignal.timeout(8000);
    try {
      const response = await fetch('/api/rates/bootstrap', { cache: 'no-store', signal });
      if (response.headers.get('X-Noat-Transport') === 'poll') this.transport = 'poll';
      // A restored catalog or an older server can use streaming while a slow
      // HTTP body/legacy request is still in flight. Poll-only servers skip it.
      if (this.snapshot || !response.ok) this.capabilitiesReady?.();
      const delayed = response.headers.get('X-Noat-Stale') === 'true';
      const bootstrap = response.ok ? parseMarketCache(await response.json(), dev) : null;
      let assets: Asset[], next: Snapshot;
      if (bootstrap) { assets = bootstrap.catalog; next = bootstrap.snapshot; }
      else {
      // Only older servers without this route need the compatibility pair. Outages
      // and invalid payloads must not multiply traffic to the same unavailable store.
      if (![404, 405].includes(response.status)) throw new Error('Bootstrap unavailable');
      const [catalogResponse, rateResponse] = await Promise.all([fetch('/api/catalog', { cache: 'no-store', signal }), fetch('/api/rates/latest', { cache: 'no-store', signal })]);
      if (!catalogResponse.ok) throw new Error('Catalog unavailable');
      const envelope: unknown = await catalogResponse.json();
      const catalog = isRecord(envelope) && envelope.schemaVersion === 1 ? parseCatalog(envelope.assets) : null;
      if (!catalog) throw new Error('Invalid catalog');
      assets = catalog;
      if (assets.length && (!this.snapshot || parseSnapshot(this.snapshot, assets, dev))) this.catalog = assets;
      if (!rateResponse.ok) throw new Error('Rates unavailable');
      const snapshot = parseSnapshot(await rateResponse.json(), assets, dev);
      if (!snapshot) throw new Error('Invalid snapshot');
      next = snapshot;
      }
      if (selectSnapshot(this.snapshot, next) === next) {
        this.catalog = assets;
        this.snapshot = next;
        this.persist();
      }
      this.status = 'ready';
      if (this.initialCurrency === undefined) {
        const code = response.headers.get('X-Noat-Currency');
        this.initialCurrency = code && assets.some(asset => asset.code === code && asset.type === 'fiat')
          && convert('1', 'USD', code, assets, next).value !== null ? code : null;
      }
      this.lastHttpSuccess = delayed ? null : Date.now();
      if (!delayed) this.confirm(next);
      else if (!this.streaming && next.revision >= this.snapshot!.revision) this.confirmed = false;
    } catch {
      this.lastHttpSuccess = null;
      if (before === this.snapshot) this.status = 'unavailable';
    } finally { this.checking = false; this.updateConnection(); }
  }

  private transport: 'stream' | 'poll' = 'stream';

  start() {
    let stopped = false, opening = true, failures = 0;
    let secondary: number | undefined;
    let socket: WebSocket | undefined;
    let timer: number | undefined;
    let deadline: number | undefined;
    this.online = navigator.onLine;
    const reconnect = () => {
      if (stopped || !this.online || document.hidden) return;
      const ceiling = Math.min(300_000, 60_000 * 2 ** Math.min(failures++, 3));
      timer = window.setTimeout(() => { timer = undefined; connect(); }, Math.min(300_000, ceiling * (1 + 0.2 * Math.random())));
    };
    const connect = () => {
      if (stopped || socket || timer !== undefined || !this.online || document.hidden || this.transport === 'poll') return;
      const url = new URL('/api/rates/stream', location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { this.updateConnection(); reconnect(); return; }
      socket = ws;
      let first = true;
      let frames = 0, chars = 0;
      const started = Date.now();
      deadline = window.setTimeout(() => ws.close(4000, 'Snapshot timeout'), 15_000);
      ws.onmessage = event => {
        if (stopped || ws !== socket) return;
        const next = applyStreamFrame(event.data, this.snapshot, this.catalog, first);
        if (!next) {
          ws.onmessage = null;
          ws.close(4000, 'Snapshot required');
          void this.refresh();
          return;
        }
        window.clearTimeout(deadline);
        frames++;
        chars += event.data.length;
        if (first || frames >= 4 || chars >= 32 * 1024) {
          ws.send('ack ' + frames);
          frames = chars = 0;
        }
        first = false;
        if (next !== this.snapshot) { this.snapshot = next; this.persist(); }
        this.status = 'ready';
        this.streaming = true;
        this.confirm(next);
        this.updateConnection();
        if (Date.now() - started > 60_000) failures = 0;
      };
      ws.onclose = () => {
        window.clearTimeout(deadline);
        if (ws !== socket) return;
        socket = undefined;
        const wasStreaming = this.streaming;
        this.streaming = false;
        if (!stopped) {
          this.updateConnection();
          if (wasStreaming && this.online && !document.hidden && this.stream !== 'connected') void this.refresh();
          if (this.transport !== 'poll') reconnect();
        }
      };
    };
    const polling = window.setInterval(() => {
      if (!stopped && !opening && this.online && !document.hidden && (this.transport === 'poll' || !this.streaming)) {
        void this.refresh();
      }
    }, 60_000);
    this.capabilitiesReady = connect;
    const resume = () => {
      if (opening || stopped || !this.online || document.hidden) return;
      window.clearTimeout(timer); timer = undefined;
      this.stream = 'connecting';
      void this.refresh().then(() => { if (!stopped) connect(); });
    };
    const online = () => { this.online = true; resume(); };
    const offline = () => { this.online = false; this.streaming = false; this.lastHttpSuccess = null; window.clearTimeout(timer); timer = undefined; this.updateConnection(); socket?.close(); };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    const visibility = () => {
      if (document.hidden) {
        window.clearTimeout(timer); timer = undefined; window.clearTimeout(deadline);
        const active = socket; socket = undefined; this.streaming = false;
        active?.close();
      } else resume();
    };
    document.addEventListener('visibilitychange', visibility);
    const flush = () => { window.clearTimeout(this.persistTimer); void this.save(); };
    window.addEventListener('pagehide', flush);
    // Restore and display saved rates first. A bounded wait still lets an empty
    // or blocked device store fall through to the server's shared snapshot.
    const cached = (async () => {
      try {
        const saved = await readMarketCache(dev);
        if (saved && !stopped && selectSnapshot(this.snapshot, saved.snapshot) === saved.snapshot) {
          this.catalog = saved.catalog; this.snapshot = saved.snapshot;
          this.confirmed = false;
          if (this.status === 'loading') this.status = 'ready';
        }
      } catch { this.storageIssue = 'Saved rates could not be read. This visit can still use online rates.'; }
      finally { this.cacheReady = true; }
    })();
    this.stream = this.online ? 'connecting' : 'offline';
    void showSavedFirst(cached).then(() => {
      if (stopped) return;
      opening = false;
      if (this.online && !document.hidden) {
        // Give bootstrap first use of the connection. Slow/offline data must not
        // indefinitely hold cached chart restoration or optional account discovery.
        secondary = window.setTimeout(() => this.backgroundReady = true, 500);
        void this.refresh().then(() => {
          if (stopped) return;
          window.clearTimeout(secondary); this.backgroundReady = true;
          connect();
        });
      } else {
        this.backgroundReady = true; this.checking = false;
        if (!this.online) this.status = 'unavailable';
      }
    });
    return () => {
      stopped = true;
      this.capabilitiesReady = undefined;
      window.clearInterval(polling);
      window.clearTimeout(timer);
      window.clearTimeout(this.persistTimer);
      window.clearTimeout(deadline);
      window.clearTimeout(secondary);
      window.removeEventListener('pagehide', flush);
      void this.save();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visibility);
      socket?.close();
    };
  }
}
