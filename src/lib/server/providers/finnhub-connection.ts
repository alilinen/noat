import type { KeyValueStore } from '../database.ts';
import { finnhubFrame, type subscriptionInstruments } from './finnhub.ts';
import type { MarketQuote } from '../../domain/rates.ts';

export type FeedSocket = Pick<WebSocket, 'addEventListener' | 'send' | 'close'> & { accept?: () => void };

interface Options {
  instruments: ReturnType<typeof subscriptionInstruments>;
  storage: Pick<KeyValueStore, 'get' | 'put'>;
  wakeBy: (at: number) => Promise<void>;
  open: () => Promise<{ status: number; webSocket: FeedSocket | null; retryAt?: number }>;
  commit: (quotes: MarketQuote[]) => Promise<void>;
  waitUntil: (work: Promise<unknown>) => void;
}

interface Retry { failures: number; at: number; stoppedFor?: string }
const heartbeatTimeout = 90_000;

export function productionFeedEnabled(stage: unknown, key: unknown, singleton: boolean, localDedicatedKey = false) {
  return (stage === 'production' || stage === 'local' && localDedicatedKey) && typeof key === 'string' && key.length > 0 && singleton;
}

export class FinnhubConnection {
  private options: Options;
  private configId: string;
  private socket?: FeedSocket;
  private opening?: Promise<void>;
  private lastMessage = 0;
  private connectedAt = 0;

  constructor(options: Options) {
    this.options = options;
    this.configId = JSON.stringify([...options.instruments.values()]);
  }

  setInstruments(instruments: Options['instruments']) {
    const previous = this.options.instruments;
    this.options.instruments = instruments;
    this.configId = JSON.stringify([...instruments.values()]);
    if (!this.socket) return;
    try {
      for (const symbol of previous.keys()) {
        if (!instruments.has(symbol)) this.socket.send(JSON.stringify({ type: 'unsubscribe', symbol }));
      }
      for (const symbol of instruments.keys()) {
        if (!previous.has(symbol)) this.socket.send(JSON.stringify({ type: 'subscribe', symbol }));
      }
      if (!instruments.size) {
        const socket = this.socket;
        this.socket = undefined;
        socket.close(1000, 'No eligible instruments');
      }
    } catch { this.options.waitUntil(this.retry()); }
  }

  async maintain() {
    if (!this.options.instruments.size) return;
    const now = Date.now();
    if (this.socket) {
      if (now >= this.lastMessage + heartbeatTimeout) await this.retry();
      else await this.options.wakeBy(this.lastMessage + heartbeatTimeout);
      return;
    }
    if (this.opening) return this.opening;
    const retry = this.options.storage.get<Retry>('finnhubRetry');
    if (retry?.stoppedFor === this.configId) return;
    if (retry && now < retry.at) return this.options.wakeBy(retry.at);
    this.opening = this.connect().finally(() => { this.opening = undefined; });
    await this.opening;
  }

  private async connect() {
    await this.options.wakeBy(Date.now() + heartbeatTimeout);
    try {
      const { status, webSocket, retryAt } = await this.options.open();
      if (status !== 101 || !webSocket) {
        await this.retry([401, 403, 429].includes(status), retryAt);
        return;
      }
      this.socket = webSocket;
      this.connectedAt = this.lastMessage = Date.now();
      webSocket.addEventListener('message', event => {
        if (this.socket !== webSocket) return;
        const now = Date.now();
        const frame = finnhubFrame(event.data, this.options.instruments, now);
        if (frame.type === 'error' || frame.type === 'quota') this.options.waitUntil(this.retry(frame.type === 'quota'));
        if (frame.type === 'ping' || frame.type === 'trade') this.lastMessage = now;
        if (frame.type === 'trade' && frame.quotes.length) this.options.waitUntil(this.options.commit(frame.quotes));
      });
      const closed = () => { if (this.socket === webSocket) this.options.waitUntil(this.retry()); };
      webSocket.addEventListener('close', closed);
      webSocket.addEventListener('error', closed);
      webSocket.accept?.();
      for (const symbol of this.options.instruments.keys()) webSocket.send(JSON.stringify({ type: 'subscribe', symbol }));
    } catch { await this.retry(); }
  }

  private async retry(suspend = false, retryAt?: number) {
    const now = Date.now();
    const socket = this.socket;
    this.socket = undefined;
    try { socket?.close(1000, 'Reconnecting'); } catch {}
    const healthy = socket && this.lastMessage - this.connectedAt >= heartbeatTimeout;
    const previous = this.options.storage.get<Retry>('finnhubRetry');
    const failures = Math.min(7, (healthy ? 0 : previous?.failures ?? 0) + 1);
    const ceiling = Math.min(300_000, 5000 * 2 ** failures);
    const at = Math.max(retryAt ?? 0, now + Math.floor(ceiling * (0.5 + 0.5 * Math.random())));
    const stoppedFor = suspend && retryAt === undefined ? this.configId : undefined;
    this.options.storage.put('finnhubRetry', { failures, at, stoppedFor });
    console.warn({ event: 'finnhub_disconnected', failures, suspended: Boolean(stoppedFor) });
    if (!stoppedFor) await this.options.wakeBy(at);
  }
}
