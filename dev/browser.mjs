// `node dev/browser.mjs`: the workbench in a real browser (Playwright's Chromium, WebGL through SwiftShader): a cube put
// down, moved with the gizmo's arrow, copied with its + handle, a face pushed out, a cut with the blade, a sketched solid
// and its height, and a /daily post opening as the viewer. Screenshots go to /tmp/daily-*.png.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { server } from './server.mjs';

const req = createRequire(import.meta.url);
let chromium;
for (const at of [import.meta.url, `${process.env.HOME}/.npm-global/lib/node_modules/`]) {
  try {
    ({ chromium } = createRequire(at)('playwright'));
    break;
  } catch {
    /* next */
  }
}
void req;
if (!chromium) {
  console.log('skipped (no playwright here)');
  process.exit(0);
}
await new Promise((ok) => server.listen(0, ok));
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebGPU'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`http://localhost:${port}/game.html`);
await page.waitForFunction(() => globalThis.__daily, null, { timeout: 30000 });
const D = (fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => (await sleep(250), page.screenshot({ path: `/tmp/daily-${name}.png` }));
await shot('start');

// a cube on the workbench, in the middle of the screen
await D(() => globalThis.__daily.tap(550, 420));
let objs = await D(() => globalThis.__daily.objs());
assert.equal(objs.length, 1, 'a cube is down');
const low = Math.min(...objs[0].mesh.positions.map((p) => p[1]));
assert.ok(Math.abs(low) < 1e-9, `on the workbench (${low})`);
await shot('cube');

// the gizmo's arrow: a drag along it moves the cube on the workbench
const hs = await D(() => globalThis.__daily.handles());
const arrow = hs.find((h) => h.kind === 'arrow' && h.k === 0);
const dot = hs.find((h) => h.kind === 'dot');
assert.ok(arrow && dot, 'the gizmo is on the new cube');
const dir = [arrow.x - dot.x, arrow.y - dot.y];
await page.mouse.move(arrow.x, arrow.y);
await page.mouse.down();
await page.mouse.move(arrow.x + dir[0] * 0.6, arrow.y + dir[1] * 0.6, { steps: 6 });
await page.mouse.up();
objs = await D(() => globalThis.__daily.objs());
assert.ok(Math.hypot(objs[0].foot[0], objs[0].foot[2]) > 0.05, `moved: ${objs[0].foot}`);
assert.ok(Math.abs(Math.min(...objs[0].mesh.positions.map((p) => p[1]))) < 1e-6, 'still on the workbench');

// the + handle: a tap puts a copy beside it
const plus = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'dup');
await page.mouse.click(plus.x, plus.y);
objs = await D(() => globalThis.__daily.objs());
assert.equal(objs.length, 2, 'a copy');
await shot('gizmo');

// the face tool: the top face of the copy pushed up
await D(() => globalThis.__daily.setTool('face'));
const tapTop = await D(() => {
  const d = globalThis.__daily;
  const o = d.objs()[1];
  const fi = o.mesh.faces.findIndex((f) => f.v.every((i) => o.mesh.positions[i][1] > 0.49));
  const c = o.mesh.faces[fi].v.map((i) => o.mesh.positions[i]).reduce((t, p) => [t[0] + p[0] / 4, t[1] + p[1] / 4, t[2] + p[2] / 4], [0, 0, 0]);
  const q = d.screen(c);
  d.tap(q.x, q.y);
  const f = d.state().face;
  return f && f.obj === 1 && f.fi === fi ? q : null;
});
assert.ok(tapTop, 'the top face picked');
const push = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'push');
assert.ok(push, 'the push arrow');
const fc = await D(() => globalThis.__daily.objs()[1].mesh.faces.length);
await page.mouse.move(push.x, push.y);
await page.mouse.down();
await page.mouse.move(push.x, push.y - 60, { steps: 5 });
await page.mouse.up();
objs = await D(() => globalThis.__daily.objs());
assert.equal(objs[1].mesh.faces.length, fc + 4, 'pushed out: four new side faces');
assert.ok(Math.max(...objs[1].mesh.positions.map((p) => p[1])) > 0.55, 'taller');
await shot('face');

// the blade on the first cube, then ✂
await D(() => globalThis.__daily.setTool('blade'));
const c0 = await D(() => {
  const d = globalThis.__daily;
  const o = d.objs()[0];
  const top = o.mesh.positions.filter((p) => p[1] > 0.49);
  const c = top.reduce((t, p) => [t[0] + p[0] / top.length, t[1] + p[1] / top.length, t[2] + p[2] / top.length], [0, 0, 0]);
  const q = d.screen(c);
  d.tap(q.x, q.y);
  const b = d.state().blade;
  return b && b.n[1] > 0.9 && b.at[1] > 0.49 ? q : null;
});
assert.ok(c0, 'the blade lies on the first cube');
const vol = (m) => m.faces.reduce((v, f) => { const p = f.v.map((i) => m.positions[i]); for (let i = 1; i < p.length - 1; i++) { const [a, b, c] = [p[0], p[i], p[i + 1]]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return v; }, 0) / 6;
const v0 = vol(await D(() => globalThis.__daily.objs()[0].mesh));
const cutH = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'cut');
await shot('blade');
await page.mouse.click(cutH.x, cutH.y);
objs = await D(() => globalThis.__daily.objs());
assert.ok(vol(objs[0].mesh) < v0 * 0.75 && vol(objs[0].mesh) > 0, `cut: ${v0} -> ${vol(objs[0].mesh)}`);
await shot('cut');

// the sketch: a closed square drawn on the workbench becomes a solid; its knob sets its height
await D(() => globalThis.__daily.setTool('sketch'));
const n0 = objs.length;
const sq = [[700, 520], [820, 520], [820, 600], [700, 600], [701, 521]];
await page.mouse.move(...sq[0]);
await page.mouse.down();
for (const p of sq.slice(1)) await page.mouse.move(...p, { steps: 8 });
await page.mouse.up();
objs = await D(() => globalThis.__daily.objs());
assert.equal(objs.length, n0 + 1, 'the sketch is a solid');
const knob = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'height');
assert.ok(knob, 'its height knob');
const h0 = Math.max(...objs[n0].mesh.positions.map((p) => p[1]));
await page.mouse.move(knob.x, knob.y);
await page.mouse.down();
await page.mouse.move(knob.x, knob.y - 50, { steps: 5 });
await page.mouse.up();
objs = await D(() => globalThis.__daily.objs());
assert.ok(Math.max(...objs[n0].mesh.positions.map((p) => p[1])) > h0 + 0.05, 'higher');
await shot('sketch');

// zen: only the model and the zen button
await page.click('#zen');
await shot('zen');
await page.click('#zen');

// /daily: posted, and the post opens as the viewer
await page.click('#daily');
await page.fill('#cmdIn', '/daily My first workbench');
await page.press('#cmdIn', 'Enter');
await page.waitForURL(/post=/, { timeout: 15000 });
await page.waitForFunction(() => globalThis.__daily, null, { timeout: 30000 });
await sleep(800);
const vobjs = await D(() => globalThis.__daily.objs());
assert.equal(vobjs.length, objs.length, 'the viewer shows the model');
assert.ok(await page.evaluate(() => document.body.classList.contains('viewer')), 'the viewer');
await shot('viewer');

assert.deepEqual(errors.filter((e) => !/WebGPU/.test(e)), [], 'no errors on the page');
await browser.close();
server.close();
console.log('spider daily in a browser: OK');
