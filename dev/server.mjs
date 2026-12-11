// A local stand-in for Devvit, to try Spider Daily in a browser without Reddit: `npm run local` (node 24, no packages).
//   http://localhost:5174/            the feed card (splash.html)
//   http://localhost:5174/game.html   the workbench; /daily posts go to memory and open as ?post=<id> (the viewer)
// The client is served as it is; '@devvit/web/client' is a small stub.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 5174);
const posts = new Map(); // id -> { title, scene, objects }
let next = 1;

const STUB = `export const requestExpandedMode = (e, entry) => { location.href = '/' + entry + '.html' + location.search; };
export const navigateTo = (url) => { location.href = url; };
export const showToast = (t) => console.log('toast', t);
export const context = { username: 'you' };`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const body = (req) => new Promise((ok) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => ok(s ? JSON.parse(s) : {}));
});
const json = (res, data, code = 200) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
};

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const post = new URL(req.headers.referer ?? 'http://x/').searchParams.get('post');
  try {
    if (url.pathname === '/api/init' || url.pathname === '/api/card') {
      const p = post && posts.get(post);
      return json(res, p ? { status: 'ok', mode: 'daily', title: p.title, author: 'you', scene: url.pathname === '/api/init' ? p.scene : undefined, objects: p.objects, gif: url.pathname === '/api/card' ? p.gif : undefined } : { status: 'ok', mode: 'app', user: 'you' });
    }
    if (url.pathname === '/api/daily' && req.method === 'POST') {
      const b = await body(req);
      if (typeof b.scene !== 'string' || !b.scene) return json(res, { status: 'error', message: 'No scene to post' }, 400);
      const id = `t3_local${next++}`;
      const title = `${b.title || 'A Spider Daily model'} · by u/you`;
      posts.set(id, { title, scene: b.scene, objects: b.objects, gif: typeof b.gif === 'string' ? b.gif : null });
      return json(res, { status: 'ok', id, title, url: `/game.html?post=${id}` });
    }
    if (url.pathname.startsWith('/@devvit/') || url.pathname === '/@id/@devvit/web/client') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(STUB);
    }
    const file = url.pathname === '/' ? 'splash.html' : url.pathname.slice(1);
    let text = await readFile(join(root, 'src/client', file));
    if (file.endsWith('.js')) text = String(text).replaceAll("from '@devvit/web/client'", "from '/@devvit/web/client'").replaceAll("import('@devvit/web/client')", "import('/@devvit/web/client')");
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(text);
  } catch (e) {
    res.writeHead(404);
    res.end(String(e.message));
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(PORT, () => console.log(`Spider Daily locally: http://localhost:${PORT}/game.html`));
