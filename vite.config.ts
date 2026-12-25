import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const SHEETS_CSV_PATTERN =
  /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+\/export\?format=csv(&gid=[0-9]+)?$/;

function sheetsDevProxyPlugin(): Plugin {
  return {
    name: 'sheets-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/sheets-proxy', async (req, res) => {
        try {
          const parsed = new URL(req.url || '/', 'http://localhost');
          const targetUrl = parsed.searchParams.get('url') || '';
          if (!SHEETS_CSV_PATTERN.test(targetUrl)) {
            res.statusCode = 400;
            res.end('Invalid Google Sheets URL');
            return;
          }
          const upstream = await fetch(targetUrl, { redirect: 'follow' });
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.end(await upstream.text());
        } catch {
          res.statusCode = 502;
          res.end('Upstream fetch error');
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), sheetsDevProxyPlugin()],
  optimizeDeps: {
    exclude: ['input-switch-polyfill'],
  },
  server: {
    host: true,
    port: 5173,
  },
});
