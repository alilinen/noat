/** API paths have no encoded segments. Reject aliases before router decoding can
 * turn an unguarded URL into a protected endpoint. Assets keep their own paths. */
export function apiPath(request: Request): string | Response {
  const path = new URL(request.url).pathname;
  let decoded: string;
  try { decoded = decodeURIComponent(path); }
  catch { return apiFailure('Invalid path', 400); }
  if ((path.startsWith('/api') || decoded.startsWith('/api')) && (path !== decoded || path.includes('//') || path.includes('\\'))) {
    return apiFailure('Invalid path', 400);
  }
  return path;
}

export function apiFailure(error: string, status: number, privateData = false) {
  return Response.json({ error }, { status, headers: {
    'Cache-Control': privateData ? 'private, no-store' : 'no-store',
    ...(status === 429 || status === 503 ? { 'Retry-After': '60' } : {})
  } });
}

export const publicApiMethods: Record<string, readonly string[]> = {
  '/api/health': ['GET', 'HEAD'],
  '/api/catalog': ['GET', 'HEAD'],
  '/api/rates/latest': ['GET', 'HEAD'],
  '/api/rates/bootstrap': ['GET', 'HEAD'],
  '/api/rates/history': ['GET', 'HEAD'],
  '/api/rates/archive': ['GET', 'HEAD'],
  '/api/rates/packs': ['GET', 'HEAD'],
  '/api/rates/intraday': ['GET', 'HEAD'],
  '/api/rates/previews': ['GET', 'HEAD'],
  '/api/rates/stream': ['GET'],
  '/api/indices/summary': ['GET', 'HEAD'],
  '/api/indices/history': ['GET', 'HEAD']
};
