const windows = new Map<string, { start: number; requests: Map<string, number> }>();
const maxClients = 20_000;
/** Each client has its own allowance. Bound bookkeeping without a shared read quota. */
export function admit(scope: string, client: string, limit: number, now = Date.now()) {
  let window = windows.get(scope);
  if (!window || now - window.start >= 60_000) {
    window = { start: now, requests: new Map() }; windows.set(scope, window);
  }
  const count = window.requests.get(client) ?? 0;
  // Keep recently seen addresses, including a client already being limited.
  window.requests.delete(client);
  window.requests.set(client, Math.min(count + 1, limit));
  if (window.requests.size > maxClients) window.requests.delete(window.requests.keys().next().value!);
  if (count >= limit) return false;
  return true;
}
