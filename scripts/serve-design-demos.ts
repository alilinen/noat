import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Isolated local design previews: only demos and public assets can be served.
const root = fileURLToPath(new URL('../', import.meta.url));
const types: Record<string, string> = { '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const assets = pathname.startsWith('/assets/');
    const base = resolve(root, assets ? 'static' : 'design-demos');
    const relative = assets ? pathname.slice(8) : pathname.slice(1);
    const target = resolve(base, relative + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!target.startsWith(base + sep) || !types[extname(target)]) {
      res.writeHead(404).end(); return;
    }
    const contents = await readFile(target);
    res.writeHead(200, { 'Content-Type': types[extname(target)], 'Cache-Control': 'no-store' });
    res.end(contents);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(8796, '127.0.0.1', () => console.log('Indices prototypes: http://127.0.0.1:8796/indices-prototype/\nRefresh concepts: http://127.0.0.1:8796/refresh-timers/'));
