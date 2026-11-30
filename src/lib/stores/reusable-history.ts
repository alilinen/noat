import { isRecord } from '../domain/catalog.ts';
import { HistoryTransportError } from './history-error.ts';
import { historyRequest, historyPeriods, packPeriod, packRoot, packTtl, maxPackBytes, parseHistoryPack, parsePackIndex, parseArchiveProgress, staticPackPath, type HistoryPack, type PackIndex } from '../domain/history-packs.ts';

interface Saved { data: unknown; fetchedAt: number; revision: number }
export interface PackStorage { read(keys: string[]): Promise<(Saved | null)[]>; save(records: (Saved & { key: string })[]): Promise<unknown> }
const keyFor = (code: string, period: string) => `pack:${code}:${period}`;

/** Transport and storage only. The existing worker remains responsible for chart maths. */
export function reusableHistory(storage: PackStorage, http: typeof fetch = fetch, now = () => Date.now()) {
  const memory = new Map<string, Saved>();
  const pending = new Map<string, Promise<unknown>>();
  let active = 0;
  const waiting: (() => void)[] = [];
  const remember = (key: string, entry: Saved) => { memory.delete(key); memory.set(key,entry); if (memory.size > 512) memory.delete(memory.keys().next().value!); };
  async function read(keys: string[]) {
    let saved: (Saved | null)[] = keys.map(key => memory.get(key) ?? null);
    const missing = keys.filter((_,i) => !saved[i]);
    if (missing.length) try { const disk = await storage.read(missing); let at=0; saved = saved.map((entry,i) => entry ?? disk[at++] ?? null); saved.forEach((entry,i) => { if (entry) remember(keys[i],entry); }); } catch {}
    return saved;
  }
  async function save(records: (Saved & { key: string })[]) {
    records.forEach(({ key, ...entry }) => remember(key,entry));
    try { await storage.save(records); } catch { /* Network data remains usable when device storage is full. */ }
  }
  async function json(path: string, limit: number) {
    const running = pending.get(path); if (running) return running;
    const work = (async () => {
      if (active >= 6) await new Promise<void>(resolve => waiting.push(resolve));
      else active++;
      try {
        const response = await http(path,{ signal:AbortSignal.timeout(15000) });
        if (!response.ok) throw new HistoryTransportError('Stored history unavailable',response.status,path);
        if (Number(response.headers.get('content-length')) > limit) { await response.body?.cancel(); throw new Error('Oversized history'); }
        const reader = response.body?.getReader(); if (!reader) throw new Error('Empty history');
        const chunks: Uint8Array[] = []; let bytes=0;
        try { for (;;) { const { done,value }=await reader.read(); if (done) break; bytes+=value.byteLength; if (bytes>limit) { await reader.cancel(); throw new Error('Oversized history'); } chunks.push(value); } }
        finally { reader.releaseLock(); }
        const data=new Uint8Array(bytes); let offset=0; for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
        return JSON.parse(new TextDecoder().decode(data));
      } finally { const next=waiting.shift(); if(next)next();else active--; }
    })();
    pending.set(path,work);
    try { return await work; } finally { pending.delete(path); }
  }
  async function index(code: string): Promise<PackIndex | null> {
    const key=`index:${code}`, [saved]=await read([key]), parsed=parsePackIndex(saved?.data);
    if (parsed?.code===code && now()-saved!.fetchedAt<packTtl) return parsed;
    try {
      const response=await json(`${packRoot}/${code}/index.json`,24_000), result=parsePackIndex(response);
      if (!result || result.code!==code) throw new Error('Invalid history index');
      await save([{key,data:result,fetchedAt:now(),revision:Date.parse(result.generatedAt)}]);
      return result;
    } catch(error) {
      if (parsed?.code===code) return parsed;
      if(error instanceof HistoryTransportError && error.status===404) return null;
      throw error;
    }
  }
  async function staticPack(code: string, period: string, manifest: PackIndex) {
    const hash=manifest.packs[period];
    if(!hash) return null;
    const path=staticPackPath(code,period,hash), [saved]=await read([path]), parsed=parseHistoryPack(saved?.data);
    if(parsed?.code===code && parsed.period===period) return parsed;
    const input=await json(path,maxPackBytes), pack=parseHistoryPack(input);
    if(!pack || pack.code!==code || pack.period!==period || pack.fetchedAt>manifest.generatedAt) throw new Error('Invalid static history pack');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(pack)));
    if([...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('')!==hash) throw new Error('History pack checksum mismatch');
    await save([{key:path,data:pack,fetchedAt:now(),revision:Date.parse(manifest.generatedAt)}]);
    return pack;
  }
  return async (request: string) => {
    const at=now(), query=historyRequest(request,at), periods=historyPeriods(query.range,at), packs:HistoryPack[]=[];
    const [savedProgress]=await read(['archive:progress']);
    let archive=parseArchiveProgress(savedProgress?.data)??undefined;
    await Promise.all(periods.map(async period=>{
      const span=packPeriod(period)!, closed=span.last<new Date(at).getUTCFullYear(), missing:string[]=[];
      const saved=await read(query.codes.map(code=>keyFor(code,period)));
      await Promise.all(query.codes.map(async(code,i)=>{
        if(closed){
          const manifest=await index(code);
          if(manifest && span.last<=manifest.through){
            const pack=await staticPack(code,period,manifest);
            if(pack) packs.push(pack);
            // A published index is authoritative for missing observations. Never query the DB for those.
            else {
              const all=await staticPack(code,`1948:${manifest.through}`,manifest);
              if(!all)throw new Error('Published history range unavailable');
              packs.push({...all,period,values:all.values.filter(([date])=>date>=span.from&&date<=span.to)});
            }
            return;
          }
        }
        const pack=parseHistoryPack(saved[i]?.data);
        if(pack?.code===code && pack.period===period && at-saved[i]!.fetchedAt<(archive?.complete===false?60_000:packTtl)){packs.push(pack);return;}
        missing.push(code);
      }));
      const size=span.last-span.first>5?2:50;
      for(let offset=0;offset<missing.length;offset+=size){
        const codes=missing.slice(offset,offset+size).sort();
        const path='/api/rates/packs?'+new URLSearchParams({period,symbols:codes.join(',')});
        const response=await json(path,4_000_000);
        if(!isRecord(response)||response.v!==2||response.period!==period||!Array.isArray(response.packs)||response.packs.length!==codes.length)throw new Error('Invalid reusable history');
        const received=response.packs.map(parseHistoryPack);
        if(received.some(pack=>!pack||!codes.includes(pack.code)||pack.period!==period||pack.fetchedAt>new Date(now()).toISOString())||new Set(received.map(pack=>pack!.code)).size!==codes.length)throw new Error('Invalid reusable history');
        const good=received as HistoryPack[]; packs.push(...good);
        archive=parseArchiveProgress(response.archive)??archive;
        await save([...good.map(pack=>({key:keyFor(pack.code,period),data:pack,fetchedAt:at,revision:at})),
          ...(archive?[{key:'archive:progress',data:archive,fetchedAt:at,revision:at}]:[])]);
      }
    }));
    return {v:1,base:query.base,targets:query.targets,range:query.range,preview:query.preview,generatedAt:new Date(now()).toISOString(),
      rows:packs.sort((a,b)=>a.code.localeCompare(b.code)||a.period.localeCompare(b.period)).map(pack=>[pack.code,JSON.stringify(pack.values),pack.fetchedAt]),...(archive?{archive}:{})};
  };
}
