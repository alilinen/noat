import { createHash } from 'node:crypto';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { requestScope } from '../request-policy.ts';

const zip = promisify(gzip);
const maxBytes = 8 * 1024 * 1024;
const maxBody = 16 * 1024 * 1024;
const stored = new Map<string, Uint8Array<ArrayBuffer>>();
const pending = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
let bytes = 0;

function acceptsGzip(value: string) {
  const encodings = new Map(value.toLowerCase().split(',').map(part => {
    const [name, ...parameters] = part.trim().split(';');
    const quality = parameters.find(item => item.trim().startsWith('q='))?.trim().slice(2);
    return [name, quality === undefined ? 1 : Number(quality)] as const;
  }));
  return (encodings.get('gzip') ?? encodings.get('*') ?? 0) > 0;
}

/** Only bounded, public JSON. Private responses and streaming bodies never enter this cache. */
export async function compressPublicResponse(request: Request, response: Response): Promise<Response> {
  const scope = requestScope(new URL(request.url).pathname);
  if (request.method !== 'GET' || (scope !== 'rates' && scope !== 'history') || !response.ok
    || response.headers.has('Content-Encoding') || response.headers.has('Set-Cookie')
    || !response.headers.get('Content-Type')?.startsWith('application/json')
    || !/\bpublic\b/.test(response.headers.get('Cache-Control') ?? '')
    || /private|no-store|no-transform/.test(response.headers.get('Cache-Control') ?? '')) return response;

  const headers = new Headers(response.headers);
  const vary = headers.get('Vary');
  if (vary !== '*' && !vary?.toLowerCase().split(',').some(item => item.trim() === 'accept-encoding')) {
    headers.set('Vary', [vary, 'Accept-Encoding'].filter(Boolean).join(', '));
  }
  if (!acceptsGzip(request.headers.get('Accept-Encoding') ?? '')) return new Response(response.body, { status: response.status, headers });
  const body = new Uint8Array(await response.arrayBuffer());
  const original = () => new Response(body, { status: response.status, headers });
  if (body.byteLength < 512 || body.byteLength > maxBody) return original();
  const key = createHash('sha256').update(body).digest('hex');
  let compressed = stored.get(key);
  if (compressed) { stored.delete(key); stored.set(key, compressed); }
  else {
    let work = pending.get(key);
    // Bound simultaneous compression when callers request many distinct histories.
    if (!work && pending.size >= 8) return original();
    if (!work) {
      work = zip(body, { level: 6 }).then(result => {
        const data = new Uint8Array(result);
        if (data.byteLength <= maxBytes / 2) {
          stored.set(key, data); bytes += data.byteLength;
          while (bytes > maxBytes || stored.size > 64) {
            const oldest = stored.keys().next().value!;
            bytes -= stored.get(oldest)!.byteLength; stored.delete(oldest);
          }
        }
        return data;
      }).finally(() => pending.delete(key));
      pending.set(key, work);
    }
    try { compressed = await work; } catch { return original(); }
  }
  if (compressed.byteLength >= body.byteLength) return original();
  headers.set('Content-Encoding', 'gzip');
  headers.set('Content-Length', String(compressed.byteLength));
  const etag = headers.get('ETag');
  if (etag && !etag.startsWith('W/')) headers.set('ETag', 'W/' + etag);
  return new Response(compressed, { status: response.status, headers });
}
