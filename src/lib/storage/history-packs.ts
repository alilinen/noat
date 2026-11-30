import { publicRecords } from './public-records.ts';
import { isAssetCode } from '../domain/catalog.ts';
import { packPeriod } from '../domain/history-packs.ts';
export const historyPackStorage=publicRecords({name:'history-packs',legacyKey:'noat-history-packs-v2-unused',maxEntries:1024,maxBytes:32*1024*1024,maxEntryBytes:1_600_000,
  validKey(key){
    if(key==='archive:progress')return true;
    if(/^\/history\/v2\/packs\/[A-Z0-9]{3,8}\/\d{4}(?:-\d{4})?\.[a-f0-9]{64}\.json$/.test(key))return true;
    if(key.startsWith('index:'))return isAssetCode(key.slice(6));
    const match=/^pack:([A-Z0-9]+):(.+)$/.exec(key);return !!match&&isAssetCode(match[1])&&!!packPeriod(match[2]);
  },legacy:()=>[]});
