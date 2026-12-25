import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DIST_DIR = resolve(__dirname, 'dist');
const INDEX_HTML = join(DIST_DIR, 'index.html');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const SHEETS_CSV_PATTERN =
  /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+\/export\?format=csv(&gid=[0-9]+)?$/;

const port = Number.parseInt(process.env.PORT || '8080', 10);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

function sendFile(res, filePath, cacheControl) {
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(filePath).pipe(res);
}

const server = createServer(async (req, res) => {
  if (!req.url) {
    res.writeHead(400).end('Bad Request');
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (parsedUrl.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // Strict allowlisted proxy for Google Sheets CSV export links (avoids browser CORS blocks)
  if (parsedUrl.pathname === '/api/sheets-proxy' && req.method === 'GET') {
    const targetUrl = parsedUrl.searchParams.get('url') || '';
    if (!SHEETS_CSV_PATTERN.test(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'URL de Google Sheets no permitida.' }));
      return;
    }
    try {
      const upstream = await fetch(targetUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Money-PWA/1.0',
          Accept: 'text/csv,text/plain,*/*',
        },
      });
      const rawText = await upstream.text();
      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const looksLikeHtml =
        contentType.includes('text/html') ||
        /<!doctype\s+html|<html[\s>]/i.test(rawText.slice(0, 1200));

      if (looksLikeHtml || upstream.status === 401 || upstream.status === 403) {
        res.writeHead(403, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            code: 'PRIVATE_SHEET',
            error:
              'Esta hoja es privada. En Google Sheets toca Compartir → Acceso general → Cualquier persona con el enlace (Lector) y vuelve a intentar.',
          })
        );
        return;
      }
      if (!upstream.ok) {
        res.writeHead(upstream.status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            code: 'UPSTREAM_ERROR',
            error: `No se pudo leer la hoja de Google Sheets (HTTP ${upstream.status}).`,
          })
        );
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(rawText);
    } catch {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ code: 'NETWORK_ERROR', error: 'Error de red al consultar Google Sheets.' }));
    }
    return;
  }

  const pathname = parsedUrl.pathname;
  const safePath = normalize(decodeURIComponent(pathname)).replace(/^(\.\.(\/|\\|$))+/, '');
  const candidate = resolve(DIST_DIR, `.${safePath}`);

  if (
    candidate.startsWith(DIST_DIR) &&
    existsSync(candidate) &&
    statSync(candidate).isFile()
  ) {
    const isHashedAsset = safePath.startsWith('/assets/');
    const isSw = safePath === '/sw.js';
    const cacheHeader = isSw
      ? 'no-cache'
      : isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=300';
    sendFile(res, candidate, cacheHeader);
    return;
  }

  if (existsSync(INDEX_HTML)) {
    sendFile(res, INDEX_HTML, 'no-cache');
    return;
  }

  res.writeHead(404).end('Not Found');
});

server.listen(port, host, () => {
  console.log(`Money server listening on http://localhost:${port}`);
});
