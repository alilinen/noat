import { apiPath, apiFailure, publicApiMethods } from './api-request.ts';
export const requestPolicies = {
  rates: { perMinute: 300, bodyBytes: 0 },
  history: { perMinute: 60, bodyBytes: 0 },
  stream: { perMinute: 8, bodyBytes: 0 }
} as const;
export type RequestScope = keyof typeof requestPolicies;

export function requestScope(path: string): RequestScope | null {
  if (path === '/api/rates/stream') return 'stream';
  if (['/api/rates/history', '/api/rates/archive', '/api/rates/packs', '/api/rates/intraday', '/api/rates/previews', '/api/indices/summary', '/api/indices/history'].includes(path)) return 'history';
  if (['/api/health', '/api/catalog', '/api/rates/latest', '/api/rates/bootstrap'].includes(path)) return 'rates';
  return null;
}

/** Run before sessions, storage, or upstream work. The host supplies trusted client identity and enforcement. */
export async function guardRequest(request: Request, client: string,
  allow: (scope: RequestScope, client: string, limit: number) => boolean | Promise<boolean>) {
  const path = apiPath(request);
  if (path instanceof Response) return path;
  if (path !== '/api' && !path.startsWith('/api/')) return null;
  const scope = requestScope(path);
  if (!scope) return apiFailure('Not found', 404);
  const fail = apiFailure;
  if (request.url.length > 8192) return fail('Request too large', 414);
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > requestPolicies[scope].bodyBytes)) return fail('Request too large', 413);
  if (!publicApiMethods[path]?.includes(request.method)) return fail('Method not allowed', 405);
  if (request.body) return fail('Request body not supported', 413);
  try {
    return await allow(scope, client, requestPolicies[scope].perMinute) ? null : fail('Try again shortly', 429);
  } catch { return fail('Temporarily unavailable', 503); }
}
