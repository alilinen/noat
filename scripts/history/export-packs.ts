import { DatabaseSync } from 'node:sqlite';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isAssetCode } from '../../src/lib/domain/catalog.ts';
import { parseHistoryPack, staticPackPath, type HistoryPack, type PackIndex } from '../../src/lib/domain/history-packs.ts';

/** Read-only source; immutable data files are written before the small live indexes. */
export async function exportHistoryPacks(database: string, output: string, now=Date.now()) {
  const db=new DatabaseSync(database,{readOnly:true}), root=resolve(output), through=new Date(now).getUTCFullYear()-1, generatedAt=new Date(now).toISOString();
  let bytes=0, files=0;
  const indexes:PackIndex[]=[];
  async function put(path:string,body:string){
    const file=join(root,path);await mkdir(resolve(file,'..'),{recursive:true});
    await writeFile(file+'.tmp',body);await rename(file+'.tmp',file);bytes+=Buffer.byteLength(body);files++;
  }
  try {
    db.exec('BEGIN');
    const rows=db.prepare('SELECT asset_code,year,observations_json,fetched_at FROM reference_years WHERE year<=? ORDER BY asset_code,year').all(String(through)) as {asset_code:string;year:string;observations_json:string;fetched_at:string}[];
    const catalog=db.prepare('SELECT assets_json FROM asset_catalog WHERE id=1').get();
    const codes=new Set<string>(JSON.parse(String(catalog?.assets_json ?? '[]')).map((asset:{code:string})=>asset.code));
    rows.forEach(row=>codes.add(row.asset_code));
    if(!codes.size||codes.size>500||rows.length>16000)throw new Error('Archive is empty or exceeds publication budget');
    for(const code of [...codes].sort()){
      if(!isAssetCode(code))throw new Error('Invalid stored currency');
      const own=rows.filter(row=>row.asset_code===code), index:PackIndex={v:2,code,through,generatedAt,packs:{}};
      async function pack(period:string,selected:typeof rows){
        // Empty packs have no capture to date. Use a stable closed-period boundary
        // so a repeated publication does not create new immutable files for them.
        const value:HistoryPack={v:2,code,period,values:selected.flatMap(row=>JSON.parse(row.observations_json)),fetchedAt:selected.map(row=>row.fetched_at).sort().at(-1)??`${through}-12-31T23:59:59.999Z`};
        if(!parseHistoryPack(value)||value.fetchedAt>generatedAt)throw new Error('Invalid archive source');
        const body=JSON.stringify(value);if(Buffer.byteLength(body)>1_500_000)throw new Error('History pack exceeds publication limit');
        const hash=createHash('sha256').update(body).digest('hex');index.packs[period]=hash;
        await put(staticPackPath(code,period,hash).slice('/history/v2/'.length),body);
      }
      // The UI's fixed ranges need the last completed year, recent five years, or all history.
      // Avoid thousands of tiny downloads and a large index on a first chart visit.
      for(const row of own.filter(row=>Number(row.year)===through))await pack(row.year,[row]);
      await pack(`1948:${through}`,own);
      await pack(`${through-4}:${through}`,own.filter(row=>Number(row.year)>=through-4));
      indexes.push(index);
    }
    // Publish pointers only once every referenced file has been validated and written.
    for(const index of indexes)await put(`${index.code}/index.json`,JSON.stringify(index));
    await put('publication.json',JSON.stringify({v:2,generatedAt,through,currencies:indexes.length,annualPacks:rows.length}));
    db.exec('COMMIT');
    return {currencies:indexes.length,annualPacks:rows.length,files,bytes,through,output:root};
  } finally {db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [database,output='static/history/v2']=process.argv.slice(2);
  if(!database)throw new Error('Usage: node scripts/history/export-packs.ts PATH_TO_SQLITE [OUTPUT_DIRECTORY]');
  console.log(JSON.stringify(await exportHistoryPacks(resolve(database),output),null,2));
}
