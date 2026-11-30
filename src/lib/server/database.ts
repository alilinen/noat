/** Storage contract shared by ingestion, history and public-rate handlers. */
export interface QueryResult<T = Record<string, unknown>> {
  results: T[];
  meta: { changes: number; rows_read: number; rows_written: number; size_after: number };
}
export interface RateStatement {
  bind(...values: unknown[]): RateStatement;
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<QueryResult<T>>;
  run(): Promise<QueryResult>;
}
export interface RateDatabase {
  prepare(sql: string): RateStatement;
  batch(statements: RateStatement[]): Promise<QueryResult[]>;
  exec(sql: string): Promise<unknown>;
}
export interface KeyValueStore {
  get<T>(key: string): T | undefined;
  put(key: string, value: unknown): unknown;
}
