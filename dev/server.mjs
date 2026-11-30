// A local stand-in for Devvit, to try the game in a browser without Reddit: `npm run local` (node 22.18+, no packages).
//   http://localhost:5174/            the feed card (splash.html)
//   http://localhost:5174/game.html   the editor; ?user=alice plays as another user
// The client is served as it is (TypeScript files of src/shared with their types stripped), the API runs the real
// src/server/core/game.ts on an in-memory store, and '@devvit/web/client' is a small stub.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 5174);

// the server's game logic, its shared import pointed at the file itself
const src = await readFile(join(root, 'src/server/core/game.ts'), 'utf8');
await mkdir(join(root, '.dev'), { recursive: true });
await writeFile(join(root, '.dev/game.ts'), src.replace("'../../shared/daily'", JSON.stringify(pathToFileURL(join(root, 'src/shared/daily.ts')).href)));
const game = await import(pathToFileURL(join(root, '.dev/game.ts')).href);

// an in-memory Kv
const strings = new Map();
const hashes = new Map();
const zsets = new Map();
const h = (k) => hashes.get(k) ?? hashes.set(k, new Map()).get(k);
const z = (k) => zsets.get(k) ?? zsets.set(k, new Map()).get(k);
export const kv = {
  get: async (k) => strings.get(k),
  set: async (k, v) => void strings.set(k, v),
  hGet: async (k, f) => hashes.get(k)?.get(f),
  hSet: async (k, f, v) => void h(k).set(f, v),
  zScore: async (k, m) => zsets.get(k)?.get(m),
  zAdd: async (k, m, s) => void z(k).set(m, s),
  zIncrBy: async (k, m, by) => {
    const v = (z(k).get(m) ?? 0) + by;
    z(k).set(m, v);
    return v;
  },
  zTop: async (k, n) => [...(zsets.get(k) ?? new Map())].map(([member, score]) => ({ member, score })).sort((a, b) => b.score - a.score).slice(0, n),
};

// a few builds in today's gallery, so there is something to vote for
const day = game.today();
const seed = {
  snowfan: [[5, 0, 0, 0, 0, 0], [5, 0, 1, 0, 0, 0], [0, 0, 2, 0, 0, 0], [1, 0, 3, 0, 0, 3], [3, 1, 2, 0, 1, 4]],
  tower_tina: Array.from({ length: 6 }, (_, i) => [0, -1, i, -1, 0, i % 2 ? 1 : 2]).concat([[4, -1, 6, -1, 0, 4]]),
};
for (const [u, parts] of Object.entries(seed)) await game.submit(kv, day, u, { v: 1, parts });
await game.vote(kv, day, 'snowfan', 'tower_tina');

const STUB = `export const requestExpandedMode = (e, entry) => { location.href = '/' + entry + '.html' + location.search; };
export const navigateTo = (url) => window.open(url, '_blank');
export const showToast = (t) => console.log('toast', t);
export const context = { username: 'you' };`;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ts': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };

const body = (req) => new Promise((ok) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => ok(s ? JSON.parse(s) : {}));
});

const api = async (req, url) => {
  const user = url.searchParams.get('user') ?? new URL(req.headers.referer ?? 'http://x/').searchParams.get('user') ?? 'you';
  const name = url.pathname.slice(5);
  if (name === 'init') return game.init(kv, day, user);
  if (name === 'gallery') return { builds: await game.gallery(kv, day, user) };
  const b = await body(req);
  if (name === 'save') return game.save(kv, day, user, b.build);
  if (name === 'submit') return game.submit(kv, day, user, b.build);
  if (name === 'vote') return game.vote(kv, day, user, b.user);
  throw new Error(`no endpoint ${name}`);
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      const out = await api(req, url);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(out));
    }
    if (url.pathname === '/devvit-client.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(STUB);
    }
    let p = url.pathname === '/' ? '/splash.html' : url.pathname;
    const file = p.startsWith('/shared/') ? join(root, 'src', p) : p.startsWith('/public/') ? join(root, p) : join(root, 'src/client', p);
    let text = await readFile(file);
    const ext = extname(file);
    if (ext === '.ts') text = stripTypeScriptTypes(text.toString(), { mode: 'strip' });
    if (ext === '.html') text = text.toString().replace('<head>', '<head><script type="importmap">{"imports":{"@devvit/web/client":"/devvit-client.js"}}</script>');
    res.writeHead(200, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(text);
  } catch (e) {
    res.writeHead(url.pathname.startsWith('/api/') ? 400 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'error', message: e.message }));
  }
}).listen(PORT, () => console.log(`spider-daily local: http://localhost:${PORT}/ (the card), /game.html (the editor)`));
