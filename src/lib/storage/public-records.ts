import { createStore } from 'idb-keyval';
import { isRecord } from '../domain/catalog.ts';

export interface SavedRecord { data: unknown; fetchedAt: number; revision: number }
export interface RecordWrite extends SavedRecord { key: string }
interface EntrySize { bytes: number; fetchedAt: number; revision: number }
interface Index { schemaVersion: 2; entries: Record<string, EntrySize> }
interface Settings {
  name: string; legacyKey: string; maxEntries: number; maxBytes: number; maxEntryBytes: number;
  validKey(key: string): boolean;
  legacy(value: unknown): RecordWrite[];
}
const storage = createStore('keyval-store', 'keyval');
const size = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
const timestamp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** One body per key; a small manifest keeps eviction and concurrent writers atomic. */
export function publicRecords(settings: Settings) {
  const indexKey = `noat-cache-index-v2:${settings.name}`;
  const recordKey = (key: string) => `noat-cache-record-v2:${settings.name}:${key}`;
  let initialized: Promise<void> | undefined;
  function keyOK(key: string) { return key.length <= 8192 && settings.validKey(key); }
  function index(value: unknown): Index {
    if (!isRecord(value) || value.schemaVersion !== 2 || !isRecord(value.entries)
      || Object.keys(value.entries).length > settings.maxEntries) throw new Error('Unsupported saved cache');
    let total = 0;
    for (const [key, entry] of Object.entries(value.entries)) {
      if (!keyOK(key) || !isRecord(entry) || !Number.isInteger(entry.bytes) || (entry.bytes as number) < 0
        || (entry.bytes as number) > settings.maxEntryBytes || !timestamp(entry.fetchedAt) || !timestamp(entry.revision)) throw new Error('Invalid cache index');
      total += entry.bytes as number;
    }
    if (total > settings.maxBytes) throw new Error('Oversized saved cache');
    return value as unknown as Index;
  }
  function prepare(writes: RecordWrite[]) {
    return writes.map(({ key, ...value }) => {
      if (!keyOK(key) || !timestamp(value.fetchedAt) || !timestamp(value.revision)) throw new Error('Invalid cache record');
      const encoded = JSON.stringify({ schemaVersion: 2, ...value });
      const bytes = new TextEncoder().encode(encoded).byteLength;
      if (bytes > settings.maxEntryBytes) throw new Error('Oversized cache record');
      return { key, value: JSON.parse(encoded), bytes };
    });
  }
  function write(store: IDBObjectStore, previous: Index, incoming: ReturnType<typeof prepare>) {
    const entries = { ...previous.entries };
    const changed = new Map<string, unknown>();
    for (const { key, value, bytes } of incoming) {
      if (entries[key] && entries[key].revision > value.revision) continue;
      entries[key] = { bytes, fetchedAt: value.fetchedAt, revision: value.revision };
      changed.set(key, value);
    }
    const next: Index = { schemaVersion: 2, entries: {} };
    let total = 0;
    for (const [key, entry] of Object.entries(entries).sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)) {
      if (Object.keys(next.entries).length >= settings.maxEntries || total + entry.bytes > settings.maxBytes) continue;
      next.entries[key] = entry; total += entry.bytes;
    }
    for (const key of Object.keys(previous.entries)) if (!next.entries[key]) store.delete(recordKey(key));
    for (const [key, body] of changed) if (next.entries[key]) store.put(body, recordKey(key));
    store.put(next, indexKey);
  }
  function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (result: T) => void, fail: (error: unknown) => void) => void): Promise<T> {
    return storage(mode, store => new Promise<T>((resolve, reject) => {
      let result: T, error: unknown;
      store.transaction.oncomplete = () => resolve(result);
      store.transaction.onabort = () => reject(error ?? store.transaction.error ?? new Error('Cache transaction aborted'));
      const fail = (reason: unknown) => { error = reason; store.transaction.abort(); };
      try { run(store, value => result = value, fail); } catch (reason) { fail(reason); }
    }));
  }
  function initialize() {
    return initialized ??= transaction<void>('readwrite', (store, done, fail) => {
      const read = store.get(indexKey);
      read.onsuccess = () => {
        try {
          if (read.result !== undefined) { index(read.result); done(); return; }
          const old = store.get(settings.legacyKey);
          old.onsuccess = () => {
            try {
              // The old body is read once. A failed migration/quota write preserves it.
              write(store, { schemaVersion: 2, entries: {} }, prepare(settings.legacy(old.result)));
              store.delete(settings.legacyKey); done();
            } catch (error) { fail(error); }
          };
        } catch (error) { fail(error); }
      };
    }).catch(error => { initialized = undefined; throw error; });
  }
  return {
    async read(keys: string[]): Promise<(SavedRecord | null)[]> {
      if (keys.some(key => !keyOK(key))) throw new Error('Invalid cache key');
      await initialize();
      return transaction('readonly', (store, done, fail) => {
        const results: (SavedRecord | null)[] = keys.map(() => null);
        done(results);
        const metadata = store.get(indexKey);
        metadata.onsuccess = () => {
          try {
            const manifest = index(metadata.result);
            keys.forEach((key, i) => {
              if (!manifest.entries[key]) return;
              const read = store.get(recordKey(key));
              read.onsuccess = () => {
                try {
                  const entry: unknown = read.result;
                  if (!isRecord(entry) || entry.schemaVersion !== 2 || !timestamp(entry.fetchedAt) || !timestamp(entry.revision)
                    || size(entry) > settings.maxEntryBytes) throw new Error('Invalid saved record');
                  results[i] = entry as unknown as SavedRecord;
                } catch (error) { fail(error); }
              };
            });
          } catch (error) { fail(error); }
        };
      });
    },
    async save(records: RecordWrite[]) {
      const incoming = prepare(records);
      await initialize();
      return transaction<void>('readwrite', (store, done, fail) => {
        const read = store.get(indexKey);
        read.onsuccess = () => {
          try { write(store, index(read.result), incoming); done(); } catch (error) { fail(error); }
        };
      });
    }
  };
}
