/** Shared with the UI without importing the worker's transport or parsing code. */
export class HistoryTransportError extends Error {
  readonly status: number;
  readonly path: string;
  constructor(message: string, status: number, path = '') {
    super(message);
    this.status = status;
    this.path = path;
  }
}
