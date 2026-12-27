// Building (/build): houses, roads and water with clicks while the view stays free to fly; undo, styles, parts, save and reopen.
// Needs playwright: node tests/town-browser.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/markdown' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    const b = await readFile(join(root, p.endsWith('/') ? p + 'index.html' : p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }).end(b);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('town-browser: playwright is missing, skipped');
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await (await browser.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?debug&empty`);
  await page.waitForFunction(() => globalThis.__ready, null, { timeout: 30000 });
  await sleep(800);
  const X = (f, ...a) => page.evaluate(f, ...a);
  const T = () => X(() => { const t = globalThis.__3draft.town(); return t && { on: t.on, tool: t.tool, style: t.style, at: t.at, build: t.plan.build, ground: t.plan.ground, history: t.history }; });
  const at = (x, z) => X(([a, b]) => globalThis.__3draft.town().screen(a, b), [x, z]);
  const file = () => X(() => globalThis.__3draft.sceneFile('t'));
  const objects = async () => (await file()).objects;
  const focus = () => X(() => document.activeElement?.closest?.('#townBar, #growBar, #gameHud') ? 'bar' : 'view');
  const cmd = async (text) => { await page.keyboard.press('Enter'); await sleep(250); await page.keyboard.type(text); await page.keyboard.press('Enter'); await sleep(900); };
  const click = async (x, z) => { const p = await at(x, z); await page.mouse.move(p.x, p.y); await sleep(120); await page.mouse.down(); await page.mouse.up(); await sleep(350); };
  const state = () => X(() => { const s = globalThis.__3draft.state(); return { center: s.center, level: s.level }; });
  const button = (text) => page.click(`#townBar button:has-text("${text}")`);
  const cell = async (x, z) => { const t = await T(); return t.ground[z][x] + t.build[z][x]; };

  // the HUD's key opens it; the keyboard stays with the view
  await page.click('#gameHud .townkey');
  await sleep(1500);
  let t = await T();
  assert.ok(t.on && t.build.every((r) => /^-+$/.test(r)), 'an empty plot');
  assert.equal(await focus(), 'view', 'the HUD key took no focus');
  assert.equal(await X(() => [...document.querySelectorAll('#townBar button')].filter((b) => b.tabIndex >= 0).length), 0, 'no button of the bar is on the Tab way');

  // a click builds, a second one adds a floor; the keys and the buttons take the tools
  await click(6, 6);
  assert.equal(await cell(6, 6), '.1', 'a house');
  await click(6, 6);
  assert.equal(await cell(6, 6), '.2', 'one floor more');
  await button('Road');
  assert.equal(await focus(), 'view', 'the bar took no focus');
  await click(4, 6);
  assert.equal(await cell(4, 6), '=-', 'a road');
  await page.keyboard.press('5');
  await click(8, 5);
  assert.equal(await cell(8, 5), '~-', 'water with the key 5');
  await page.keyboard.press('9');
  await click(6, 6);
  assert.equal(await cell(6, 6), '.1', 'a floor less');

  // right after a button the flying keys fly and Space stops: nothing is pressed again
  await button('House');
  const before = await state();
  for (const k of ['w', 'w', 'w', 'w']) await page.keyboard.press(k);
  await sleep(500);
  await page.keyboard.press(' ');
  const after = await state();
  assert.ok(Math.hypot(...after.center.map((c, i) => c - before.center[i])) > 0.01 && !after.level.f, 'W flies, Space stops');
  assert.equal((await T()).tool, 'house', 'Space pressed no button');
  // a drag turns the view and builds nothing
  const plan = JSON.stringify((await T()).build);
  await page.mouse.move(550, 420); await page.mouse.down(); await page.mouse.move(565, 425, { steps: 4 }); await page.mouse.up(); await sleep(250);
  assert.equal(JSON.stringify((await T()).build), plan, 'a drag built nothing');
  await click(5, 8);
  assert.equal(await cell(5, 8), '.1', `it builds after the flight too ${JSON.stringify(await at(5, 8))}`);
  await page.keyboard.press('u'); await sleep(300);
  assert.equal(await cell(5, 8), '.-', 'U takes it back');
  assert.ok(!(await objects()).some((o) => o.town === '5,8' && /^haz/.test(o.name)), 'and its walls are gone');

  // Shift + a drag: a row of houses, one undo step
  const a = await at(3, 9), b = await at(6, 9);
  await page.keyboard.down('Shift'); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up(); await page.keyboard.up('Shift'); await sleep(400);
  assert.match((await T()).build[9], /^---1111/, 'a row of houses');
  await page.keyboard.press('u'); await sleep(400);
  assert.match((await T()).build[9], /^-+$/, 'one U takes the row back');

  // another style, on the same plan; U brings the old one back
  const n = (await objects()).length;
  await page.click('#townBar button:has-text("›")'); await sleep(900);
  assert.equal((await T()).style, 'riviera');
  await page.keyboard.press('u'); await sleep(900);
  assert.equal((await T()).style, 'falu');
  assert.equal((await objects()).length, n, 'everything is back');

  // the parts: something on a free place; it goes when its house goes
  await button('Parts'); await sleep(300);
  const spot = await X(() => globalThis.__3draft.sockets().list.filter((x) => x.free && x.fits.length).sort((p, q) => q.at[1] - p.at[1])[0]);
  assert.ok(spot, 'a free place');
  await page.mouse.move(spot.screen.x, spot.screen.y); await sleep(250); await page.mouse.down(); await page.mouse.up(); await sleep(400);
  const own = (await objects()).filter((o) => o.part && !o.town);
  assert.equal(own.length, 1, 'a part built on');
  await page.keyboard.press('Escape'); await sleep(200);
  assert.ok((await T()).on, 'Esc leaves the parts first');

  // saved and read back: it can be built further, without a second kit
  const saved = await file();
  assert.equal(saved.town.style, 'falu');
  const kit = Object.keys(saved.kit.parts).length;
  await cmd('/new'); await sleep(500);
  assert.equal(await T(), null, 'cleared');
  await X((d) => globalThis.__3draft.loadScene(d), saved); await sleep(1200);
  await cmd('/build');
  await page.keyboard.press('2');
  await click(2, 3);
  assert.equal(await cell(2, 3), '.A', 'a tower in the reopened town');
  const again = await file();
  assert.equal(Object.keys(again.kit.parts).length, kit, 'the same parts');
  assert.ok(again.objects.length > saved.objects.length);
  await page.keyboard.press('1'); await page.keyboard.press('9');
  await click(6, 6);
  assert.equal(await cell(6, 6), '.-');
  assert.ok(!(await objects()).some((o) => o.part && !o.town), 'the built-on part went with the house');
  await page.keyboard.press('Escape'); await sleep(200);
  assert.ok(!(await T()).on, 'Esc: out');
  assert.deepEqual(errors, []);
  console.log('town-browser: ok');
} finally {
  await browser.close();
  server.close();
}
