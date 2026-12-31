// Runs the app on this computer with a stand-in AI. The shop search is real. Open http://localhost:8787
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
import worker, { Limits } from '../worker/index.js'; import { mockEnv } from './mock.js';
const root = path.resolve(import.meta.dirname, '../public'), types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const env = mockEnv({ Limits, MOCK_SEARCH: null, SEARCH_PER_PERSON: '40', SEARCH_PER_DAY: '200', ASSETS: { fetch: async (r) => {
  const p = path.join(root, path.normalize(new URL(r.url).pathname)), f = p === root + '/' || p === root ? root + '/index.html' : p;
  try { if (!f.startsWith(root)) throw 0; return new Response(await readFile(f), { headers: { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' } }); } catch { return new Response('Not found', { status: 404 }); }
} } });
http.createServer(async (q, s) => {
  const b = []; for await (const c of q) b.push(c);
  const r = await worker.fetch(new Request('http://localhost:' + (process.env.PORT || 8787) + q.url, { method: q.method, headers: q.headers, body: b.length ? Buffer.concat(b) : undefined }), env);
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(+process.env.PORT || 8787);
