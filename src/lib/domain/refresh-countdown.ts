import type { Snapshot } from './rates.ts';
export const refreshInterval = 60_000;
export const dotFinishMs = Math.ceil((190 / 30 + 1 + .32) * 1000);
export type CountdownConnection = 'connecting' | 'connected' | 'retrying' | 'offline';
type Publication = Pick<Snapshot, 'revision' | 'generatedAt' | 'dataKind'>;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Presentation clock only: never polls, publishes or changes quote freshness. */
export class RefreshClock {
  private revision: number | null = null;
  private publishedAt: number | null = null;
  private finishAt: number | null = null;
  private dotStart: number | null = null;
  private connection: CountdownConnection = 'connecting';
  private frozen = { progress: 0, dotProgress: 0 };

  sync(snapshot: Publication | null, connection: CountdownConnection, now: number, visible = true) {
    if (connection !== this.connection) {
      this.frozen = this.read(now);
      this.connection = connection;
      if (connection !== 'connected') this.finishAt = null;
    }
    if (!snapshot || snapshot.dataKind !== 'market' || snapshot.revision === this.revision) return;
    if (this.revision !== null && snapshot.revision < this.revision) return;
    const publishedAt = Date.parse(snapshot.generatedAt);
    if (!Number.isFinite(publishedAt)) return;
    const previous = this.revision;
    this.revision = snapshot.revision;
    this.publishedAt = publishedAt;
    this.finishAt = previous !== null && visible && connection === 'connected'
      && now - publishedAt < refreshInterval && publishedAt <= now + 5000 ? now : null;
    this.dotStart = this.finishAt === null ? null : now + dotFinishMs;
    if (connection !== 'connected') this.frozen = this.fractions(now);
  }

  hide() { this.finishAt = null; }

  private fractions(now: number) {
    if (this.publishedAt === null) return { progress: 0, dotProgress: 0 };
    const due = this.publishedAt + refreshInterval;
    const start = this.dotStart ?? this.publishedAt;
    return { progress: clamp((now - this.publishedAt) / refreshInterval),
      dotProgress: clamp((now - start) / Math.max(1, due - start)) };
  }

  read(now: number) {
    const known = this.publishedAt !== null;
    const active = this.connection === 'connected';
    const fractions = active ? this.fractions(now) : this.frozen;
    const seconds = known ? Math.max(0, Math.ceil((this.publishedAt! + refreshInterval - now) / 1000)) : 0;
    const finish = active && this.finishAt !== null && now - this.finishAt < dotFinishMs ? Math.max(0, now - this.finishAt) : null;
    const state = !active ? this.connection : !known ? 'connecting' : seconds === 0 ? 'waiting' : 'counting';
    return { ...fractions, seconds, finish, state };
  }
}
