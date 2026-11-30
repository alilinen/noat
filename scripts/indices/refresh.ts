// Run once to initialize the verified seed and perform any due daily ECB update.
// The normal server schedules this independently of currency collection.
import { resolve } from 'node:path';
import { SqliteDatabase } from '../../src/lib/server/node/database.ts';
import { ensureIndices, refreshIndices } from '../../src/lib/server/indices/service.ts';
import { state } from '../../src/lib/server/indices/store.ts';

const db = new SqliteDatabase(process.env.NOAT_DATABASE_PATH ?? resolve('.data/rates.sqlite'));
db.migrate();
try {
  await ensureIndices(db);
  await refreshIndices(db);
  const saved = await state(db);
  console.log(JSON.stringify({ source: 'ECB', fetchedAt: saved?.fetched_at, revision: saved?.revision, nextAttempt: saved?.next_attempt ? new Date(saved.next_attempt).toISOString() : null }));
} finally { db.close(); }
