import { SqliteDatabase } from '../src/lib/server/node/database.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { readCatalog, readSnapshot, writeCatalog, writeSnapshot } from '../src/lib/server/rates.ts';
import { fixtureSnapshot } from '../tests/fixtures/pocket.ts';

const db = new SqliteDatabase(process.env.NOAT_DATABASE_PATH ?? '.data/rates.sqlite');
db.migrate();
try {
  const catalog = await readCatalog(db);
  if (catalog.length && (await readSnapshot(db, catalog, true))?.dataKind !== 'fixture') {
    throw new Error('Local database already has application data');
  }
  await writeCatalog(db, pocketAssets);
  await writeSnapshot(db, fixtureSnapshot, pocketAssets, true);
  console.log('Local Pocket fixture ready. Start pnpm dev to use it.');
} finally {
  db.close();
}
