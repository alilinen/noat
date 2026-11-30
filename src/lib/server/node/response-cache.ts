/** Bounded cache of public response bytes only. Never receives account responses. */
export function responseCache(maxBytes = 32 * 1024 * 1024, maxEntries = 128): Cache {
  const entries = new Map<string, { bytes: ArrayBuffer; headers: [string, string][]; expires: number }>();
  let total = 0;
  const keyOf = (input: RequestInfo | URL) => typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  function remove(key: string) { const entry = entries.get(key); if (entry) total -= entry.bytes.byteLength; entries.delete(key); }
  return {
    async match(input: RequestInfo | URL) {
      const key = keyOf(input), entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expires <= Date.now()) { remove(key); return undefined; }
      entries.delete(key); entries.set(key, entry);
      return new Response(entry.bytes.slice(0), { headers: entry.headers });
    },
    async put(input: RequestInfo | URL, response: Response) {
      const control = response.headers.get('Cache-Control') ?? '';
      const age = Number(/\bmax-age=(\d+)/.exec(control)?.[1] ?? 0);
      if (!response.ok || !/\bpublic\b/.test(control) || /private|no-store/.test(control) || !age || response.headers.has('set-cookie')) return;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > maxBytes / 2) return;
      const key = keyOf(input); remove(key);
      entries.set(key, { bytes, headers: [...response.headers], expires: Date.now() + Math.min(age, 86400) * 1000 });
      total += bytes.byteLength;
      while (total > maxBytes || entries.size > maxEntries) remove(entries.keys().next().value!);
    }
  } as Cache;
}
