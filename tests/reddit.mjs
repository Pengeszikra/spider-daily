// The Reddit app as built (npm run reddit:build): the feed card, building in the post, /daily, the posted scene in the viewer,
// all under a policy as strict as Reddit's (reddit/local.mjs). Without a build it checks only the page's splitting.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { splitPage } from '../reddit/build.mjs';
import { server } from '../reddit/local.mjs';

const at = (p) => new URL(`../${p}`, import.meta.url);
const pkg = JSON.parse(readFileSync(at('package.json'), 'utf8'));
assert.equal(pkg.name, 'spider-daily');
assert.equal(pkg.private, true, 'not an npm package');
const { html, files } = splitPage(readFileSync(at('index.html'), 'utf8'));
assert.ok(html.indexOf('host.js') < html.indexOf('main.mjs') && files['main.mjs'].length > 1e5);
const num = (t, name) => Number(new RegExp(`${name} = ([\\d_]+)`).exec(t)[1].replaceAll('_', ''));
const [host, api] = ['reddit/client/host.js', 'reddit/server/routes/api.ts'].map((f) => readFileSync(at(f), 'utf8'));
assert.equal(num(host, 'SCENE_MAX'), num(api, 'MAX_SCENE'));
assert.equal(num(host, 'GIF_MAX'), num(api, 'MAX_GIF'));
assert.ok(num(host, 'SCENE_MAX') + num(host, 'GIF_MAX') < 4e6 - 1e5, 'scene and GIF fit one request');

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}
if (!existsSync(at('dist/client/game.html')) || !chromium) {
  console.log('reddit: the page splits; no build or no playwright here, the browser part is skipped');
  process.exit(0);
}
const devvit = JSON.parse(readFileSync(at('devvit.json'), 'utf8'));
for (const e of Object.values(devvit.post.entrypoints)) assert.ok(existsSync(at(`${devvit.post.dir}/${e.entry}`)), e.entry);
assert.deepEqual(readdirSync(at('dist/server')).filter((f) => f.endsWith('.cjs')), [devvit.server.entry]);

await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = async (n) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/reddit-${n}.png` });
const built = () => page.evaluate(() => document.body.classList.contains('building'));

await page.goto(`${base}/`);
await page.waitForFunction(() => document.querySelector('#ver').textContent && document.querySelector('#pic').naturalWidth > 0);
await shot('card');
await page.click('#start');
await page.waitForURL(/game\.html/);
await page.waitForFunction(() => globalThis.__ready && document.body.classList.contains('building'), null, { timeout: 30000 });
await page.waitForTimeout(1500);
assert.ok(await page.isVisible('#townBar'), 'the build buttons are out');
const cells = [[500, 380], [560, 400], [440, 400]];
for (const [x, y] of cells) { await page.mouse.click(x, y); await page.waitForTimeout(300); }
await page.mouse.click(...cells[0]);
await page.waitForTimeout(500);
await shot('build');
const count = () => page.evaluate(() => Number(/OBJECTS\s*(\d+)/i.exec(document.body.innerText)?.[1] ?? 0));
const pieces = await count();
assert.ok(pieces > 20, `something is built (${pieces} objects)`);
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await page.keyboard.type('/daily My street');
const sent = page.waitForResponse((r) => r.url().endsWith('/api/daily'), { timeout: 60000 });
await page.keyboard.press('Enter');
const res = await sent;
assert.equal(res.status(), 200);
const post = await res.json();
assert.equal(post.title, 'My street · by u/local');
await page.waitForURL(/\?post=/, { timeout: 15000 });
await page.waitForFunction(() => document.body.classList.contains('daily'));
await page.waitForTimeout(400);
assert.ok(await page.evaluate(() => document.querySelector('#pic').src.startsWith('data:image/gif')), 'the card shows the turntable');
await shot('posted-card');
await page.click('#start');
await page.waitForFunction(() => globalThis.__ready && document.body.classList.contains('viewonly'), null, { timeout: 30000 });
await page.waitForTimeout(2500);
await shot('viewer');
assert.equal(await count(), pieces, 'the posted scene is whole');
assert.equal(await built(), false);
assert.equal(await page.isVisible('#townBar'), false);
assert.equal(await page.isVisible('#gameHud .townkey'), false);
await page.mouse.click(520, 400);
await page.waitForTimeout(300);
assert.equal(await count(), pieces, 'a click builds nothing in the viewer');
// (the shared model library is another site: refused there, and the program goes on without it)
assert.deepEqual(errors.filter((e) => !/404|3draft-models/.test(e)), []);
await browser.close();
server.close();
console.log(`reddit: the card, building (${pieces} objects), /daily and the viewer: OK`);
