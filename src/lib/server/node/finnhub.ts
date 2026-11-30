import WebSocket from 'ws';
import type { FeedSocket } from '../providers/finnhub-connection.ts';

export function openFinnhub(key: string): Promise<{ status: number; webSocket: FeedSocket | null; retryAt?: number }> {
  const url = new URL('wss://ws.finnhub.io/');
  url.searchParams.set('token', key);
  return new Promise(resolve => {
    const socket = new WebSocket(url, { handshakeTimeout: 10_000, maxPayload: 128 * 1024, followRedirects: false, perMessageDeflate: false });
    socket.once('open', () => resolve({ status: 101, webSocket: socket as unknown as FeedSocket }));
    socket.once('unexpected-response', (_request, response) => {
      const after = response.headers['retry-after'];
      const retryAt = after && /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after ?? '');
      response.destroy();
      resolve({ status: response.statusCode ?? 503, webSocket: null, ...(Number.isFinite(retryAt) ? { retryAt } : {}) });
      socket.terminate();
    });
    socket.on('error', () => resolve({ status: 503, webSocket: null }));
  });
}
