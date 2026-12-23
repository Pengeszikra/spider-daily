// `node dev/browser.mjs`: the workbench in a real browser (Playwright's Chromium, WebGL through SwiftShader), worked with
// the things on it: a cube picked up (a copy with the gizmo), a sphere carried onto the workbench, the arrow, the + copy,
// a model carried into the bin, a face pushed out, a material on a face and (opened) on the workbench, the blade, the
// pencil (its knob gone when the hand changes), the origo on a model and home again, undo · redo, the bin wiping the
// opened workbench, a cube made smooth, a frame, hollow, a text, and a /daily post opening as the viewer. Screenshots go to /tmp/daily-*.png.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { server } from './server.mjs';

const req = createRequire(import.meta.url);
let chromium;
for (const at of [import.meta.url, ...(process.env.PLAYWRIGHT ? [`${process.env.PLAYWRIGHT}/`] : []), `${process.env.HOME}/.npm-global/lib/node_modules/`]) {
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
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebGPU'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && errors.push(`${m.text()} ${m.location().url}`));
await page.goto(`http://localhost:${port}/game.html`);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => globalThis.__daily, null, { timeout: 30000 });
const D = (fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => (await sleep(250), page.screenshot({ path: `/tmp/daily-${name}.png` }));
await shot('start');

const P = (kind, m) => D(([k, mm]) => globalThis.__daily.prop(k, mm), [kind, m]);
const S = () => D(() => globalThis.__daily.state());
const O = () => D(() => globalThis.__daily.objs());
const click = async (q) => (await page.mouse.click(q.x, q.y), sleep(60));
const drag = async (a, b, steps = 10) => {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps });
  await page.mouse.up();
  await sleep(60);
};
const centreOf = (o, fi) => D(([k, f]) => {
  const d = globalThis.__daily;
  const m = d.objs()[k].mesh;
  const pts = m.faces[f].v.map((i) => m.positions[i]);
  return d.screen(pts.reduce((t, p) => [t[0] + p[0] / pts.length, t[1] + p[1] / pts.length, t[2] + p[2] / pts.length], [0, 0, 0]));
}, [o, fi]);
const topFace = (k) => D((kk) => {
  // the face whose middle is highest (a cube's top; on a sphere, one of the triangles round its top)
  const m = globalThis.__daily.objs()[kk].mesh;
  const cy = m.faces.map((f) => f.v.reduce((t, i) => t + m.positions[i][1], 0) / f.v.length);
  return cy.indexOf(Math.max(...cy));
}, k);
const middleOf = (k) => D((kk) => {
  const d = globalThis.__daily;
  const ps = d.objs()[kk].mesh.positions;
  const lo = [0, 1, 2].map((i) => Math.min(...ps.map((p) => p[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...ps.map((p) => p[i])));
  return d.screen(lo.map((c, i) => (c + hi[i]) / 2));
}, k);
const vol = (m) => m.faces.reduce((v, f) => { const p = f.v.map((i) => m.positions[i]); for (let i = 1; i < p.length - 1; i++) { const [a, b, c] = [p[0], p[i], p[i + 1]]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return v; }, 0) / 6;
const W = 1100;
const H = 720;

// the top: zen, /daily, enter only; the corner: undo, redo, origo
assert.deepEqual(await page.$$eval('#top button', (b) => b.map((x) => x.id)), ['zen', 'daily', 'enter']);
assert.deepEqual(await page.$$eval('#corner button', (b) => b.map((x) => x.id)), ['undo', 'redo', 'origo']);
assert.equal(await page.$('#tools'), null, 'no tool bar');

// the cube picked up: a copy of it in the middle, with the gizmo
await click(await P('kocka'));
let objs = await O();
assert.equal(objs.length, 1, 'a cube is down');
assert.ok(Math.hypot(objs[0].foot[0], objs[0].foot[2]) < 1e-6 && Math.abs(Math.min(...objs[0].mesh.positions.map((p) => p[1]))) < 1e-9, 'in the middle, on the workbench');
assert.equal((await S()).sel, 0, 'the gizmo is on it');
await shot('cube');

// the gizmo's arrow: a drag along it moves the cube on the workbench
let hs = await D(() => globalThis.__daily.handles());
const arrow = hs.find((h) => h.kind === 'arrow' && h.k === 0);
const dot = hs.find((h) => h.kind === 'dot');
assert.ok(arrow && dot && !hs.some((h) => h.kind === 'del'), 'the gizmo (no ✕: the bin throws away)');
await drag(arrow, { x: arrow.x + (arrow.x - dot.x) * 0.6, y: arrow.y + (arrow.y - dot.y) * 0.6 }, 6);
objs = await O();
assert.ok(Math.hypot(objs[0].foot[0], objs[0].foot[2]) > 0.05, `moved: ${objs[0].foot}`);

// the sphere carried onto the workbench: its copy goes where it is let go
await drag(await P('gomb'), { x: W * 0.42, y: H * 0.62 }, 14);
objs = await O();
assert.equal(objs.length, 2, 'a sphere carried onto the workbench');
assert.equal((await S()).sel, 1, 'the gizmo on the sphere');
await shot('sphere');

// the + handle: a tap puts a copy beside it
const plus = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'dup');
await click(plus);
assert.equal((await O()).length, 3, 'a copy');

// the copy (under the gizmo) carried into the bin: gone
const sel = (await S()).sel;
await drag(await middleOf(sel), await P('bin'), 16);
assert.equal((await O()).length, 2, 'into the bin');
await shot('bin');

// the face gizmo: the cube tapped (gizmo), tapped again on the face toward us (its face gizmo), the push arrow drags it out
const front = await D(() => {
  const d = globalThis.__daily;
  const m = d.objs()[0].mesh;
  const eye = d.cam.eye;
  let best = -1;
  let bv = -Infinity;
  m.faces.forEach((f, i) => {
    const p = f.v.map((k) => m.positions[k]);
    const c = p.reduce((t, q) => [t[0] + q[0] / p.length, t[1] + q[1] / p.length, t[2] + q[2] / p.length], [0, 0, 0]);
    const [a, b, e] = p;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const to = [eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]];
    const v = (n[0] * to[0] + n[1] * to[1] + n[2] * to[2]) / Math.hypot(...n) / Math.hypot(...to);
    if (Math.abs(n[1]) < 1e-6 && v > bv) ((bv = v), (best = i));
  });
  return best;
});
await click(await centreOf(0, front));
await click(await centreOf(0, front));
assert.ok((await S()).face?.obj === 0 && (await S()).face.fi === front, 'the face gizmo on the face toward us');
const push = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'push');
const fc = (await O())[0].mesh.faces.length;
const reach0 = await D(() => globalThis.__daily.objs()[0].mesh.positions.length);
const vb = vol((await O())[0].mesh);
await drag(push, { x: push.x + (push.x - (await centreOf(0, front)).x) * 0.8, y: push.y + (push.y - (await centreOf(0, front)).y) * 0.8 }, 6);
objs = await O();
assert.equal(objs[0].mesh.faces.length, fc + 4, 'pushed out: four new side faces');
assert.ok(vol(objs[0].mesh) > vb * 1.1 && objs[0].mesh.positions.length > reach0, `bigger: ${vb} -> ${vol(objs[0].mesh)}`);
await shot('face');

// red in the hand: a face of the sphere; the locked workbench stays; opened, it takes the paint
await click(await P('mat', 'red'));
assert.equal((await S()).hand?.mat, 'red', 'red in the hand');
await sleep(300);
await shot('red-in-hand');
const sf = await topFace(1);
await click(await centreOf(1, sf));
assert.equal((await O())[1].mesh.faces.filter((f) => f.mat === 'red').length, 1, 'a red face');
// ... and red on the screen at once (not only after the next cut)
// a pixel of the page (a screenshot, decoded in the page: the WebGL canvas cannot be read back itself)
const redAt = async (q) => {
  const png = (await page.screenshot({ clip: { x: Math.round(q.x), y: Math.round(q.y), width: 1, height: 1 } })).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const t = document.createElement('canvas');
    t.width = t.height = 1;
    const g = t.getContext('2d');
    g.drawImage(img, 0, 0);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png);
};
await sleep(200);
const rgb = await redAt(await centreOf(1, sf));
assert.ok(rgb[0] > rgb[1] * 1.6 && rgb[0] > rgb[2] * 1.6, `red on the screen at once: ${rgb}`);
// a drag over the cube's faces paints every face it goes over
const fr = await centreOf(0, front);
const tp = await centreOf(0, await topFace(0));
await drag(fr, tp, 10);
objs = await O();
assert.ok(objs[0].mesh.faces[front].mat === 'red' && objs[0].mesh.faces[await topFace(0)].mat === 'red', 'a stroke paints the faces it goes over');
assert.ok(objs[0].mesh.faces.some((f) => f.mat !== 'red'), 'but not the others');
// a double tap on a model: the whole model
await page.mouse.dblclick(fr.x, fr.y);
await sleep(80);
assert.ok((await O())[0].mesh.faces.every((f) => f.mat === 'red'), 'a double tap: the whole model');
await click({ x: W * 0.62, y: H * 0.42 });
assert.deepEqual((await S()).benchMats, ['workbench'], 'the locked workbench is not painted');
await click(await P('lock'));
assert.equal((await S()).locked, false, 'opened');
await click({ x: W * 0.62, y: H * 0.42 });
assert.ok((await S()).benchMats.includes('red'), 'the opened workbench takes paint');
await click(await P('lock'));
assert.equal((await S()).locked, true, 'locked again');

// the blade: in the hand, laid on the cube's top, ✂
await click(await P('blade'));
assert.equal((await S()).hand, 'blade');
await click(await centreOf(0, await topFace(0)));
assert.ok((await S()).blade, 'the blade lies on the cube');
const v0 = vol((await O())[0].mesh);
await shot('blade');
await click((await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'cut'));
objs = await O();
assert.ok(vol(objs[0].mesh) < v0 * 0.8 && vol(objs[0].mesh) > 0, `cut: ${v0} -> ${vol(objs[0].mesh)}`);

// the blade's dot carried back onto its place on the workbench's side: put down
if ((await S()).hand !== 'blade') await click(await P('blade'));
await click(await centreOf(0, await topFace(0)));
const bdot = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'bdot');
await drag(bdot, await P('blade'), 12);
assert.equal((await S()).hand, null, 'the blade put back');
// and a material carried off its place: in the hand, painting what it goes over; carried back: put down
await drag(await P('mat', 'green'), await centreOf(1, await topFace(1)), 14);
assert.equal((await S()).hand?.mat, 'green', 'green in the hand');
assert.ok((await O())[1].mesh.faces.some((f) => f.mat === 'green'), 'green on the sphere');
await drag(await P('mat', 'green'), { x: W * 0.5, y: H * 0.55 }, 8);
await drag(await centreOf(1, await topFace(1)), await P('mat', 'green'), 14);
assert.equal((await S()).hand, null, 'green carried back: put down');

// the pencil: a closed square on the workbench is a solid with a height knob; another thing in the hand: the knob goes
await click(await P('pencil'));
assert.equal((await S()).hand, 'pencil');
const n0 = (await O()).length;
const sq = [[600, 470], [700, 470], [700, 540], [600, 540], [601, 471]];
await page.mouse.move(...sq[0]);
await page.mouse.down();
for (const p of sq.slice(1)) await page.mouse.move(...p, { steps: 8 });
await page.mouse.up();
assert.equal((await O()).length, n0 + 1, 'the sketch is a solid');
const knob = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'height');
assert.ok(knob, 'its height knob');
const h0 = Math.max(...(await O())[n0].mesh.positions.map((p) => p[1]));
await drag(knob, { x: knob.x, y: knob.y - 50 }, 5);
assert.ok(Math.max(...(await O())[n0].mesh.positions.map((p) => p[1])) > h0 + 0.05, 'higher');
await shot('sketch');
await click(await P('mat', 'blue'));
assert.equal((await S()).mark, null, 'the knob went with the pencil');
await click(await P('mat', 'blue'));
assert.equal((await S()).hand, null, 'put down');

// the origo: tapped, the middle of the workbench; carried onto the sphere, the sphere; the ⊕ button twice: home
await click(await P('origo'));
assert.deepEqual(await D(() => globalThis.__daily.target()), [0, 0, 0], 'round the middle');
await drag(await P('origo'), await centreOf(1, await topFace(1)), 14);
assert.equal((await S()).origo?.obj, 1, 'round the sphere');
await sleep(400);
await shot('origo');
const eye0 = [...(await D(() => globalThis.__daily.cam.eye))];
await page.keyboard.down('d');
await sleep(300);
await page.keyboard.up('d');
const eye1 = await D(() => globalThis.__daily.cam.eye);
const T = await D(() => globalThis.__daily.target());
const r = (e) => Math.hypot(e[0] - T[0], e[1] - T[1], e[2] - T[2]);
assert.ok(Math.abs(r(eye0) - r(eye1)) < 0.02 && Math.hypot(...eye0.map((c, i) => c - eye1[i])) > 0.05, 'D goes round the origo');
await page.click('#origo');
assert.deepEqual(await D(() => globalThis.__daily.target()), [0, 0, 0]);
await page.click('#origo');
assert.equal(await D(() => globalThis.__daily.target()), null, 'home: free flight');

// undo · redo
const before = (await O()).length;
await page.click('#undo');
const after = (await O()).length;
await page.click('#redo');
assert.equal((await O()).length, before, `redo (${before} -> ${after} -> back)`);

// the bin, locked: nothing; opened: the workbench wiped clean (↶ brings it back)
await click(await P('bin'));
assert.equal((await O()).length, before, 'the locked bin wipes nothing');
await click(await P('lock'));
await click(await P('bin'));
assert.equal((await O()).length, 0, 'wiped clean');
await page.click('#undo');
objs = await O();
assert.equal(objs.length, before, 'back');
await click(await P('lock'));

// Spider Paint's newer tools: a cube made smooth, hollow and open, closed again, a frame; ↕ sets it; a text
await click(await P('kocka'));
const k = (await O()).length - 1;
const shown = () => D((i) => globalThis.__daily.shown(i), k);
const cage = (await O())[k].mesh.faces.length;
for (const tool of ['curve', 'frame']) {
  await click(await P(tool));
  assert.equal((await S()).hand, tool, `${tool} in the hand`);
  await click(await centreOf(k, 0));
  assert.equal((await S()).tune?.obj, k, `${tool} on the cube`);
  assert.ok((await shown()).faces.length > cage, `${tool}: made of more faces`);
  assert.equal((await O())[k].mesh.faces.length, cage, 'the shape itself is as it was');
  const key = tool === 'curve' ? 'curve' : 'frame';
  const v0 = (await O())[k].form[key];
  const tune = (await D(() => globalThis.__daily.handles())).find((h) => h.kind === 'tune');
  assert.ok(tune, 'its ↕');
  await drag(tune, { x: tune.x, y: tune.y + 40 }, 5);
  assert.ok((await O())[k].form[key] < v0, `${tool}: less of it`);
  await shot(tool);
  await page.click('#undo');
  await page.click('#undo');
  assert.equal((await O())[k].form, undefined, `${tool} undone`);
  await click(await P(tool));
  assert.equal((await S()).hand, null, 'put down');
}
await click(await P('wall'));
await click(await centreOf(k, 4));
assert.ok((await O())[k].mesh.faces[4].open && (await O())[k].form.thick > 0, 'hollow, its top open');
await shot('wall');
await click(await centreOf(k, 4));
assert.ok(!(await O())[k].mesh.faces.some((f) => f.open) && !(await O())[k].form.thick, 'a tap into the opening closes it');
await click(await centreOf(k, 4));
await click(await P('wall'));
await click(await P('text'));
assert.equal(await page.inputValue('#cmdIn'), '/text ', 'the letter asks for the words');
await page.keyboard.type('Szia!');
await page.keyboard.press('Enter');
objs = await O();
assert.equal(objs.length, k + 2, 'the text is a model');
await shot('text');

// zen: only the model and the zen button
await page.click('#zen');
await shot('zen');
await page.click('#zen');

// /daily: posted, and the post opens as the viewer
await page.click('#daily');
await page.fill('#cmdIn', '/daily My first workbench');
await page.press('#cmdIn', 'Enter');
await page.waitForURL(/post=/, { timeout: 240000 });
await page.waitForFunction(() => globalThis.__daily, null, { timeout: 30000 });
await sleep(800);
const vobjs = await D(() => globalThis.__daily.objs());
assert.equal(vobjs.length, objs.length, 'the viewer shows the model');
assert.ok(vobjs[k].form.thick > 0 && (await shown()).faces.length > cage, 'hollow in the viewer too');
assert.ok(await page.evaluate(() => document.body.classList.contains('viewer')), 'the viewer');
assert.ok(await page.isVisible('#diorama'), 'the viewer points to Spider-Diorama');
await shot('viewer');

// the post's card: its turntable GIF, and the line for Spider-Diorama
await page.goto(page.url().replace('/game.html', '/'));
await page.waitForSelector('#pic img', { timeout: 15000 });
const gif = await page.$eval('#pic img', (i) => ({ src: i.src.slice(0, 40), w: i.naturalWidth, h: i.naturalHeight, len: i.src.length }));
assert.ok(gif.src.startsWith('data:image/gif;base64,R0lGOD') && gif.w > 60 && gif.h > 60, `the card's GIF: ${JSON.stringify(gif)}`);
assert.ok(await page.isVisible('#diorama'), 'the card points to Spider-Diorama');
await (await import('node:fs/promises')).writeFile('/tmp/daily-card.gif', Buffer.from(await page.$eval('#pic img', (i) => i.src.split(',')[1]), 'base64'));
console.log(`card GIF: ${gif.w}×${gif.h}, ${Math.round((gif.len * 3) / 4 / 1024)} KB`);
await shot('card');

assert.deepEqual(errors.filter((e) => !/WebGPU/.test(e)), [], 'no errors on the page');
await browser.close();
server.close();
console.log('spider daily in a browser: OK');
