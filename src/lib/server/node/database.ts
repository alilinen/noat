import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { KeyValueStore, QueryResult, RateDatabase, RateStatement } from '../database.ts';

class Statement implements RateStatement {
  readonly owner: SqliteDatabase;
  readonly sql: string;
  readonly values: unknown[];
  constructor(owner: SqliteDatabase, sql: string, values: unknown[] = []) { this.owner = owner; this.sql = sql; this.values = values; }
  bind(...values: unknown[]) { return new Statement(this.owner, this.sql, values); }
  execute(read = false) {
    const stmt = this.owner.connection.prepare(this.sql);
    const values = this.values.map(value => typeof value === 'boolean' ? Number(value) : value) as SQLInputValue[];
    const before = this.owner.connection.prepare('SELECT total_changes() AS n').get()!.n as number;
    const results = read || stmt.columns().length ? stmt.all(...values) : (stmt.run(...values), []);
    const changes = (this.owner.connection.prepare('SELECT total_changes() AS n').get()!.n as number) - before;
    return { results: results.map(row => ({ ...row })), meta: { changes, rows_read: results.length, rows_written: changes, size_after: Number(this.owner.connection.prepare('SELECT (SELECT page_count FROM pragma_page_count) * (SELECT page_size FROM pragma_page_size) AS bytes').get()!.bytes) } };
  }
  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const row = this.execute(true).results[0];
    return (row ? column ? row[column] : row : null) as T | null;
  }
  async all<T = Record<string, unknown>>() { return this.execute(true) as QueryResult<T>; }
  async run() { return this.execute(); }
}

export class SqliteDatabase implements RateDatabase {
  readonly connection: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.connection = new DatabaseSync(path, { timeout: 5000 });
    this.connection.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL;');
  }
  prepare(sql: string) { return new Statement(this, sql); }
  async exec(sql: string) { this.connection.exec(sql); }
  async batch(statements: RateStatement[]) {
    // Do not await inside a transaction: another request must never enter it.
    this.connection.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map(statement => {
        if (!(statement instanceof Statement) || statement.owner !== this) throw new Error('Statement belongs to another database');
        return statement.execute();
      });
      this.connection.exec('COMMIT');
      return results;
    } catch (error) { this.connection.exec('ROLLBACK'); throw error; }
  }
  migrate(directory = resolve('migrations/sqlite')) {
    this.connection.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
    for (const name of readdirSync(directory).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
      if (this.connection.prepare('SELECT name FROM schema_migrations WHERE name=?').get(name)) continue;
      this.connection.exec('BEGIN IMMEDIATE');
      try {
        this.connection.exec(readFileSync(resolve(directory, name), 'utf8'));
        this.connection.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(name);
        this.connection.exec('COMMIT');
      } catch (error) { this.connection.exec('ROLLBACK'); throw error; }
    }
  }
  keyValues(): KeyValueStore {
    this.connection.exec('CREATE TABLE IF NOT EXISTS runtime_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    return {
      get: <T>(key: string) => {
        const row = this.connection.prepare('SELECT value FROM runtime_state WHERE key=?').get(key);
        return row ? JSON.parse(String(row.value)) as T : undefined;
      },
      put: (key: string, value: unknown) => this.connection.prepare('INSERT INTO runtime_state VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value))
    };
  }
  close() { this.connection.close(); }
}
