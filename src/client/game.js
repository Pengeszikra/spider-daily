// Spider Daily: a little 3D workbench for Reddit (the expanded view of a post).
//
// Independent of Spider Paint and Spider-Diorama, but made of their basic tools. There is no tool bar: the tools are
// things on the workbench. On one side lie the blade, a cube, a sphere, a cylinder, a pencil (the sketch) and the origo;
// on the other the material cubes and a bin; at the front a lock. Picking up a shape gives a copy of it with the gizmo on
// it; a material in the hand paints a face (twice: the whole model); a model put into the bin is gone; the origo put on
// a point or a model is what the camera turns round (put back home: free flight). At the back lie Spider Paint's newer
// tools: a pebble (smooth), an open box (hollow), a frame (beams) and a letter (a text). The lock keeps the workbench itself as
// it is; opened, the workbench takes materials and the blade, and the bin wipes it clean. The only buttons: zen · /daily ·
// ⏎ at the top right, ↶ ↷ ⊕ at the bottom right, and the two sticks.
//
// A post made with /daily opens the same page as a viewer (no tools): its model on the workbench, turning slowly.

import { createGl, createGpu, makeCamera, merge, orbit as orbitView, project, ray, triangulate } from './engine.js';
import { encodeGif, visibleBox } from './gif.js';
import * as F from './form.js';
import * as G from './geom.js';

const { add, sub, mul, dot, cross, len, norm, turn, perp } = G;
const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---- materials (3Draft's: colour, metal, rough, alpha, emit, procedural)

const PALETTE = {
  workbench: { color: '#2b2f36', rough: 0.92 },
  white: { color: '#eeeae2', rough: 0.6 },
  grey: { color: '#8d929a', rough: 0.7 },
  black: { color: '#2b2d33', rough: 0.5 },
  red: { color: '#d64541', rough: 0.5 },
  orange: { color: '#f08a24', rough: 0.5 },
  yellow: { color: '#f4c430', rough: 0.5 },
  green: { color: '#4caf50', rough: 0.6 },
  teal: { color: '#2bb3a7', rough: 0.5 },
  blue: { color: '#3b82c4', rough: 0.5 },
  violet: { color: '#8a5cc8', rough: 0.5 },
  wood: { color: '#9b6a3c', rough: 0.8, procedural: { kind: 'wood', scale: 0.2, amount: 0.6, seed: 7 } },
  marble: { color: '#e8e4dc', rough: 0.3, procedural: { kind: 'marble', scale: 0.3, amount: 0.5, seed: 2 } },
  steel: { color: '#c9ced6', metal: 1, rough: 0.28 },
  gold: { color: '#e2b04a', metal: 1, rough: 0.22 },
  glass: { color: '#bfe6ff', rough: 0.05, alpha: 0.35 },
  glow: { color: '#fff1b0', emit: 2 },
  // (the things' own: not in the material row)
  hilt: { color: '#5a3a22', rough: 0.8 },
  bin: { color: '#4a5059', rough: 0.6, metal: 0.4 },
  graphite: { color: '#22242a', rough: 0.4 },
  origo: { color: '#ffa94d', rough: 0.4, emit: 0.4 },
};
const LOOKS = F.withRound(PALETTE); // (what the renderer gets: with the smooth models' materials)
const OWN = ['workbench', 'hilt', 'bin', 'graphite', 'origo'];
const MATS = Object.keys(PALETTE).filter((k) => !OWN.includes(k));
// Spider-Diorama, the bigger sibling: where the card and the viewer point to
const DIORAMA_URL = 'https://developers.reddit.com/apps/spider-diorama';
const SHAPE_KEYS = [['kocka', 'cube'], ['gomb', 'sphere'], ['henger', 'cylinder']];

// ---- state

const freshBench = () => G.workbench();
let bench = freshBench();
let locked = true; // the workbench itself: no paint, no blade, no wiping
let objs = []; // { mesh, foot, up, u, form? } (form: smooth, hollow or a frame, see form.js)
let hand = null; // what is in the hand: 'blade' | 'pencil' | 'curve' | 'wall' | 'frame' | { mat }
let sel = -1; // the model the gizmo is on
let face = null; // the face gizmo: { obj, fi }
let blade = null; // { at, n, u }
let mark = null; // the newest sketched solid's height handle: { obj, outline, n, h, mat }
let tune = null; // the ↕ of the model last made smooth, hollow or a frame: { obj, tool }
let textSpot = null; // where the letter was let go: { at, n }
let stroke = null; // a sketch being drawn: { pts, n, at, screen }
let origo = null; // null: at home (free flight) · { at }: a point · { obj }: a model's middle
let viewer = false;
const cam = { eye: [0, 2.3, 3.9], yaw: 0, pitch: 0 };
const undoStack = [];
const redoStack = [];

const lookAt = (T) => {
  const f = norm(sub(T, cam.eye));
  cam.yaw = Math.atan2(f[0], -f[2]);
  cam.pitch = Math.asin(Math.max(-1, Math.min(1, f[1])));
};
const fwd = () => [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch)];

/** Where the camera starts: the whole workbench, both of its sides, in sight between the buttons (a tall phone looks
 * down more steeply, and from further off). Needs the canvas' size: called from resize the first time. */
const startView = () => {
  const w = innerWidth;
  const h = innerHeight;
  const el = (w < h ? 58 : 40) * DEG;
  const at = [0, 0, 0.1];
  const dir = [0, Math.sin(el), Math.cos(el)];
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => [x * G.WORKBENCH.half, 0, z * G.WORKBENCH.half]));
  const box = { x0: 8, x1: w - 8, y0: 58, y1: h - (w < h ? 150 : 70) };
  let d = 2;
  for (; d < 14; d += 0.1) {
    cam.eye = add(at, mul(dir, d));
    lookAt(at);
    const c = camera();
    const fits = corners.every((p) => {
      const q = scr(c, p);
      return q && q.x + off.x >= box.x0 && q.x + off.x <= box.x1 && q.y + off.y >= box.y0 && q.y + off.y <= box.y1;
    });
    if (fits) break;
  }
};

// ---- the things on the workbench

const shift = (m, d) => G.mapPoints(m, (p) => add(p, d));
/** A mesh made lying along x, put down at `at` with its x along `u`. */
const lay = (m, at, u = X) => G.local(m, at, Y, u);

const HALF = G.WORKBENCH.half;
const SIDE = HALF - 0.32;
const build = {
  blade: () =>
    merge(
      shift(G.boxLocal(0.15, 0.035, 0.035, 'hilt'), [-0.24, 0, 0]),
      shift(G.boxLocal(0.025, 0.045, 0.1, 'gold'), [-0.155, 0, 0]),
      shift(G.boxLocal(0.42, 0.012, 0.05, 'steel'), [0.07, 0.012, 0]),
    ),
  kocka: () => G.boxLocal(0.26, 0.26, 0.26, 'white'),
  gomb: () => G.sphereLocal(0.14, 14, 9, 'white'),
  henger: () => G.cylinderLocal(0.12, 0.28, 16, 'white'),
  pencil: () => {
    // a hexagonal pencil lying along x: the body, the wood tip, the graphite point
    const along = (m) => G.mapPoints(m, (p) => [p[1], p[0] + 0.028, p[2]]);
    const flip = (m) => ({ ...m, faces: m.faces.map((f) => ({ ...f, v: [...f.v].reverse() })) });
    return merge(
      flip(along(shift(G.cylinderLocal(0.028, 0.3, 6, 'yellow'), [0, -0.2, 0]))),
      flip(along(shift(G.coneLocal(0.028, 0.06, 6, 'wood'), [0, 0.1, 0]))),
    );
  },
  origo: () => merge(G.cylinderLocal(0.012, 0.13, 6, 'steel'), shift(G.sphereLocal(0.055, 12, 8, 'origo'), [0, 0.12, 0])),
  bin: () => merge(G.cylinderLocal(0.17, 0.34, 12, 'bin'), shift(G.cylinderLocal(0.185, 0.03, 12, 'black'), [0, 0.34, 0])),
  lock: (open) =>
    merge(
      G.boxLocal(0.18, 0.14, 0.07, open ? 'green' : 'red'),
      ...[-0.055, 0.055].map((x) => shift(G.boxLocal(0.026, 0.08, 0.026, 'steel'), [x, 0.14 + (open ? 0.06 : 0), 0])),
      shift(G.boxLocal(0.136, 0.026, 0.026, 'steel'), [0, 0.22 + (open ? 0.06 : 0), 0]),
    ),
  curve: () => F.baked({ mesh: G.boxLocal(0.3, 0.3, 0.3, 'white'), foot: [0, 0, 0], up: Y, form: { curve: 1 } }),
  wall: () => {
    const m = G.boxLocal(0.26, 0.2, 0.26, 'white');
    m.faces[4].open = true; // (its top)
    return F.baked({ mesh: m, foot: [0, 0, 0], up: Y, form: { thick: 0.025 } });
  },
  frame: () => F.baked({ mesh: G.boxLocal(0.24, 0.24, 0.24, 'white'), foot: [0, 0, 0], up: Y, form: { frame: 0.03 } }),
  text: () => G.mapPoints(F.textAt('A', [0, 0, 0], Y, X, 'white'), (p) => mul(p, 0.75)),
  mat: (m) => G.boxLocal(0.2, 0.2, 0.2, m),
};

/** The things: kind, where they lie, their name (for the hover label and the toasts). */
const props = [];
{
  const left = [['blade', 'the blade: lay it on a model, ✂ cuts'], ['kocka', 'a cube'], ['gomb', 'a sphere'], ['henger', 'a cylinder'], ['pencil', 'the pencil: draw a closed shape, it becomes a solid'], ['origo', 'the origo: what the camera turns round']];
  left.forEach(([kind, name], i) => props.push({ kind, name, home: [-SIDE, 0, -1.45 + i * 0.56], u: Z }));
  const back = [
    ['curve', 'the pebble: tap a model, it gets smooth'],
    ['wall', 'the open box: tap a face, the model is hollow and open there'],
    ['frame', 'the frame: tap a model, its edges become beams'],
    ['text', 'the letter: write a text, it stands on the workbench'],
  ];
  back.forEach(([kind, name], i) => props.push({ kind, name, home: [-0.84 + i * 0.56, 0, -SIDE], u: X }));
  MATS.forEach((m, i) => props.push({ kind: 'mat', mat: m, name: m, home: [SIDE - 0.13 + (i % 2) * 0.27, 0, -1.75 + Math.floor(i / 2) * 0.3], u: X }));
  props.push({ kind: 'bin', name: 'the bin: put a model in it to throw it away', home: [SIDE, 0, 1.58], u: X });
  props.push({ kind: 'lock', name: 'the lock: open, the workbench takes paint and the blade', home: [0, 0, HALF - 0.12], u: X });
  for (const p of props) ((p.lift = 0), (p.mesh = null), (p.key = ''));
}
const propOf = (kind, m) => props.find((p) => p.kind === kind && (m === undefined || p.mat === m));
const FORMS = ['curve', 'wall', 'frame'];
const IN_HAND = ['blade', 'pencil', ...FORMS];
const held = (p) =>
  (IN_HAND.includes(p.kind) && hand === p.kind) || (p.kind === 'mat' && hand?.mat === p.mat);

/** Where a thing lies now: the origo may be out on the work, the others lie home (lifted while in the hand). */
const origoAt = () => {
  if (!origo) return null;
  if (origo.obj !== undefined) {
    const o = objs[origo.obj];
    if (!o) return null;
    const b = G.boundsOf(F.shownOf(o).mesh);
    return b.center;
  }
  return origo.at;
};
const propMesh = (p) => {
  let at = p.home;
  if (p.kind === 'origo' && origo) {
    const T = origoAt();
    if (T && origo.obj !== undefined) {
      // on top of its model (the camera turns round the model's middle)
      const top = Math.max(...F.shownOf(objs[origo.obj]).mesh.positions.map((q) => q[1]));
      at = [T[0], top + 0.01, T[2]];
    } else if (T) at = T;
  }
  const lift = p.lift;
  const key = `${at.map((c) => c.toFixed(4))}|${lift.toFixed(4)}|${p.kind === 'lock' ? locked : ''}`;
  if (p.key !== key) {
    const m = p.kind === 'mat' ? build.mat(p.mat) : p.kind === 'lock' ? build.lock(!locked) : build[p.kind]();
    p.mesh = lay(m, add(at, [0, lift, 0]), p.u);
    p.key = key;
  }
  return p.mesh;
};

// ---- the scene

let scene = bench;
let lastParts = []; // (merged again only when a part is a new mesh, or after a change in place)
const sceneNow = () => {
  const parts = [bench, ...objs.map((o) => F.shownOf(o).mesh), ...(viewer ? [] : props.map(propMesh))];
  if (parts.length !== lastParts.length || parts.some((m, i) => m !== lastParts[i])) {
    scene = merge(...parts);
    lastParts = parts;
  }
  return parts;
};
const rebuild = () => {
  lastParts = [];
  save();
  draw();
};

const snapshot = () => JSON.stringify({ objs, bench });
const restore = (s) => {
  const d = JSON.parse(s);
  objs = Array.isArray(d) ? d : d.objs ?? [];
  bench = d.bench ?? freshBench();
};
const pushUndo = () => {
  undoStack.push(snapshot());
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
};
const tidy = () => {
  sel = sel < objs.length ? sel : -1;
  face = face && face.obj < objs.length && face.fi < objs[face.obj].mesh.faces.length ? face : null;
  if (origo?.obj !== undefined && !objs[origo.obj]) origo = null;
  mark = null;
  tune = null;
};
const undo = () => {
  const s = undoStack.pop();
  if (!s) return toast('nothing to undo');
  redoStack.push(snapshot());
  restore(s);
  tidy();
  rebuild();
};
const redo = () => {
  const s = redoStack.pop();
  if (!s) return toast('nothing to redo');
  undoStack.push(snapshot());
  restore(s);
  tidy();
  rebuild();
};
/** Model k is gone: what pointed at it (or past it) follows. */
const removed = (k) => {
  if (sel === k) sel = -1;
  else if (sel > k) sel--;
  if (face?.obj === k) face = null;
  else if (face && face.obj > k) face.obj--;
  if (mark?.obj === k) mark = null;
  else if (mark && mark.obj > k) mark.obj--;
  if (tune?.obj === k) tune = null;
  else if (tune && tune.obj > k) tune.obj--;
  if (origo?.obj === k) (origo = null), toast('the origo’s model is gone: the origo went home (free flight)');
  else if (origo?.obj > k) origo.obj--;
};

// ---- saved as you go (this browser), and packed for /daily

const KEY = 'spider-daily-workbench';
let saveTimer = 0;
const save = () => {
  if (viewer) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, snapshot());
    } catch {
      /* (no storage here: it lives as long as the page) */
    }
  }, 500);
};
const load = () => {
  try {
    const s = localStorage.getItem(KEY);
    if (s) restore(s);
  } catch {
    objs = [];
  }
};
const r3 = (p) => p.map((c) => Math.round(c * 1000) / 1000);
const slim = (m) => ({ positions: m.positions.map(r3), faces: m.faces });
const benchChanged = () => JSON.stringify(slim(bench)) !== JSON.stringify(slim(freshBench()));
const pack = async () => {
  const data = JSON.stringify({ v: 2, app: 'spider-daily', objs: objs.map((o) => ({ ...o, mesh: slim(o.mesh) })), ...(benchChanged() ? { bench: slim(bench) } : {}) });
  const gz = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(gz).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};
const unpack = async (b64) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const d = JSON.parse(text);
  if (d.bench) bench = d.bench;
  return d.objs ?? [];
};

// ---- server

const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? `HTTP ${res.status}`);
  return data;
};

// ---- toast (enters a little slower than it goes: the CSS does it)

let toastTimer = 0;
const toast = (text, ms = 2600) => {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  t.classList.remove('out');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.add('out');
    toastTimer = setTimeout(() => (t.hidden = true), 140);
  }, ms);
};

// ---- the picture: a square canvas as big as the longer side, centred (the camera is square)

let gpu = null;
let size = 400;
let off = { x: 0, y: 0 };
const view = () => ({ dir: mul(fwd(), -1), up: [0, 1, 0] });
const FOV = 60 * DEG;
const fit = () => ({ center: add(cam.eye, fwd()), radius: 1, dist: 1, fov: FOV });
const camera = () => makeCamera(view(), scene, size, fit());
const resize = () => {
  const w = innerWidth;
  const h = innerHeight;
  size = Math.max(w, h);
  off = { x: (w - size) / 2, y: (h - size) / 2 };
  const c = $('view');
  Object.assign(c.style, { width: `${size}px`, height: `${size}px`, left: `${off.x}px`, top: `${off.y}px` });
  draw();
};
const local = (e) => ({ x: e.clientX - off.x, y: e.clientY - off.y });

// ---- rays on the scene (skipping some models)

const hitTri = (o, d, a, b, c) => {
  const e1 = sub(b, a);
  const e2 = sub(c, a);
  const h = cross(d, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-14) return null;
  const inv = 1 / det;
  const s = sub(o, a);
  const u = dot(s, h) * inv;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  const q = cross(s, e1);
  const v = dot(d, q) * inv;
  if (v < -1e-9 || u + v > 1 + 1e-9) return null;
  const t = dot(e2, q) * inv;
  return t > 1e-9 ? t : null;
};
/** The nearest surface along a ray: { obj (-1: the workbench), fi, point, normal (toward the ray's origin), t }. */
const rayScene = (o, d, skip = [], max = Infinity) => {
  d = norm(d);
  let best = null;
  const test = (m, k, src = null) => {
    const b = G.boundsOf(m);
    const oc = sub(b.center, o);
    const t0 = dot(oc, d);
    if (dot(oc, oc) - t0 * t0 > b.radius * b.radius * 1.0001 + 1e-12 || t0 + b.radius < 0) return;
    m.faces.forEach((f, fi) => {
      const pts = G.facePoints(m, f);
      for (const [a, bb, c] of triangulate(pts)) {
        const t = hitTri(o, d, pts[a], pts[bb], pts[c]);
        if (t !== null && t <= max && (!best || t < best.t)) {
          let n = G.faceNormalOf(m, f);
          if (dot(n, d) > 0) n = mul(n, -1);
          best = { obj: k, fi: src ? src[fi] : fi, point: add(o, mul(d, t)), normal: n, t, outward: G.faceNormalOf(m, f) };
        }
      }
    });
  };
  if (!skip.includes(-1)) test(bench, -1);
  objs.forEach((ob, k) => {
    if (skip.includes(k)) return;
    const s = F.shownOf(ob);
    test(s.mesh, k, s.src);
  });
  // (a beam or a rim comes from no one face: the shape's face nearest to that point)
  if (best && best.obj >= 0 && best.fi < 0) best.fi = G.nearestFace(objs[best.obj].mesh, best.point);
  return best;
};
const rayAt = (p) => ray(camera(), p.x, p.y);
const hitAt = (p, skip = []) => {
  const r = rayAt(p);
  return rayScene(r.origin, r.dir, skip);
};

// ---- the gg gizmo

const reachPx = (e) => (e?.pointerType === 'mouse' ? 22 : 36);
const scr = (c, p) => {
  const q = project(c, p);
  return q.depth > 1e-4 ? { x: q.x, y: q.y } : null; // (behind the eye: not on the screen)
};

/** How big the gizmo is on the model: R round the foot, the top circle's middle and radius. */
const ggShape = (c, o) => {
  let h = 0;
  let wide = 0;
  for (const p of o.mesh.positions) {
    const d = sub(p, o.foot);
    const up = dot(d, o.up);
    h = Math.max(h, up);
    wide = Math.max(wide, len(sub(d, mul(o.up, up))));
  }
  const minR = 46 / Math.max(1e-6, pxAt(c, o.foot));
  const r = Math.max(wide * 1.25, h * 0.3, minR);
  const rt = Math.min(r * 0.3, Math.max(h * 0.35, minR * 0.35));
  return { r, h, rt, top: add(o.foot, mul(o.up, h + rt * 1.8)) };
};
const pxAt = (c, p) => {
  const depth = Math.abs(dot(sub(p, c.eye), c.f));
  return c.k / Math.max(1e-6, depth);
};
const axisOf = (o, k) => {
  const w = cross(o.up, o.u);
  return [o.u, w, mul(o.u, -1), mul(w, -1)][k % 4];
};

/** The gizmo's handles on the screen and its lines (3Draft marks). */
const ggHandles = (c, o) => {
  const s = ggShape(c, o);
  const hs = [];
  const lines = { ink: [], dash: [] };
  const w = cross(o.up, o.u);
  const at = (r, t, ctr) => add(ctr, add(mul(o.u, r * Math.cos(t)), mul(w, r * Math.sin(t))));
  const ring = Array.from({ length: 49 }, (_, k) => at(s.r, (k / 48) * Math.PI * 2, o.foot));
  lines.ink.push(ring);
  const ringScr = ring.map((p) => ((q) => q && { ...q, w: p })(scr(c, p))).filter(Boolean);
  const push = (kind, k, p) => {
    const q = scr(c, p);
    if (q) hs.push({ kind, k, x: q.x, y: q.y });
  };
  push('dot', 0, o.foot);
  lines.ink.push(Array.from({ length: 13 }, (_, k) => at(s.r * 0.08, (k / 12) * Math.PI * 2, o.foot)));
  for (let k = 0; k < 4; k++) {
    const a = axisOf(o, k);
    const sd = cross(o.up, a);
    const tip = add(o.foot, mul(a, s.r * 1.6));
    const back = sub(tip, mul(a, s.r * 0.18));
    lines.ink.push([add(o.foot, mul(a, s.r * 1.1)), tip], [add(back, mul(sd, s.r * 0.1)), tip, sub(back, mul(sd, s.r * 0.1))]);
    push('arrow', k, add(o.foot, mul(a, s.r * 1.4)));
    // the top circle's lean arrows
    const tt = add(s.top, mul(a, s.rt * 1.9));
    const tb = sub(tt, mul(a, s.rt * 0.3));
    lines.ink.push([add(s.top, mul(a, s.rt * 1.15)), tt], [add(tb, mul(sd, s.rt * 0.18)), tt, sub(tb, mul(sd, s.rt * 0.18))]);
    push('lean', k, add(s.top, mul(a, s.rt * 1.7)));
  }
  lines.ink.push(Array.from({ length: 25 }, (_, k) => at(s.rt, (k / 24) * Math.PI * 2, s.top)));
  lines.dash.push([add(o.foot, mul(o.up, s.r * 0.12)), sub(s.top, mul(o.up, s.rt))]);
  // the copy handle: on the ring's diagonal, a little out (throwing away: into the bin)
  push('dup', 0, at(s.r * 1.3, Math.PI / 4, o.foot));
  // ▼ ▲ on the screen, up from the top circle, past its farthest lean arrow
  const T = scr(c, s.top);
  const U = scr(c, add(s.top, mul(o.up, s.rt * 0.05)));
  if (T && U) {
    let [sx, sy] = [U.x - T.x, U.y - T.y];
    const l = Math.hypot(sx, sy);
    [sx, sy] = l > 1e-9 ? [sx / l, sy / l] : [0, -1];
    let far = 22;
    for (const h of hs) if (h.kind === 'lean') far = Math.max(far, Math.hypot(h.x - T.x, h.y - T.y) + 12);
    hs.push({ kind: 'size', k: -1, x: T.x + sx * (far + 26), y: T.y + sy * (far + 26) });
    hs.push({ kind: 'size', k: 1, x: T.x + sx * (far + 64), y: T.y + sy * (far + 64) });
  }
  return { hs, lines, ringScr };
};

/** The face gizmo's handles: the push arrow, the size knob, the copy-onto. */
const faceHandles = (c, f) => {
  const o = objs[f.obj];
  const fc = o.mesh.faces[f.fi];
  const pts = G.facePoints(o.mesh, fc);
  const C = G.centroid(pts);
  const N = G.faceNormalOf(o.mesh, fc);
  const L = 70 / Math.max(1e-6, pxAt(c, C));
  const hs = [];
  const lines = { ink: [[...pts, pts[0]]], dash: [] };
  const push = (kind, k, p) => {
    const q = scr(c, p);
    if (q) hs.push({ kind, k, x: q.x, y: q.y });
  };
  const tip = add(C, mul(N, L));
  const side = perp(N, sub(pts[0], C));
  lines.ink.push([C, tip], [add(sub(tip, mul(N, L * 0.2)), mul(side, L * 0.1)), tip, sub(sub(tip, mul(N, L * 0.2)), mul(side, L * 0.1))]);
  push('push', 0, tip);
  // the size knob: just out of the face's first corner
  const corner = add(C, mul(sub(pts[0], C), 1.08));
  push('fsize', 0, corner);
  lines.dash.push([C, corner]);
  // copy onto: beside the middle, across the face
  const across = cross(N, side);
  push('fdup', 0, add(C, mul(across, L * 0.55)));
  return { hs, lines, C, N };
};

/** The blade's handles: its ring (turn), its dot (slide), its cut button. */
const bladeHandles = (c, b) => {
  const L = Math.max(0.35, Math.min(1.4, 160 / Math.max(1e-6, pxAt(c, b.at))));
  const w = cross(b.u, b.n);
  const R = L * 0.32;
  const at = (t) => add(b.at, add(mul(b.u, R * Math.cos(t)), mul(w, R * Math.sin(t))));
  const kat = G.katanaLines(b.at, b.n, b.u, L);
  const hs = [];
  const push = (kind, k, p) => {
    const q = scr(c, p);
    if (q) hs.push({ kind, k, x: q.x, y: q.y });
  };
  push('bdot', 0, b.at);
  push('cut', 0, add(b.at, add(mul(b.n, L * 0.28), mul(b.u, L * 0.25))));
  const ring = Array.from({ length: 41 }, (_, k) => at((k / 40) * Math.PI * 2));
  return { hs, ring, ringScr: ring.map((p) => scr(c, p)).filter(Boolean), kat, L };
};

/** The sketched solid's height handle: from its outline's middle up its normal, past its top. */
const markHandle = (c, m) => {
  const C = G.centroid(m.outline);
  const top = add(C, mul(m.n, m.h));
  const knob = add(top, mul(m.n, 50 / Math.max(1e-6, pxAt(c, top))));
  const q = scr(c, knob);
  return { C, knob, hs: q ? [{ kind: 'height', k: 0, x: q.x, y: q.y }] : [] };
};

/** The ↕ over the model last made smooth, hollow or a frame: how smooth, how thick. */
const tuneHandle = (c, o) => {
  let h = 0;
  for (const p of o.mesh.positions) h = Math.max(h, dot(sub(p, o.foot), o.up));
  const top = add(o.foot, mul(o.up, h));
  const q = scr(c, add(top, mul(o.up, 50 / Math.max(1e-6, pxAt(c, top)))));
  return q ? [{ kind: 'tune', k: 0, x: q.x, y: q.y }] : [];
};

// ---- moving a model about: rotating, sizing, putting it down on a surface

const applyTo = (o, fn) => (o.mesh = G.mapPoints(o.mesh, fn));
/** Model `k`, as it was (orig, standing at f0 with up n0 and axis u0), put down at `at`, dropped onto what is under it. */
const placeAt = (k, orig, at) => {
  const o = objs[k];
  const b = G.boundsOf(orig.mesh);
  const probe = Math.max(0.05, b.radius * 2.5);
  const hit = rayScene(add(at, mul(orig.up, probe)), mul(orig.up, -1), [k], probe * 2);
  let f = at;
  let n = orig.up;
  if (hit && dot(hit.outward, orig.up) > 0.05) ((f = hit.point), (n = hit.outward));
  const tb = G.turnBetween(orig.up, n);
  o.mesh = G.mapPoints(orig.mesh, (p) => {
    let q = sub(p, orig.foot);
    if (tb) q = turn(q, tb.axis, tb.ang);
    return add(f, q);
  });
  o.foot = f;
  o.up = n;
  o.u = perp(n, tb ? turn(orig.u, tb.axis, tb.ang) : orig.u);
};
const copyModel = (k) => {
  objs.push(JSON.parse(JSON.stringify(objs[k])));
  return objs.length - 1;
};
/** The size of a model across its up (for a copy beside it). */
const wideOf = (o) => Math.max(...o.mesh.positions.map((p) => {
  const d = sub(p, o.foot);
  return len(sub(d, mul(o.up, dot(d, o.up))));
}));

/** Every handle on the screen now, for picking. */
const handlesNow = (c) => {
  const out = [];
  // (a thing in the hand: only its own handles; the gizmo waits until the hand is empty again)
  if (sel >= 0 && objs[sel] && !face && !hand) {
    const g = ggHandles(c, objs[sel]);
    out.push(...g.hs);
    out.ring = g.ringScr;
  }
  if (face && objs[face.obj] && !hand) out.push(...faceHandles(c, face).hs);
  if (blade && hand === 'blade') {
    const b = bladeHandles(c, blade);
    out.push(...b.hs);
    out.bring = b.ringScr;
  }
  if (mark && objs[mark.obj]) out.push(...markHandle(c, mark).hs);
  if (tune && objs[tune.obj]) out.push(...tuneHandle(c, objs[tune.obj]));
  return out;
};
const segDist = (p, a, b) => G.segDist([p.x, p.y], [a.x, a.y], [b.x, b.y]);
const pickHandle = (p, e) => {
  const c = camera();
  const hs = handlesNow(c);
  const reach = reachPx(e);
  let best = null;
  let bd = reach;
  for (const h of hs) {
    const d = Math.hypot(p.x - h.x, p.y - h.y) - (h.kind === 'size' ? 4 : 0);
    if (d < bd) ((bd = d), (best = h));
  }
  if (!best) {
    // the gizmo's ring, but not where it runs behind its model (there the finger means the model: carrying it)
    const hit = hs.ring ? hitAt(p) : null;
    const hidden = (q) => hit && hit.obj === sel && hit.t < len(sub(q.w, c.eye)) - 1e-3;
    for (const [ring, kind] of [[hs.ring, 'ring'], [hs.bring, 'bring']])
      if (ring) for (let i = 1; i < ring.length; i++) if (segDist(p, ring[i - 1], ring[i]) < reach * 0.6 && !(kind === 'ring' && hidden(ring[i]))) return { kind, k: 0 };
  }
  return best;
};

// ---- the things: which one is under the finger (a near miss on the screen counts too)

const rayMesh = (m, o, d) => {
  const b = G.boundsOf(m);
  const oc = sub(b.center, o);
  const t0 = dot(oc, d);
  if (dot(oc, oc) - t0 * t0 > b.radius * b.radius * 1.0001 + 1e-12 || t0 + b.radius < 0) return null;
  let best = null;
  for (const f of m.faces) {
    const pts = G.facePoints(m, f);
    for (const [a, bb, c] of triangulate(pts)) {
      const t = hitTri(o, d, pts[a], pts[bb], pts[c]);
      if (t !== null && (best === null || t < best)) best = t;
    }
  }
  return best;
};
const propCentre = (pr) => G.boundsOf(propMesh(pr)).center;
/** The thing exactly under the finger (nothing in front of it), or null. */
const propUnder = (p) => {
  const r = rayAt(p);
  const d = norm(r.dir);
  let best = null;
  for (const pr of props) {
    const t = rayMesh(propMesh(pr), r.origin, d);
    if (t !== null && (!best || t < best.t)) best = { pr, t };
  }
  const sh = best && rayScene(r.origin, d);
  return best && (!sh || best.t <= sh.t + 1e-6) ? best.pr : null;
};
const propAt = (p, e, only = null) => {
  if (viewer) return null;
  const r = rayAt(p);
  const d = norm(r.dir);
  let best = null;
  for (const pr of only ? [only] : props) {
    const t = rayMesh(propMesh(pr), r.origin, d);
    if (t !== null && (!best || t < best.t)) best = { pr, t };
  }
  const sh = rayScene(r.origin, d);
  if (best && (!sh || best.t <= sh.t + 1e-6)) return best.pr;
  if (sh && sh.obj >= 0) return null; // (a model in front: it is the model)
  const c = camera();
  const reach = e?.pointerType === 'mouse' ? 14 : 26;
  let near = null;
  let nd = reach;
  for (const pr of only ? [only] : props) {
    const q = scr(c, propCentre(pr));
    if (!q) continue;
    const dd = Math.hypot(q.x - p.x, q.y - p.y);
    if (dd < nd) ((nd = dd), (near = pr));
  }
  return near;
};
const overBin = (p, e) => !!propAt(p, e, propOf('bin'));

// ---- the hand: what is in it

const setHand = (h, quiet = false) => {
  const same = h && hand && (h === hand || (h.mat && h.mat === hand.mat));
  hand = same ? null : h;
  mark = null; // (the sketch's height knob goes with the pencil)
  tune = null;
  stroke = null;
  if (hand !== 'blade') blade = null;
  if (hand && hand !== 'pencil') face = null;
  if (!quiet) {
    if (!hand) toast(same ? 'put down' : 'empty hand');
    else if (hand === 'blade') toast('the blade in the hand: tap a model where it should lie, then ✂');
    else if (hand === 'pencil') toast('the pencil in the hand: draw a closed shape on a surface');
    else if (hand === 'curve') toast('the pebble in the hand: tap a model, it gets smooth (again: as it was)');
    else if (hand === 'wall') toast('the open box in the hand: tap a face, the model is hollow and open there');
    else if (hand === 'frame') toast('the frame in the hand: tap a model, its edges become beams (again: as it was)');
    else toast(`${hand.mat} in the hand: tap a face (twice: the whole model)`);
  }
  loop();
  draw();
};

/** A copy of one of the shapes: on the origo's point or model, else in the middle of the workbench, with the gizmo. */
const spawnAt = (kind, at, n, u) => {
  objs.push({ mesh: G.shapeAt(kind, at, n, u, 'white'), foot: at, up: n, u: perp(n, u) });
  return objs.length - 1;
};
const camAcross = () => norm(cross(fwd(), Y));
const spawn = (kind) => {
  const T = origoAt() ?? [0, 0, 0];
  const hit = rayScene(add(T, [0, 4, 0]), [0, -1, 0]);
  const at = hit ? hit.point : [T[0], 0, T[2]];
  pushUndo();
  sel = spawnAt(kind, at, Y, camAcross());
  face = null;
  if (hand) setHand(null, true);
  toast(`a ${G.SHAPES[kind].name}: the gizmo is on it`);
  rebuild();
};

/** A text: where the letter was let go, else as a shape goes (on the origo's point or model, or in the middle). */
const write = (text) => {
  const spot = textSpot;
  textSpot = null;
  const T = origoAt() ?? [0, 0, 0];
  const hit = spot ? null : rayScene(add(T, [0, 4, 0]), [0, -1, 0]);
  const at = spot?.at ?? hit?.point ?? [T[0], 0, T[2]];
  const n = spot?.n ?? Y;
  const u = perp(n, camAcross());
  const mesh = F.textAt(text, at, n, u, 'white');
  if (!mesh) return toast('write something after /text (letters, numbers, . , : ! ? - + /)');
  pushUndo();
  objs.push({ mesh, foot: at, up: n, u });
  sel = objs.length - 1;
  face = null;
  if (hand) setHand(null, true);
  toast('a text: the gizmo is on it');
  rebuild();
};

/** The pebble, the open box or the frame on model k (the open box: on its face fi). */
const FORM_SAID = {
  curve: ['smooth: ↕ sets how much (tap again: as it was)', 'as it was: its edges are back'],
  wall: ['hollow, open there: ↕ sets the walls; tap another face to open it, an opening to close it', 'closed: solid again'],
  frame: ['a frame: ↕ sets the beams (tap again: as it was)', 'as it was: its faces are back'],
};
const formTap = (tool, k, fi) => {
  const o = objs[k];
  const made = tool === 'curve' ? F.toggleCurve(o) : tool === 'frame' ? F.toggleFrame(o) : F.toggleOpen(o, fi);
  if (!made) return toast('its last face stays');
  pushUndo();
  objs[k] = { ...o, ...made };
  const on = made.form[F.FORM_KEY[tool]] > 0;
  tune = on ? { obj: k, tool } : null;
  toast(FORM_SAID[tool][on ? 0 : 1], 3600);
  rebuild();
};
/** The open face of a hollow model under the finger, in front of what is seen through it: { obj, fi }, or null. */
const openingAt = (p, hit) => {
  const r = rayAt(p);
  const d = norm(r.dir);
  let best = null;
  objs.forEach((o, k) => {
    if (!(o.form?.thick > 0)) return;
    o.mesh.faces.forEach((f, fi) => {
      if (!f.open || dot(G.faceNormalOf(o.mesh, f), d) >= 0) return;
      const t = rayMesh({ positions: G.facePoints(o.mesh, f), faces: [{ v: f.v.map((_, i) => i) }] }, r.origin, d);
      if (t !== null && (!hit || t < hit.t) && (!best || t < best.t)) best = { obj: k, fi, t };
    });
  });
  return best;
};

const placeOrigo = (hit) => {
  origo = hit.obj >= 0 ? { obj: hit.obj } : { at: hit.point };
  aimAt(origoAt());
  toast(hit.obj >= 0 ? 'the camera turns round this model now' : 'the camera turns round this point now');
};
const origoHome = (quiet) => {
  origo = null;
  if (!quiet) toast('the origo is home: free flight');
  draw();
};

const wipe = () => {
  if (!objs.length) return toast('the workbench is clean already');
  pushUndo();
  objs = [];
  sel = -1;
  face = null;
  blade = null;
  mark = null;
  tune = null;
  if (origo?.obj !== undefined) origo = null;
  toast('wiped clean (↶ brings it back)');
  rebuild();
};

const propTap = (pr) => {
  switch (pr.kind) {
    case 'kocka':
    case 'gomb':
    case 'henger':
      return spawn(pr.kind);
    case 'blade':
    case 'pencil':
    case 'curve':
    case 'wall':
    case 'frame':
      return setHand(pr.kind);
    case 'text':
      textSpot = null;
      return openCmd('/text ');
    case 'mat':
      return setHand({ mat: pr.mat });
    case 'origo':
      if (!origo) return placeOrigo({ obj: -1, point: [0, 0, 0] });
      return origoHome();
    case 'bin':
      if (locked) return toast('put a model into the bin to throw it away (opened, the lock lets the bin wipe the workbench clean)');
      return wipe();
    case 'lock':
      locked = !locked;
      toast(locked ? 'locked: the workbench stays as it is' : 'open: the workbench takes paint and the blade, the bin wipes it clean (it never moves)');
      return draw();
  }
};

// ---- input: a handle drag, a thing picked up, a stroke, or the view; a tap acts

const pointers = new Map();
let gest = null; // { kind, ... }
let lastTap = { t: 0, obj: null };
let binHot = false;
let ghost = null; // what a carried thing looks like under the finger: { x, y, text, swatch }

const along = (c, from, dirW, p0, p) => {
  const s0 = scr(c, from);
  const s1 = scr(c, add(from, mul(dirW, 0.01)));
  if (!s0 || !s1) return 0;
  const sd = [(s1.x - s0.x) / 0.01, (s1.y - s0.y) / 0.01];
  const l2 = sd[0] ** 2 + sd[1] ** 2;
  return l2 < 1e-9 ? 0 : ((p.x - p0.x) * sd[0] + (p.y - p0.y) * sd[1]) / l2;
};

const onDown = (e) => {
  if (e.button === 2) return;
  $('view').setPointerCapture(e.pointerId);
  const p = local(e);
  pointers.set(e.pointerId, p);
  hover(null);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    if (gest?.kind === 'gg' && gest.carry) ((objs[gest.k] = gest.orig), undoStack.pop());
    gest = { kind: 'two', d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    stroke = null;
    return draw();
  }
  if (pointers.size > 2) return;
  spin = false;
  if (viewer) {
    gest = { kind: 'view', p0: p, moved: false, pivot: null, e };
    return;
  }
  const h = pickHandle(p, e);
  // (a finger right on a thing means the thing, unless it is right on the handle too: on a phone the gizmo reaches over them)
  const on = h && propUnder(p);
  if (h && !(on && !(Math.hypot(p.x - h.x, p.y - h.y) < 14))) return startHandle(h, p, e);
  const pr = on || propAt(p, e);
  if (pr) {
    gest = { kind: 'prop', pr, p0: p, moved: false, e };
    return;
  }
  const hit = hitAt(p);
  if (hand?.mat && hit) return paintStart(p, e);
  if (hand === 'pencil' && hit) {
    stroke = { pts: [hit.point], n: hit.outward, at: hit.point, obj: hit.obj, screen: [p] };
    gest = { kind: 'stroke' };
    return;
  }
  if (!hand && hit && hit.obj >= 0 && hit.obj === sel && !face) {
    // the model under the gizmo: carried along the surfaces (into the bin, too)
    pushUndo();
    const o = objs[sel];
    gest = { kind: 'gg', h: { kind: 'dot', k: 0 }, p0: p, moved: false, k: sel, orig: JSON.parse(JSON.stringify(o)), s: ggShape(camera(), o), carry: true, e };
    return;
  }
  gest = { kind: 'view', p0: p, moved: false, pivot: hit?.point ?? null, e };
};

const startHandle = (h, p, e) => {
  const c = camera();
  pushUndo();
  let k = sel;
  if (h.kind === 'dup') {
    k = copyModel(sel);
    sel = k;
    rebuild();
  }
  if (['dot', 'arrow', 'ring', 'size', 'lean', 'dup'].includes(h.kind)) {
    const o = objs[k];
    gest = { kind: 'gg', h, p0: p, moved: false, k, orig: JSON.parse(JSON.stringify(o)), s: ggShape(c, o), e };
  } else if (['push', 'fsize', 'fdup'].includes(h.kind)) {
    const o = objs[face.obj];
    gest = { kind: 'face', h, p0: p, moved: false, orig: JSON.parse(JSON.stringify(o)), ex: null };
  } else if (['bdot', 'bring', 'cut'].includes(h.kind)) {
    gest = { kind: 'blade', h, p0: p, moved: false, orig: { ...blade } };
    undoStack.pop(); // (moving the blade changes no model)
  } else if (h.kind === 'height') {
    gest = { kind: 'height', p0: p, moved: false, h0: mark.h };
  } else if (h.kind === 'tune') {
    gest = { kind: 'tune', p0: p, moved: false, form0: objs[tune.obj].form };
  }
  draw();
};

const onMove = (e) => {
  if (!pointers.has(e.pointerId)) {
    if (e.pointerType === 'mouse' && !viewer) hover(propAt(local(e), e), e);
    return;
  }
  const p = local(e);
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, p);
  if (!gest) return;
  const c = camera();
  if (gest.kind === 'two' && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const T = target();
    if (T) {
      dolly(T, Math.exp(-(d - gest.d) * 0.006));
      orbit(T, (m.x - gest.m.x) * 0.006, (m.y - gest.m.y) * 0.006);
    } else {
      const f = fwd();
      cam.eye = add(cam.eye, mul(f, (d - gest.d) * 0.01));
      const r = norm(cross(f, [0, 1, 0]));
      cam.eye = add(cam.eye, add(mul(r, -(m.x - gest.m.x) * 0.004), mul([0, 1, 0], (m.y - gest.m.y) * 0.004)));
    }
    gest.d = d;
    gest.m = m;
    return draw();
  }
  if (Math.hypot(p.x - (gest.p0?.x ?? p.x), p.y - (gest.p0?.y ?? p.y)) > 6) gest.moved = true;
  if (gest.kind === 'stroke' && stroke) {
    const r = rayAt(p);
    const den = dot(r.dir, stroke.n);
    if (Math.abs(den) > 1e-6) {
      const t = dot(sub(stroke.at, r.origin), stroke.n) / den;
      if (t > 0) {
        const q = add(r.origin, mul(r.dir, t));
        const last = stroke.screen[stroke.screen.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) > 3) (stroke.pts.push(q), stroke.screen.push(p));
      }
    }
    return draw();
  }
  if (gest.kind === 'view') {
    if (!gest.moved) return;
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    const k = 0.006;
    const T = target();
    if (T) orbit(T, dx * k, dy * k);
    else if (gest.pivot) {
      // orbit round the point the drag began on
      const P = gest.pivot;
      let v = sub(cam.eye, P);
      v = turn(v, [0, 1, 0], -dx * k);
      const f0 = fwd();
      const r = norm(cross(f0, [0, 1, 0]));
      const np = Math.max(-1.45, Math.min(1.45, cam.pitch - dy * k));
      v = turn(v, r, -(np - cam.pitch) * -1);
      cam.eye = add(P, v);
      cam.yaw += dx * k;
      cam.pitch = np;
    } else {
      cam.yaw += dx * k;
      cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch - dy * k));
    }
    return draw();
  }
  if (gest.kind === 'prop') return propDrag(p);
  if (gest.kind === 'paint') return paintOver(p);
  if (gest.kind === 'gg') {
    if (gest.carry && !gest.moved) return;
    ggDrag(c, p);
    if (['dot', 'dup'].includes(gest.h.kind)) binHot = overBin(p, gest.e);
    return;
  }
  if (gest.kind === 'face') return faceDrag(c, p);
  if (gest.kind === 'blade') return bladeDrag(c, p);
  if (gest.kind === 'tune') {
    if (!gest.moved) return;
    objs[tune.obj].form = F.tuned(gest.form0, tune.tool, Math.exp(-(p.y - gest.p0.y) / 90));
    return rebuild();
  }
  if (gest.kind === 'height') {
    const d = along(c, add(G.centroid(mark.outline), mul(mark.n, mark.h)), mark.n, gest.p0, p);
    mark.h = Math.max(0.01, gest.h0 + d);
    objs[mark.obj].mesh = G.outlineSolid(mark.outline, mark.n, mark.h, mark.mat);
    rebuild();
  }
};

const GHOST = { curve: '●', wall: '⊔', frame: '▦', text: 'A' };
/** A thing carried off the workbench's side: a shape comes along as its copy, the origo as itself, the rest as a ghost. */
const propDrag = (p) => {
  const g = gest;
  if (!g.moved) return;
  const pr = g.pr;
  const sx = p.x + off.x;
  const sy = p.y + off.y;
  if (['kocka', 'gomb', 'henger'].includes(pr.kind)) {
    if (g.k === undefined) {
      const hit = hitAt(p);
      if (!hit) return;
      pushUndo();
      g.k = spawnAt(pr.kind, hit.point, hit.outward, camAcross());
      g.orig = JSON.parse(JSON.stringify(objs[g.k]));
      sel = g.k;
      face = null;
      if (hand) setHand(null, true);
    } else {
      const hit = hitAt(p, [g.k]);
      if (hit) placeAt(g.k, g.orig, hit.point);
    }
    binHot = overBin(p, g.e);
    return rebuild();
  }
  if (pr.kind === 'origo') {
    const hit = hitAt(p);
    origo = hit ? (hit.obj >= 0 ? { obj: hit.obj } : { at: hit.point }) : null;
    return draw();
  }
  if (pr.kind === 'mat') {
    if (hand?.mat !== pr.mat) setHand({ mat: pr.mat }, true);
    return paintStart(p, g.e, true);
  }
  if (pr.kind === 'blade') ghost = { x: sx, y: sy, text: '⚔' };
  else if (pr.kind === 'pencil') ghost = { x: sx, y: sy, text: '✎' };
  else if (GHOST[pr.kind]) ghost = { x: sx, y: sy, text: GHOST[pr.kind] };
  draw();
};

const ggDrag = (c, p) => {
  const g = gest;
  const o0 = g.orig;
  const o = objs[g.k];
  switch (g.h.kind) {
    case 'arrow': {
      const a = axisOf(o0, g.h.k);
      placeAt(g.k, o0, add(o0.foot, mul(a, along(c, o0.foot, a, g.p0, p))));
      break;
    }
    case 'dot':
    case 'dup': {
      const hit = hitAt(p, [g.k]);
      if (hit) placeAt(g.k, o0, hit.point);
      break;
    }
    case 'ring': {
      const s0 = scr(c, o0.foot);
      if (!s0) break;
      let da = Math.atan2(p.y - s0.y, p.x - s0.x) - Math.atan2(g.p0.y - s0.y, g.p0.x - s0.x);
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      const facing = dot(o0.up, sub(c.eye, o0.foot)) >= 0 ? 1 : -1;
      const ang = Math.round((-da * facing) / (15 * DEG)) * 15 * DEG;
      o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, turn(sub(q, o0.foot), o0.up, ang)));
      o.u = turn(o0.u, o0.up, ang);
      break;
    }
    case 'size': {
      if (!g.moved) break;
      const k = Math.exp(-(p.y - g.p0.y) / 140);
      o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, mul(sub(q, o0.foot), k)));
      if (o0.form) o.form = F.sizedForm(o0.form, k);
      break;
    }
    case 'lean': {
      if (!g.moved) break;
      const a = axisOf(o0, g.h.k);
      const ang = Math.max(-1.5, Math.min(1.5, along(c, g.s.top, a, g.p0, p) / (g.s.r * 2)));
      const ax = norm(cross(o0.up, a));
      o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, turn(sub(q, o0.foot), ax, ang)));
      break;
    }
  }
  rebuild();
};

const faceDrag = (c, p) => {
  const g = gest;
  const o = objs[face.obj];
  const fc0 = g.orig.mesh.faces[face.fi];
  const N = G.faceNormalOf(g.orig.mesh, fc0);
  if (g.h.kind === 'push') {
    if (!g.ex) g.ex = G.extrudeFace(g.orig.mesh, face.fi);
    const C = G.centroid(G.facePoints(g.orig.mesh, fc0));
    const d = along(c, C, N, g.p0, p);
    const m = G.cloneMesh(g.ex.mesh);
    g.ex.ring.forEach((i, k) => (m.positions[i] = add(g.ex.base[k], mul(N, d))));
    o.mesh = m;
    g.d = d;
    rebuild();
  } else if (g.h.kind === 'fsize') {
    const ptsI = fc0.v;
    const C = G.centroid(ptsI.map((i) => g.orig.mesh.positions[i]));
    const s0 = scr(c, C);
    if (!s0) return;
    const k = Math.max(0.05, Math.hypot(p.x - s0.x, p.y - s0.y) / Math.max(1, Math.hypot(g.p0.x - s0.x, g.p0.y - s0.y)));
    const m = G.cloneMesh(g.orig.mesh);
    for (const i of ptsI) m.positions[i] = add(C, mul(sub(g.orig.mesh.positions[i], C), k));
    o.mesh = m;
    rebuild();
  }
};

const bladeDrag = (c, p) => {
  const g = gest;
  if (g.h.kind === 'bdot') {
    const hit = hitAt(p);
    if (hit) blade = { at: hit.point, n: hit.outward, u: perp(hit.outward, g.orig.u) };
  } else if (g.h.kind === 'bring') {
    const s0 = scr(c, g.orig.at);
    if (!s0) return;
    let da = Math.atan2(p.y - s0.y, p.x - s0.x) - Math.atan2(g.p0.y - s0.y, g.p0.x - s0.x);
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const facing = dot(g.orig.n, sub(c.eye, g.orig.at)) >= 0 ? 1 : -1;
    const ang = Math.round((-da * facing) / (15 * DEG)) * 15 * DEG;
    blade = { ...g.orig, u: turn(g.orig.u, g.orig.n, ang) };
  }
  draw();
};

const onUp = (e) => {
  if (!pointers.has(e.pointerId)) return;
  const p = local(e);
  pointers.delete(e.pointerId);
  const g = gest;
  if (pointers.size > 0) {
    if (g?.kind === 'two') gest = null;
    return;
  }
  gest = null;
  binHot = false;
  ghost = null;
  if (!g) return draw();
  if (g.kind === 'stroke') return endStroke();
  if (g.kind === 'view') {
    if (!g.moved && !viewer) tap(p, g.e);
    return;
  }
  if (g.kind === 'prop') return propUp(g, p);
  if (g.kind === 'paint') return paintEnd(g, p);
  if (g.kind === 'blade' && g.h.kind === 'bdot' && g.moved && propAt(p, g.e, propOf('blade'))) {
    // the blade carried back onto its place: put down
    setHand(null);
    return;
  }
  if (g.kind === 'gg' && !g.moved && (g.carry || g.h.kind === 'dot')) {
    // a tap on the model under the gizmo (or on the dot in its middle): its face
    undoStack.pop();
    return tap(p, g.e);
  }
  if (g.kind === 'gg' && g.moved && ['dot', 'dup'].includes(g.h.kind) && overBin(p, g.e)) return throwAway(g.k);
  if (g.kind === 'gg' && !g.moved) {
    // a click on a handle: one step
    const o0 = g.orig;
    const o = objs[g.k];
    if (g.h.kind === 'size') {
      const k = g.h.k > 0 ? 1.1 : 1 / 1.1;
      o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, mul(sub(q, o0.foot), k)));
      if (o0.form) o.form = F.sizedForm(o0.form, k);
    } else if (g.h.kind === 'lean') {
      const a = axisOf(o0, g.h.k);
      const ax = norm(cross(o0.up, a));
      o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, turn(sub(q, o0.foot), ax, 5 * DEG)));
    } else if (g.h.kind === 'dup') {
      // a tap: the copy goes beside it on the surface
      placeAt(g.k, o0, add(o0.foot, mul(o0.u, Math.max(0.05, wideOf(o0) * 2.4))));
      toast('a copy beside it: the gizmo is on the copy');
    } else undoStack.pop();
    rebuild();
    return;
  }
  if (g.kind === 'face') {
    if (g.h.kind === 'push' && (!g.moved || Math.abs(g.d ?? 0) < 1e-3)) {
      objs[face.obj] = g.orig;
      undoStack.pop();
      if (!g.moved) toast('drag the arrow out (or in) to push the face');
    } else if (g.h.kind === 'fsize' && !g.moved) undoStack.pop();
    else if (g.h.kind === 'fdup' && !g.moved) {
      // a copy of the model stacked onto this face
      const o = objs[face.obj];
      const N = G.faceNormalOf(o.mesh, o.mesh.faces[face.fi]);
      const ds = o.mesh.positions.map((q) => dot(q, N));
      const k = copyModel(face.obj);
      const offs = mul(N, Math.max(...ds) - Math.min(...ds));
      applyTo(objs[k], (q) => add(q, offs));
      objs[k].foot = add(objs[k].foot, offs);
      face = { obj: k, fi: face.fi };
      toast('a copy on the face: the face is on the copy');
    }
    rebuild();
    return;
  }
  if (g.kind === 'blade' && g.h.kind === 'cut' && !g.moved) return bladeCut();
  if (g.kind === 'height') save();
  if (g.kind === 'tune' && !g.moved) {
    undoStack.pop();
    toast('drag the ↕ up or down');
  }
  draw();
};

const throwAway = (k) => {
  objs.splice(k, 1);
  removed(k);
  sel = -1;
  face = null;
  toast('into the bin (↶ brings it back)');
  rebuild();
};

/** A thing let go: a tap picks it up (or does its one thing); a carry puts it where it was let go. */
const propUp = (g, p) => {
  const pr = g.pr;
  if (!g.moved) return propTap(pr);
  if (['kocka', 'gomb', 'henger'].includes(pr.kind)) {
    if (g.k === undefined) return draw();
    if (overBin(p, g.e)) return throwAway(g.k);
    sel = g.k;
    toast(`a ${G.SHAPES[pr.kind].name}: the gizmo is on it`);
    return rebuild();
  }
  // a thing carried back onto its own place: put down
  if (held(pr) && propAt(p, g.e, pr)) return setHand(null);
  const hit = hitAt(p);
  if (pr.kind === 'origo') {
    const home = scr(camera(), pr.home);
    if (!hit || (home && Math.hypot(home.x - p.x, home.y - p.y) < 40)) return origoHome();
    return placeOrigo(hit);
  }
  if (pr.kind === 'blade') {
    if (hand !== 'blade') setHand('blade', true);
    if (hit) layBlade(hit);
    return draw();
  }
  if (pr.kind === 'pencil') return hand === 'pencil' ? draw() : setHand('pencil');
  if (FORMS.includes(pr.kind)) {
    // carried onto a model: in the hand, and already used on it
    if (hand !== pr.kind) setHand(pr.kind, true);
    tap(p);
    return draw();
  }
  if (pr.kind === 'text') {
    textSpot = hit ? { at: hit.point, n: hit.outward } : null;
    return openCmd('/text ');
  }
  return propTap(pr);
};

const lockedNote = () => toast('the workbench is locked: open the lock at the front to change it');

/** A face (or all of them) painted: as a new mesh, since the renderer keeps a part's colours while it is the same mesh. */
const repaint = (k, fi, m) => {
  const mesh = k < 0 ? bench : objs[k].mesh;
  if (fi >= 0 && mesh.faces[fi].mat === m) return false;
  if (fi < 0 && mesh.faces.every((f) => f.mat === m)) return false;
  const next = { positions: mesh.positions, faces: mesh.faces.map((f, i) => (fi < 0 || i === fi ? { ...f, mat: m } : f)) };
  if (k < 0) bench = next;
  else objs[k].mesh = next;
  return true;
};

/** A material in the hand, on the picture: a press paints the face under it, a drag every face it goes over, a second
 * tap soon on the same model the whole model (on the opened workbench: the whole workbench). */
const paintStart = (p, e, moved = false) => {
  gest = { kind: 'paint', p0: p, moved, e, undone: false, warned: moved };
  paintOver(p);
};
const paintOver = (p) => {
  const g = gest;
  const hit = hitAt(p);
  if (!hit) return;
  if (hit.obj < 0 && locked) {
    if (!g.warned) ((g.warned = true), lockedNote());
    return;
  }
  const before = snapshot();
  if (repaint(hit.obj, hit.fi, hand.mat)) {
    if (!g.undone) {
      undoStack.push(before);
      if (undoStack.length > 100) undoStack.shift();
      redoStack.length = 0;
      g.undone = true;
    }
    rebuild();
  }
};
const paintEnd = (g, p) => {
  // carried back onto its own place: put down
  if (g.moved && propAt(p, g.e, propOf('mat', hand.mat))) return setHand(null);
  if (g.moved) return;
  const hit = hitAt(p);
  if (!hit || (hit.obj < 0 && locked)) return;
  const now = performance.now();
  const twice = now - lastTap.t < 450 && lastTap.obj === hit.obj;
  lastTap = { t: now, obj: hit.obj };
  if (!twice) return;
  const before = snapshot();
  if (repaint(hit.obj, -1, hand.mat)) {
    if (!g.undone) (undoStack.push(before), (redoStack.length = 0));
    toast(hit.obj < 0 ? `the whole workbench: ${hand.mat}` : `the whole model: ${hand.mat}`);
    rebuild();
  }
};

const layBlade = (hit) => {
  if (hit.obj < 0 && locked) return lockedNote();
  blade = { at: hit.point, n: hit.outward, u: perp(hit.outward, camAcross()) };
  draw();
};

/** A tap on the picture: what the hand (or the empty hand) does there. */
const tap = (p) => {
  const hit = hitAt(p);
  if (hand === 'blade') return hit ? layBlade(hit) : undefined;
  if (hand === 'pencil') return;
  if (FORMS.includes(hand)) {
    const on = (hand === 'wall' && openingAt(p, hit)) || hit;
    if (!on) return;
    return on.obj < 0 ? toast('tap a model (the workbench stays a board)') : formTap(hand, on.obj, on.fi);
  }
  // the empty hand: a model gets the gizmo; the model under the gizmo: its face gizmo; the same face again: back
  if (!hit || hit.obj < 0) {
    sel = -1;
    face = null;
  } else if (hit.obj === sel) {
    face = face && face.obj === sel && face.fi === hit.fi ? null : { obj: sel, fi: hit.fi };
  } else {
    sel = hit.obj;
    face = null;
  }
  draw();
};

const bladeCut = () => {
  if (!blade) return;
  const hit = rayScene(add(blade.at, mul(blade.n, 0.002)), mul(blade.n, -1), [], 0.05);
  if (!hit) return toast('lay the blade on a model to cut it');
  const k = hit.obj;
  if (k < 0 && locked) return lockedNote();
  const mesh = k < 0 ? bench : F.baked(objs[k]); // (its form worked in: what is cut is what is seen)
  const cutMat = (k < 0 ? bench : objs[k].mesh).faces[hit.fi]?.mat ?? 'white';
  try {
    const { front, back } = G.cut(mesh, blade.at, norm(cross(blade.u, blade.n)), cutMat);
    if (!front.faces.length || !back.faces.length) throw new Error('the blade does not go through it');
    pushUndo();
    const kept = G.measure(front) >= G.measure(back) ? front : back;
    if (k < 0) bench = kept;
    else {
      objs[k].mesh = kept;
      delete objs[k].form;
    }
    if (sel === k) sel = -1;
    face = null;
    toast('cut: the smaller part is gone (↶ brings it back)');
    rebuild();
  } catch (err) {
    toast(`not cut: ${err.message}`);
  }
};

const endStroke = () => {
  const s = stroke;
  stroke = null;
  if (!s || s.pts.length < 4) return draw();
  const first = s.screen[0];
  const last = s.screen[s.screen.length - 1];
  let per = 0;
  for (let i = 1; i < s.screen.length; i++) per += Math.hypot(s.screen[i].x - s.screen[i - 1].x, s.screen[i].y - s.screen[i - 1].y);
  if (Math.hypot(last.x - first.x, last.y - first.y) > Math.max(36, per * 0.12)) {
    toast('close the shape: end the stroke where it began');
    return draw();
  }
  const tol = 4 / Math.max(1e-6, pxAt(camera(), s.at));
  const h0 = 0.25;
  const made = G.solidFromOutline(s.pts, s.n, h0, 'white', tol);
  if (!made) {
    toast('that shape crosses itself or is too small: draw it again');
    return draw();
  }
  pushUndo();
  objs.push({ mesh: made.mesh, foot: G.centroid(made.outline), up: norm(s.n), u: perp(s.n, sub(made.outline[1], made.outline[0])) });
  mark = { obj: objs.length - 1, outline: made.outline, n: norm(s.n), h: h0, mat: 'white' };
  toast('solid: drag its ↕ up or down for its height');
  rebuild();
};

// ---- the camera: free flight, or round the origo (it always looks at it then)

const target = () => (viewer ? null : origoAt());
const orbit = (T, da, de) => {
  const v = sub(cam.eye, T);
  const r = len(v);
  const az = Math.atan2(v[0], v[2]) - da;
  const el = Math.max(-0.25, Math.min(1.5, Math.asin(Math.max(-1, Math.min(1, v[1] / r))) + de));
  cam.eye = add(T, [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r]);
  lookAt(T);
};
const dolly = (T, k) => {
  const v = sub(cam.eye, T);
  cam.eye = add(T, mul(v, Math.max(0.25, len(v) * k) / Math.max(1e-6, len(v))));
  lookAt(T);
};
let aim = null; // a short turn of the camera toward the origo: { y0, p0, y1, p1, t0 }
const aimAt = (T) => {
  if (!T) return;
  const y0 = cam.yaw;
  const p0 = cam.pitch;
  lookAt(T);
  const y1 = y0 + Math.atan2(Math.sin(cam.yaw - y0), Math.cos(cam.yaw - y0));
  const p1 = cam.pitch;
  if (calm.matches) return draw();
  ((cam.yaw = y0), (cam.pitch = p0));
  aim = { y0, p0, y1, p1, t0: performance.now() };
  loop();
};
const easeOut = (t) => 1 - (1 - t) ** 4; // (close to cubic-bezier(.22, 1, .36, 1): fast in, settling)

// ---- the sticks (and the keys): moving and turning, as long as they are held

const stick = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
const keys = new Set();
for (const el of document.querySelectorAll('.stick')) {
  const side = el.dataset.side;
  const knob = el.querySelector('.knob');
  let id = null;
  const set = (e) => {
    const r = el.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) ((x /= l), (y /= l));
    stick[side] = { x, y };
    knob.style.transform = `translate(${x * r.width * 0.3}px, ${y * r.height * 0.3}px)`;
    loop();
  };
  el.addEventListener('pointerdown', (e) => {
    id = e.pointerId;
    el.setPointerCapture(id);
    el.classList.add('held');
    set(e);
  });
  el.addEventListener('pointermove', (e) => e.pointerId === id && set(e));
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    el.classList.remove('held');
    stick[side] = { x: 0, y: 0 };
    knob.style.transform = '';
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

let looping = false;
let lastT = 0;
let spin = false;
const loop = () => {
  if (looping) return;
  looping = true;
  lastT = performance.now();
  requestAnimationFrame(step);
};
const step = (t) => {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  const L = stick.left;
  const R = stick.right;
  let mx = L.x;
  let my = -L.y;
  let mz = -R.y;
  let yaw = R.x;
  if (keys.has('w') || keys.has('arrowup')) my += 1;
  if (keys.has('s') || keys.has('arrowdown')) my -= 1;
  if (keys.has('d') || keys.has('arrowright')) mx += 1;
  if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
  if (keys.has('r')) mz += 1;
  if (keys.has('f')) mz -= 1;
  if (keys.has('e')) yaw += 1;
  if (keys.has('q')) yaw -= 1;
  const moving = Math.abs(mx) + Math.abs(my) + Math.abs(mz) + Math.abs(yaw) > 0.02;
  let busy = false;
  if (moving) {
    spin = false;
    aim = null;
    const T = target();
    if (T) {
      // round the origo: sideways and turning go round it, forward goes closer, up goes over it
      orbit(T, (mx + yaw) * 1.3 * dt, mz * 1.0 * dt);
      dolly(T, Math.exp(-my * 1.1 * dt));
    } else {
      const speed = 1.6;
      const f = fwd();
      const flat = norm([f[0], 0, f[2]]);
      const r = norm(cross(flat, [0, 1, 0]));
      cam.eye = add(cam.eye, mul(add(add(mul(flat, my), mul(r, mx)), [0, mz, 0]), speed * dt));
      cam.yaw += yaw * 1.6 * dt;
    }
  }
  if (aim) {
    const k = Math.min(1, (t - aim.t0) / 320);
    const e = easeOut(k);
    cam.yaw = aim.y0 + (aim.y1 - aim.y0) * e;
    cam.pitch = aim.p0 + (aim.p1 - aim.p0) * e;
    if (k >= 1) aim = null;
    busy = true;
  }
  if (spin) {
    // the viewer: the camera goes round the middle of the model slowly
    const P = [0, 0.3, 0];
    const v = turn(sub(cam.eye, P), [0, 1, 0], -0.25 * dt);
    cam.eye = add(P, v);
    cam.yaw += 0.25 * dt;
  }
  // a thing in the hand rises a little off the workbench (and settles back when put down)
  for (const pr of props) {
    const want = held(pr) ? 0.1 : 0;
    if (Math.abs(want - pr.lift) < 1e-3 || calm.matches) pr.lift = want;
    else ((pr.lift += (want - pr.lift) * Math.min(1, dt * 16)), (busy = true));
  }
  if (moving || spin || busy) draw();
  if (moving || spin || busy || stick.left.x || stick.left.y || stick.right.x || stick.right.y || keys.size) requestAnimationFrame(step);
  else looping = false;
};

// ---- the picture and its marks

const marks = (c) => {
  const out = [];
  const ink = '#ffd8a8';
  const hot = '#ffa94d';
  const heldKind = gest?.h?.kind;
  const labels = [];
  const circle = (ctr, r, n = 32) => Array.from({ length: n + 1 }, (_, k) => add(ctr, [Math.cos((k / n) * 2 * Math.PI) * r, 0.003, Math.sin((k / n) * 2 * Math.PI) * r]));
  if (sel >= 0 && objs[sel] && !face && !hand) {
    const g = ggHandles(c, objs[sel]);
    out.push({ lines: g.lines.ink, color: ink, width: 2 }, { lines: g.lines.dash, color: ink, width: 1.5, dash: 0.04 });
    for (const h of g.hs) {
      if (h.kind === 'size') labels.push({ ...h, text: h.k > 0 ? '▲' : '▼', hot: heldKind === 'size' && gest.h.k === h.k });
      if (h.kind === 'dup') labels.push({ ...h, text: '+', hot: heldKind === 'dup' });
    }
  }
  if (face && objs[face.obj] && !hand) {
    const fh = faceHandles(c, face);
    out.push({ lines: fh.lines.ink, color: hot, width: 2.5 }, { lines: fh.lines.dash, color: ink, width: 1.5, dash: 0.03 });
    for (const h of fh.hs) {
      if (h.kind === 'fdup') labels.push({ ...h, text: '+' });
      if (h.kind === 'fsize') labels.push({ ...h, text: '⤡', hot: heldKind === 'fsize' });
    }
  }
  if (blade && hand === 'blade') {
    const b = bladeHandles(c, blade);
    out.push({ lines: b.kat.steel, color: '#dfe5ea', width: 2.5 }, { lines: b.kat.hilt, color: '#b08860', width: 3 }, { lines: [b.ring], color: ink, width: 1.5 });
    out.push({ lines: [[sub(blade.at, mul(blade.u, b.L * 0.6)), add(blade.at, mul(blade.u, b.L * 0.6))]], color: hot, width: 1.5, dash: 0.03 });
    for (const h of b.hs) if (h.kind === 'cut') labels.push({ ...h, text: '✂', big: true });
  }
  if (mark && objs[mark.obj]) {
    const m = markHandle(c, mark);
    out.push({ lines: [[m.C, m.knob]], color: ink, width: 2 });
    for (const h of m.hs) labels.push({ ...h, text: '↕', hot: gest?.kind === 'height' });
  }
  if (tune && objs[tune.obj]) for (const h of tuneHandle(c, objs[tune.obj])) labels.push({ ...h, text: '↕', hot: gest?.kind === 'tune' });
  if (stroke && stroke.pts.length > 1) out.push({ lines: [stroke.pts], color: hot, width: 3 });
  // the thing in the hand: a ring under it; the bin, when a model is over it: a red ring
  for (const pr of props) if (held(pr)) out.push({ lines: [circle(pr.home, pr.kind === 'mat' ? 0.17 : 0.2)], color: hot, width: 2.5 });
  if (binHot) out.push({ lines: [circle(propOf('bin').home, 0.26)], color: '#ff6b6b', width: 3 });
  // the origo out on the work: a cross at the point the camera turns round
  const T = origoAt();
  if (T) {
    const s = 0.08;
    out.push({ lines: [[sub(T, [s, 0, 0]), add(T, [s, 0, 0])], [sub(T, [0, 0, s]), add(T, [0, 0, s])], [sub(T, [0, s, 0]), add(T, [0, s, 0])]], color: hot, width: 2 });
  }
  if (ghost) labels.push({ x: ghost.x - off.x, y: ghost.y - off.y - 34, text: ghost.text ?? '', swatch: ghost.swatch, ghost: true });
  showLabels(labels);
  return out;
};

const showLabels = (labels) => {
  const box = $('labels');
  box.innerHTML = labels
    .map(
      (l) =>
        `<b class="${l.hot ? 'hot' : ''} ${l.big ? 'big' : ''} ${l.swatch ? 'swatch' : ''} ${l.ghost ? 'ghost' : ''}" style="left:${l.x + off.x}px;top:${l.y + off.y}px;${l.swatch ? `background:${l.swatch}` : ''}">${l.text}</b>`,
    )
    .join('');
};

/** The name of the thing under the mouse (a finger gets it in a toast when it picks the thing up). */
const hover = (pr, e) => {
  const el = $('hover');
  $('view').style.cursor = pr ? 'grab' : '';
  if (!pr) return (el.hidden = true);
  el.textContent = pr.name;
  el.hidden = false;
  el.style.left = `${e.clientX + 14}px`;
  el.style.top = `${e.clientY + 12}px`;
};

let queued = false;
const draw = () => {
  if (queued || !gpu) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const parts = sceneNow();
    const c = camera();
    gpu.render(scene, view(), {
      size,
      dpr: Math.min(2, window.devicePixelRatio || 1),
      fit: fit(),
      parts,
      palette: LOOKS,
      smooth: F.SMOOTH,
      edges: { crease: 35 },
      marks: viewer ? [] : marks(c),
      background: [0.08, 0.09, 0.11],
      studio: true,
    });
  });
};

// ---- the buttons: zen · /daily · ⏎ at the top, ↶ ↷ ⊕ at the bottom right

$('zen').addEventListener('click', () => {
  document.body.classList.toggle('zen');
  $('zen').classList.toggle('on', document.body.classList.contains('zen'));
  draw();
});
$('undo').addEventListener('click', undo);
$('diorama').addEventListener('click', async () => {
  try {
    const { navigateTo } = await import('@devvit/web/client');
    navigateTo(DIORAMA_URL);
  } catch {
    open(DIORAMA_URL, '_blank');
  }
});
$('redo').addEventListener('click', redo);
const origoButton = () => {
  if (origo && origo.obj === undefined && origo.at && len(origo.at) < 1e-6) return origoHome();
  placeOrigo({ obj: -1, point: [0, 0, 0] });
};
$('origo').addEventListener('click', origoButton);
const openCmd = (text = '') => {
  $('cmd').hidden = false;
  document.body.classList.add('typing');
  $('cmdIn').value = text;
  $('cmdIn').focus();
};
const closeCmd = () => {
  textSpot = null;
  $('cmd').hidden = true;
  document.body.classList.remove('typing');
  $('cmdIn').blur();
};
$('enter').addEventListener('click', () => ($('cmd').hidden ? openCmd('') : closeCmd()));
$('daily').addEventListener('click', () => openCmd('/daily '));
$('cmd').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('cmdIn').value.trim();
  const spot = textSpot;
  closeCmd();
  textSpot = /^\/text\s/.test(text) ? spot : null;
  command(text);
});

const command = async (text) => {
  const [head, ...rest] = text.split(/\s+/);
  const arg = rest.join(' ');
  switch (head) {
    case '/daily':
      return postDaily(arg);
    case '/undo':
      return undo();
    case '/redo':
      return redo();
    case '/clear':
      return wipe();
    case '/text':
      return write(arg);
    case '/lock':
      if (!locked) propTap(propOf('lock'));
      return;
    case '/unlock':
      if (locked) propTap(propOf('lock'));
      return;
    case '/help':
    case '':
      return toast(
        'the things on the workbench are the tools: tap one to pick it up (tap again: put it down), or carry it where it goes · a shape gives a copy with the gizmo · at the back: smooth, hollow, frame, text · a model into the bin: gone · the origo on a model: the camera turns round it · /daily my title: post the model',
        8000,
      );
    default: {
      const shape = SHAPE_KEYS.find(([k, n]) => head === `/${k}` || head === `/${n}`);
      if (shape) return spawn(shape[0]);
      if (MATS.includes(head.slice(1))) return setHand({ mat: head.slice(1) });
      if (IN_HAND.includes(head.slice(1))) return setHand(head.slice(1));
      toast(`unknown: ${head} (/help)`);
    }
  }
};

// ---- the post's card: a turntable GIF, as Spider-Diorama's /daily makes it (from where the eye is, round the middle of
// the models; GPU frames on a see-through background, cut to what shows, smaller until it fits a post)

const GIF_MAX = 900_000;
let gifGl = null;
const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const turntable = async ({ size = 288, frames = 96, seconds = 6, progress = () => {} } = {}) => {
  if (!objs.length) return null;
  gifGl ??= await createGl(document.createElement('canvas'));
  const shown = objs.map((o) => F.shownOf(o).mesh);
  const mesh = merge(bench, ...shown);
  const b = G.boundsOf(merge(...shown));
  const d = sub(cam.eye, b.center);
  const dist = len(d) || 1;
  // (orbit's eye is [-sin yaw cos pitch, sin pitch, cos yaw cos pitch] from the middle)
  const yaw = Math.atan2(-d[0], d[2]);
  const pitch = Math.max(0.12, Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, d[1] / dist)))));
  const r = Math.max(0.15, b.radius);
  const fitArg = { center: b.center, radius: r, dist: (r * 1.1) / Math.sin(FOV / 2), fov: FOV }; // (the models fill it, the workbench runs out of it)
  const shots = [];
  for (let k = 0; k < frames; k++) {
    const view = orbitView({ yaw: yaw + (k / frames) * 2 * Math.PI, pitch });
    shots.push(await gifGl.pixels(mesh, view, { size, dpr: 1, fit: fitArg, palette: LOOKS, smooth: F.SMOOTH, transparent: true, background: [0, 0, 0], studio: true, edges: { crease: 35 } }));
    progress(k + 1, frames);
    if (k % 8 === 7) await new Promise((r) => setTimeout(r, 0)); // (the page stays alive)
  }
  const box0 = visibleBox(shots, 0);
  if (!box0) return null;
  const box = visibleBox(shots, Math.max(6, Math.round(Math.max(box0.w, box0.h) * 0.06)));
  return encodeGif(shots, { box, delay: seconds / shots.length, loop: true, premultiplied: true });
};
const cardGif = async () => {
  for (const size of [288, 224, 160]) {
    try {
      const bytes = await turntable({ size, progress: (k, n) => k % 12 === 0 && toast(`drawing the card’s turntable… ${k} / ${n}`, 10000) });
      if (!bytes) return null;
      const text = b64(bytes);
      if (text.length <= GIF_MAX) return text;
    } catch {
      return null; // (no GPU here: the post goes without its picture)
    }
  }
  return null;
};

const postDaily = async (title) => {
  if (!objs.length) return toast('the workbench is empty: build something first');
  toast('drawing the card’s turntable…', 10000);
  try {
    const gif = await cardGif();
    toast('posting…', 10000);
    const packed = await pack();
    const r = await api('daily', { title: title || 'A Spider Daily model', scene: packed, objects: objs.length, gif });
    toast(`posted: ${r.title}`, 5000);
    if (r.url) {
      try {
        const { navigateTo } = await import('@devvit/web/client');
        navigateTo(r.url);
      } catch {
        /* (outside Reddit) */
      }
    }
  } catch (err) {
    toast(`not posted: ${err.message}`, 5000);
  }
};

// ---- keys (a keyboard is optional: everything has a thing or a button)

addEventListener('keydown', (e) => {
  if (e.target === $('cmdIn')) {
    if (e.key === 'Escape') closeCmd();
    return;
  }
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) return (e.preventDefault(), redo());
  if ((e.ctrlKey || e.metaKey) && k === 'z') return (e.preventDefault(), undo());
  if (k === 'enter') return (e.preventDefault(), openCmd(''));
  if (k === 'u') return undo();
  if (k === 'o') return origoButton();
  if (k === 'escape') {
    if (hand) setHand(null, true);
    sel = -1;
    face = null;
    blade = null;
    mark = null;
    tune = null;
    return draw();
  }
  if (k === 'delete' || k === 'backspace') {
    if (sel >= 0) {
      pushUndo();
      return throwAway(sel);
    }
  }
  if (['w', 'a', 's', 'd', 'r', 'f', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
    e.preventDefault();
    keys.add(k);
    loop();
  }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

const v = $('view');
v.addEventListener('pointerdown', onDown);
v.addEventListener('pointermove', onMove);
v.addEventListener('pointerup', onUp);
v.addEventListener('pointercancel', onUp);
v.addEventListener('pointerleave', () => hover(null));
v.addEventListener('contextmenu', (e) => e.preventDefault());
v.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    spin = false;
    const T = target();
    if (T) {
      dolly(T, Math.exp(e.deltaY * 0.0015));
      return draw();
    }
    const r = rayAt(local(e));
    const hit = rayScene(r.origin, r.dir);
    const stepLen = Math.min(0.6, Math.max(0.03, (hit ? hit.t : 2) * 0.12)) * Math.sign(-e.deltaY);
    cam.eye = add(cam.eye, mul(r.dir, stepLen));
    draw();
  },
  { passive: false },
);
addEventListener('resize', resize);

// ---- start: the app (the workbench) or a daily post (the viewer)

const start = async () => {
  let init = { mode: 'app' };
  try {
    init = await api('init');
  } catch {
    /* (no server: the workbench on its own) */
  }
  if (init.mode === 'daily' && init.scene) {
    viewer = true;
    spin = true;
    document.body.classList.add('viewer');
    $('title').hidden = false;
    $('title').textContent = init.title || 'A Spider Daily model';
    $('diorama').hidden = false;
    cam.eye = [2.2, 1.7, 2.9];
    lookAt([0, 0.25, 0]);
    try {
      objs = await unpack(init.scene);
    } catch {
      objs = [];
      toast('this model could not be read');
    }
  } else {
    load();
  }
  const canvas = $('view');
  try {
    gpu = await createGpu(canvas, { onError: (m) => console.error(m) });
  } catch {
    try {
      gpu = await createGl(canvas);
    } catch (err) {
      toast(`no 3D here: ${err.message}`, 10000);
      return;
    }
  }
  resize();
  if (!viewer) startView();
  rebuild();
  if (viewer) loop();
  else toast('the tools lie on the workbench: tap one, or carry it where it goes (/help)', 4200);
  const toPage = (q) => q && { x: q.x + off.x, y: q.y + off.y };
  globalThis.__daily = {
    objs: () => objs,
    shown: (k) => F.shownOf(objs[k]).mesh,
    cam,
    command,
    tap: (x, y) => tap({ x: x - off.x, y: y - off.y }),
    handles: () => handlesNow(camera()).map((h) => ({ ...h, x: h.x + off.x, y: h.y + off.y })),
    state: () => ({ hand, sel, face, blade, mark, tune, origo, locked, bench: bench.faces.length, benchMats: [...new Set(bench.faces.map((f) => f.mat))] }),
    screen: (p) => toPage(scr(camera(), p)),
    prop: (kind, m) => {
      const pr = propOf(kind, m);
      return pr && { ...toPage(scr(camera(), propCentre(pr))), name: pr.name };
    },
    target: () => target(),
  };
};
start();
