import { SqliteDatabase } from '../src/lib/server/node/database.ts';
const db = new SqliteDatabase(process.env.NOAT_DATABASE_PATH ?? '.data/rates.sqlite');
try { db.migrate(); console.log('Rate database is ready.'); } finally { db.close(); }
