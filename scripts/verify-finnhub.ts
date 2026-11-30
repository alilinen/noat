import { parseEnv } from 'node:util';
import { readFile, writeFile, chmod } from 'node:fs/promises';
import { normalizeUsdRate } from '../src/lib/domain/rates.ts';
import { isRecord } from '../src/lib/domain/catalog.ts';
import { verifiedInstruments } from '../src/lib/server/providers/finnhub.ts';
import { assetIdentities } from '../src/lib/domain/asset-identities.ts';
import { activePeg } from '../src/lib/domain/pegs.ts';

// This key must be dedicated to this preview. Stop the preview's existing feed
// before re-verifying: Finnhub permits only one upstream socket per key.
async function main() {
  const local = parseEnv(await readFile('.env', 'utf8'));
  const key = local.FINNHUB_API_KEY?.trim();
  if (!key) throw new Error('Add FINNHUB_API_KEY to the ignored .env file first. Do not paste it into chat.');
  if (process.env.NOAT_VERIFY_FEED_STOPPED !== 'true') throw new Error('Stop the running Noat collector, then set NOAT_VERIFY_FEED_STOPPED=true for verification.');
  if (local.FINNHUB_INSTRUMENTS?.trim() && !process.argv.includes('--replace')) throw new Error('A feed is already configured. Stop the preview, then pass --replace to re-verify it.');
  const response = await fetch('https://finnhub.io/api/v1/forex/symbol?exchange=oanda', {
    headers: { 'X-Finnhub-Token': key }, signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Finnhub symbol discovery HTTP ${response.status}; live feed remains disabled.`);
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid Finnhub symbol catalogue.');
  // BIS April 2025 turnover priority; fill remaining slots from reviewed fiat.
  // https://www.bis.org/publications/202509-commentary-otc-derivatives.pdf (Table 4)
  const priority = 'USD EUR JPY GBP CNY CHF AUD CAD HKD SGD INR KRW SEK MXN NZD NOK TWD BRL ZAR PLN DKK IDR TRY THB ILS'.split(' ');
  const rank = (code: string) => priority.includes(code) ? priority.indexOf(code) : priority.length;
  const at = new Date().toISOString();
  const candidates = rows.flatMap(row => {
    if (!isRecord(row) || typeof row.symbol !== 'string' || typeof row.displaySymbol !== 'string') return [];
    const parts = row.displaySymbol.split('/'), [base, counter] = parts;
    const code = base === 'USD' ? counter : counter === 'USD' ? base : '';
    return parts.length === 2 && code !== 'USD' && assetIdentities.get(code)?.type === 'fiat'
      && !activePeg(code, at) && row.symbol === `OANDA:${base}_${counter}`
      ? [{ assetCode: code, symbol: row.symbol, base, counter, displaySymbol: row.displaySymbol }] : [];
  }).filter((item, i, all) => all.findIndex(other => other.assetCode === item.assetCode) === i)
    .sort((a, b) => rank(a.assetCode) - rank(b.assetCode) || a.assetCode.localeCompare(b.assetCode)).slice(0, 25);
  if (!candidates.length) throw new Error('No eligible currency instruments were discovered.');
  console.log(`Discovered ${candidates.length} eligible FX instruments (up to 25, most-traded first). Waiting up to 90 seconds for fresh prices.`);
  const url = new URL('wss://ws.finnhub.io/'); url.searchParams.set('token', key);
  const verified = new Map<string, typeof candidates[number] & { samplePrice: number; observedAt: string; verifiedAt: string }>();
  await new Promise<void>((resolve, reject) => {
    const socket = new WebSocket(url);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (error) { try { socket.close(); } catch {} reject(error); return; }
      if (socket.readyState === WebSocket.CLOSED) { resolve(); return; }
      const closing = setTimeout(() => reject(new Error('Finnhub connection failed to close; no live feed enabled.')), 5000);
      socket.addEventListener('close', () => { clearTimeout(closing); resolve(); }, { once: true });
      try { socket.close(); } catch { clearTimeout(closing); reject(new Error('Finnhub connection failed to close; no live feed enabled.')); }
    };
    const timer = setTimeout(() => finish(), 90000);
    socket.addEventListener('open', () => { for (const item of candidates) socket.send(JSON.stringify({ type: 'subscribe', symbol: item.symbol })); });
    socket.addEventListener('error', () => finish(new Error('Finnhub connection failed; no live feed enabled.')));
    socket.addEventListener('close', () => finish());
    socket.addEventListener('message', event => {
      if (typeof event.data !== 'string' || event.data.length > 128 * 1024) return;
      let frame: unknown; try { frame = JSON.parse(event.data); } catch { return; }
      if (!isRecord(frame)) return;
      if (frame.type === 'error') { finish(new Error('Finnhub rejected a subscription or account entitlement; no live feed enabled.')); return; }
      if (frame.type !== 'trade' || !Array.isArray(frame.data)) return;
      for (const tick of frame.data) {
        if (!isRecord(tick) || typeof tick.p !== 'number' || typeof tick.t !== 'number') continue;
        const item = candidates.find(item => item.symbol === tick.s), now = Date.now();
        if (!item || !Number.isSafeInteger(tick.t) || tick.t > now || now - tick.t > 300000
          || normalizeUsdRate(item.assetCode, item.base, item.counter, tick.p) === null) continue;
        if (!verified.has(item.symbol)) console.log(`Verified ${item.assetCode}.`);
        verified.set(item.symbol, { ...item, samplePrice: tick.p, observedAt: new Date(tick.t).toISOString(), verifiedAt: new Date(now).toISOString() });
      }
      if (verified.size === candidates.length) finish();
    });
  });
  const waiting = candidates.filter(item => !verified.has(item.symbol)).map(item => ({ ...item, discoveredAt: at }));
  const config = { symbolLimit: candidates.length, instruments: [...verified.values()], candidates: waiting };
  if (!verified.size || verifiedInstruments(config, Date.now()).size !== verified.size) throw new Error('No fresh valid FX prices received. Nothing enabled; retry during the venue trading session.');
  if (waiting.length) console.log(`Awaiting live prices: ${waiting.map(item => item.assetCode).join(', ')}. These stay on the shared subscription and use fallback rates until a valid price arrives.`);
  const file = await readFile('.env', 'utf8');
  const line = `FINNHUB_INSTRUMENTS='${JSON.stringify(config)}'`;
  const next = /^FINNHUB_INSTRUMENTS=/m.test(file) ? file.replace(/^FINNHUB_INSTRUMENTS=.*$/m, line) : file.trimEnd() + '\n' + line + '\n';
  await writeFile('.env', next); await chmod('.env', 0o600);
  console.log(`Saved ${verified.size} verified instruments to .env. Restart Noat to collect live history.`);
}
main().catch(error => {
  // Never print network exceptions: their URL may contain the API key.
  const known = error instanceof Error && /^(Add FINNHUB|Verification requires|A feed is already|Finnhub symbol discovery HTTP|Invalid Finnhub|No eligible|Finnhub connection failed|Finnhub rejected|No fresh valid)/.test(error.message);
  console.error(known ? error.message : 'Finnhub verification failed; no configuration enabled. Check network connectivity and local key setup.');
  process.exitCode = 1;
});
