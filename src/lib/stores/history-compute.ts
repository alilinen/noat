import { HistoryTransportError } from './history-error';
let worker: Worker | undefined, next = 0;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
export async function fetchPackedHistory(request: string): Promise<unknown> {
  worker ??= new Worker(new URL('./history-worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = event => { const job = pending.get(event.data.id); if (!job) return; pending.delete(event.data.id); event.data.error ? job.reject(event.data.status ? new HistoryTransportError(event.data.error,event.data.status,event.data.path) : new Error(event.data.error)) : job.resolve(event.data.result); };
  worker.onerror = () => { for (const job of pending.values()) job.reject(new Error('History worker unavailable')); pending.clear(); worker?.terminate(); worker = undefined; };
  return new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); worker!.postMessage({ id, request }); });
}
