// A stand-in for Reddit, to try the built app in a browser: npm run reddit:build && npm run reddit:local [port]
//   /            the feed card          /game.html   the expanded post
//   ?post=<id>   the same two for a post made with /daily (kept in memory until this stops)
// The pages get a strict policy as on Reddit: no inline scripts, no other site.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const client = join(here, '../dist/client');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.md': 'text/markdown' };
const CSP = "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' data: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'";
const STUB = "const go = (u) => { location.href = u; }; export const requestExpandedMode = (e, entry) => go('/' + entry + '.html' + location.search); export const navigateTo = go; export const exitExpandedMode = () => go('/' + location.search);";
const posts = new Map();

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  let post = null;
  try { post = posts.get(new URL(req.headers.referer ?? '').searchParams.get('post')); } catch {}
  if (url.pathname === '/api/init') return json(200, post ? { status: 'ok', mode: 'daily', ...post.meta, scene: post.scene } : { status: 'ok', mode: 'app', user: 'local' });
  if (url.pathname === '/api/card') return json(200, post ? { status: 'ok', mode: 'daily', ...post.meta, gif: post.gif } : { status: 'ok', mode: 'app' });
  if (url.pathname === '/api/daily' && req.method === 'POST') {
    let text = '';
    for await (const c of req) text += c;
    if (text.length > 4_000_000) return json(413, { status: 'error', message: 'over 4 MB' });
    const b = JSON.parse(text);
    const id = `t3_local${posts.size + 1}`;
    const title = `${b.title || 'A Spider Daily model'} · by u/local`;
    posts.set(id, { scene: b.scene, gif: b.gif ?? null, meta: { title, author: 'local', objects: b.objects } });
    return json(200, { status: 'ok', id, title, url: `/?post=${id}` });
  }
  if (url.pathname.startsWith('/api/')) return json(404, { status: 'error', message: 'no such endpoint' });
  const head = (type) => res.writeHead(200, { 'content-type': type, 'content-security-policy': CSP, 'cache-control': 'no-store' });
  if (url.pathname === '/devvit-stub.js') return head(TYPES['.js']).end(STUB);
  const path = normalize(url.pathname === '/' ? '/splash.html' : decodeURIComponent(url.pathname));
  const own = path === '/splash.js' || path === '/bridge.js'; // (their sources, with the stub in place of Devvit's client)
  const body = await readFile(join(own ? join(here, 'client') : client, path)).catch(() => null);
  if (!body) return res.writeHead(404).end();
  head(TYPES[extname(path)] ?? 'application/octet-stream').end(own ? String(body).replace("'@devvit/web/client'", "'./devvit-stub.js'") : body);
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2]) || 5174;
  server.listen(port, '127.0.0.1', () => console.log(`Spider Daily, as on Reddit: http://localhost:${port}/`));
}
