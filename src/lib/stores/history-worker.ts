import { unpackHistory } from '../domain/archive-packs';
import { reusableHistory } from './reusable-history';
import { HistoryTransportError } from './history-error';
import { historyPackStorage } from '../storage/history-packs';
const reusable=reusableHistory(historyPackStorage);
let legacyBackend=false;
async function load(request:string){
  if(!legacyBackend)try{return await reusable(request);}catch(error){
    if(error instanceof HistoryTransportError&&error.status===404&&error.path.startsWith('/api/rates/packs?'))legacyBackend=true;else throw error;
  }
  const url=new URL(request,self.location.origin);url.pathname='/api/rates/archive';url.searchParams.delete('archive');
  if(!url.searchParams.has('range'))url.searchParams.set('range','7D');
  const response=await fetch(url.pathname+url.search,{signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new HistoryTransportError('Stored history unavailable',response.status,url.pathname);
  const body=await response.text();if(body.length>16*1024*1024)throw new Error('Oversized history');return JSON.parse(body);
}
self.onmessage = async (event: MessageEvent<{ id: number; input?: unknown; request?: string }>) => {
  try { self.postMessage({ id: event.data.id, result: await unpackHistory(event.data.request ? await load(event.data.request) : typeof event.data.input === 'string' ? JSON.parse(event.data.input) : event.data.input) }); }
  catch(error) { self.postMessage({ id: event.data.id, error: 'Stored history could not be read.', status:error instanceof HistoryTransportError?error.status:503, path:error instanceof HistoryTransportError?error.path:'' }); }
};
