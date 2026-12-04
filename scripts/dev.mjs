import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const routes = new Set(['status', 'data', 'connect', 'disconnect', 'ask']);
const staticFiles = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/styles.css': ['styles.css', 'text/css'] };
const server = http.createServer(async (req, res) => {
  res.status = code => { res.statusCode = code; return res; };
  res.json = value => { res.end(JSON.stringify(value)); return res; };
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      const name = path.slice(5); if (!routes.has(name)) { res.statusCode = 404; return res.end('Not found'); }
      let bytes = 0, chunks = [];
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 16384) { res.statusCode = 413; return res.end('Request too large'); } chunks.push(chunk); }
      if (chunks.length) { try { req.body = JSON.parse(Buffer.concat(chunks).toString()); } catch { res.statusCode = 400; return res.end('Invalid JSON'); } }
      return await (await import(`../api/${name}.js`)).default(req, res);
    }
    const file = staticFiles[path] || (path.startsWith('/dashboard/') ? staticFiles['/'] : null);
    if (!file) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', file[1] + '; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(readFileSync('public/' + file[0]));
  } catch { res.statusCode = 500; res.end('The local server could not complete the request.'); }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => console.log(`ASH dashboard: http://127.0.0.1:${port}`));
