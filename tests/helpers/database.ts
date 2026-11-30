import { SqliteDatabase } from '../../src/lib/server/node/database.ts';
export function testDatabase() { const db = new SqliteDatabase(':memory:'); return { env: { DB: db }, dispose: async () => db.close() }; }
