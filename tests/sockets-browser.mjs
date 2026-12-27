// Building on (/grow, /socket, /part): the sockets of a kit and of any model, built on with clicks, undone, saved and read back.
// Needs playwright: node tests/sockets-browser.mjs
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
  console.log('sockets-browser: playwright is missing, skipped');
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
  const S = () => X(() => globalThis.__3draft.sockets());
  const file = () => X(() => globalThis.__3draft.sceneFile('t'));
  const cmd = async (text) => {
    await page.keyboard.press('Enter');
    await sleep(250);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await sleep(500);
  };
  const free = async (on) => (await S()).list.filter((x) => x.free && (!on || on.test(x.on)));
  const click = async (p) => { await page.mouse.move(p.x, p.y); await sleep(250); await page.mouse.down(); await page.mouse.up(); await sleep(400); };
  const box = (w, h, color) => ({ positions: [[-w, 0, -w], [w, 0, -w], [w, 0, w], [-w, 0, w], [-w, h, -w], [w, h, -w], [w, h, w], [-w, h, w]], faces: [[0, 1, 2, 3], [7, 6, 5, 4], [1, 0, 4, 5], [2, 1, 5, 6], [3, 2, 6, 7], [0, 3, 7, 4]].map((v) => ({ v, color })) });

  // a scene with a kit: a house with one socket of its own, two copies of a chimney with one each
  const doc = {
    format: '3draft-scene', version: 2, name: 't', palette: [],
    prototypes: { chimney: { halo: false, lods: [box(0.3, 1, '#aa5533')] }, nest: { halo: false, lods: [box(0.5, 0.3, '#997744')] }, stork: { halo: false, lods: [box(0.15, 0.8, '#ffffff')] } },
    kit: { version: 1, parts: { chimney: { proto: 'chimney', sockets: [{ at: [0, 1, 0], accepts: ['nest', 'stork'] }] }, nest: { proto: 'nest', sockets: [{ at: [0, 0.3, 0], accepts: ['stork'] }] }, stork: { proto: 'stork' } } },
    objects: [
      { name: 'house', mesh: box(2, 2, '#dddddd'), sockets: [{ at: [0, 1, 2], front: [0, 0, 1], accepts: ['nest'] }] },
      { name: 'c1', part: 'chimney', proto: 'chimney', at: [-1, 2, 0], rot: [0, 0], scale: 1 },
      { name: 'c2', part: 'chimney', proto: 'chimney', at: [1, 2, 0], rot: [0, 1], scale: 2 },
    ],
  };
  await X((d) => globalThis.__3draft.loadScene(d), doc);
  await sleep(800);
  await page.mouse.move(550, 400);
  assert.equal((await S()).list.length, 3);
  const top2 = (await free(/c2/))[0];
  assert.ok(Math.abs(top2.at[1] - 4) < 1e-5 && Math.abs(top2.size - 2) < 1e-5, 'the socket is sized with its model');

  // /grow: the sockets show, a click builds, what is built has sockets of its own
  await cmd('/grow');
  assert.equal((await S()).on, true);
  assert.ok(await page.isVisible('#growBar'));
  await click((await free(/c1/))[0].screen);
  let f = await file();
  const nest = f.objects.find((o) => o.part === 'nest');
  assert.ok(nest?.proto === 'nest', 'an instance of the part');
  assert.deepEqual(nest.at.map((v) => +v.toFixed(4)), [-1, 3, 0]);
  assert.ok(nest.group && nest.group === f.objects.find((o) => o.name === 'c1').group, 'it is in the group of the model');
  assert.equal((await free(/c1/)).length, 0, 'the socket is taken');
  await click((await free(/nest/))[0].screen);
  assert.equal((await file()).objects.filter((o) => o.part === 'stork').length, 1, 'the next one on what was built');

  // Tab: another part that fits; U: one step back, group and all
  const p = (await free(/c2/))[0].screen;
  await page.mouse.move(p.x, p.y);
  await sleep(300);
  await page.keyboard.press('Tab');
  await sleep(200);
  assert.equal(await page.textContent('#growBar button.on'), 'stork');
  await click(p);
  assert.equal((await file()).objects.filter((o) => o.part === 'stork').length, 2);
  await page.keyboard.press('u');
  await sleep(400);
  f = await file();
  assert.equal(f.objects.filter((o) => o.part === 'stork').length, 1);
  assert.equal(f.objects.find((o) => o.name === 'c2').group, undefined);

  // a drag beside the sockets still turns the view
  const yaw = (await file()).view.cam.yaw;
  await page.mouse.move(80, 500);
  await page.mouse.down();
  await page.mouse.move(200, 500, { steps: 5 });
  await page.mouse.up();
  await sleep(500);
  assert.notEqual((await file()).view.cam.yaw, yaw);
  await page.keyboard.press('Escape');
  await sleep(200);
  assert.equal((await S()).on, false);

  // saved (the compact file too) and opened again: still to be built on; the kit keeps parts nothing is built of
  const v3 = await X(() => globalThis.__3draft.sceneFileV3('t'));
  const was = (await S()).list.filter((x) => x.free).length;
  await X((d) => globalThis.__3draft.loadScene(d), v3);
  await sleep(800);
  assert.equal((await S()).list.filter((x) => x.free).length, was);
  assert.deepEqual((await S()).kit, ['chimney', 'nest', 'stork']);

  // Clear and U: the kit is back too
  await X(() => globalThis.__3draft.loadScene({ format: '3draft-scene', version: 1, objects: [] }));
  await sleep(400);
  assert.deepEqual((await S()).kit, []);
  await page.keyboard.press('u');
  await sleep(600);
  assert.deepEqual((await S()).kit, ['chimney', 'nest', 'stork']);

  await X(() => globalThis.__3draft.loadScene({ format: '3draft-scene', version: 1, objects: [] }));
  await sleep(400);

  // any model: /part makes a part of one, /socket puts a socket on another, /grow builds
  await X((d) => globalThis.__3draft.loadScene(d), { format: '3draft-scene', version: 1, name: 'p', palette: [], objects: [{ name: 'lamp', mesh: box(0.5, 1, '#ffcc00') }, { name: 'table', mesh: (({ positions, faces }) => ({ positions: positions.map(([x, y, z]) => [x + 4, y, z]), faces }))(box(1.5, 1, '#886644')) }] });
  await sleep(800);
  await page.keyboard.press('Home');
  const over = async (name) => {
    for (let y = 200; y < 700; y += 20) for (let x = 150; x < 1000; x += 40) {
      await page.mouse.move(x, y);
      await sleep(25);
      if ((await X(() => globalThis.__3draft.under())) === name) return sleep(200);
    }
    assert.fail(`${name} is not on the screen`);
  };
  await over('lamp');
  await cmd('/part lamp #light');
  assert.deepEqual((await S()).kit, ['lamp']);
  await over('table');
  await cmd('/socket #light size 0.5');
  const mine = (await S()).list.filter((x) => x.on === 'table');
  assert.equal(mine.length, 1);
  assert.deepEqual([mine[0].accepts, mine[0].size, mine[0].fits], [['#light'], 0.5, ['lamp']]);
  await cmd('/grow');
  await click((await free(/table/))[0].screen);
  assert.equal((await file()).objects.filter((o) => o.part === 'lamp').length, 2);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) (await page.keyboard.press('u'), await sleep(250));
  assert.deepEqual([(await S()).kit, (await S()).list.length], [[], 0], 'U takes the building, the socket and the part back');
  assert.deepEqual(errors, []);
  console.log('sockets-browser: ok');
} finally {
  await browser.close();
  server.close();
}
