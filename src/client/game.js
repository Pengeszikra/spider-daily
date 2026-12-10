// Spider Daily: a little 3D workbench for Reddit (the expanded view of a post).
//
// Independent of Spider Paint and Spider-Diorama, but made of their basic tools: the gg gizmo (with a copy handle of its
// own), a face gizmo (push out, size, copy onto, paint), the blade, the sketch, the materials and four basic meshes, on a
// flat workbench at true size (metres). The only UI is the two sticks, a button per tool, and zen · /daily · ↶ · ⏎ at the
// top right. Drawn by 3Draft (WebGPU, else WebGL2); the handles are 3Draft marks, picked on the screen by nearness.
//
// A post made with /daily opens the same page as a viewer (no tools): its model on the workbench, turning slowly.

import { createGl, createGpu, makeCamera, merge, project, ray, triangulate } from './engine.js';
import * as G from './geom.js';

const { add, sub, mul, dot, cross, len, norm, turn, perp } = G;
const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;

// ---- materials (3Draft's: colour, metal, rough, alpha, emit, procedural)

const PALETTE = {
  workbench: { color: '#b08458', rough: 0.85, procedural: { kind: 'wood', scale: 0.08, amount: 0.15, seed: 3 } },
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
};
const MATS = Object.keys(PALETTE).filter((k) => k !== 'workbench');
const SHAPE_KEYS = [['kocka', 'cube'], ['hasab', 'block'], ['oszlop', 'column'], ['gomb', 'sphere']];

// ---- state

const bench = G.workbench();
let objs = []; // { mesh, foot, up, u }
let tool = 'mesh';
let shape = 'kocka';
let mat = 'white';
let sel = -1; // the model the gizmo is on
let face = null; // the face tool: { obj, fi }
let blade = null; // { at, n, u }
let mark = null; // the newest sketched solid's height handle: { obj, outline, n, h, mat }
let stroke = null; // a sketch being drawn: { pts, n, at, screen }
let viewer = false;
const cam = { eye: [2.2, 1.7, 2.9], yaw: 0, pitch: 0 };
const undoStack = [];

// look at the middle of the workbench from the start
{
  const f = norm(sub([0, 0.25, 0], cam.eye));
  cam.yaw = Math.atan2(f[0], -f[2]);
  cam.pitch = Math.asin(f[1]);
}
const fwd = () => [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch)];

// ---- the scene

let scene = bench;
let owner = []; // merged face -> [object (-1: the workbench), its face]
const rebuild = () => {
  scene = merge(bench, ...objs.map((o) => o.mesh));
  owner = bench.faces.map((_, i) => [-1, i]);
  objs.forEach((o, k) => o.mesh.faces.forEach((_, i) => owner.push([k, i])));
  save();
  draw();
};

const snapshot = () => JSON.stringify(objs);
const pushUndo = () => {
  undoStack.push(snapshot());
  if (undoStack.length > 100) undoStack.shift();
};
const undo = () => {
  const s = undoStack.pop();
  if (!s) return toast('nothing to undo');
  objs = JSON.parse(s);
  sel = sel < objs.length ? sel : -1;
  face = face && face.obj < objs.length && face.fi < objs[face.obj].mesh.faces.length ? face : null;
  mark = null;
  rebuild();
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
    if (s) objs = JSON.parse(s);
  } catch {
    objs = [];
  }
};
const r3 = (p) => p.map((c) => Math.round(c * 1000) / 1000);
const pack = async () => {
  const data = JSON.stringify({ v: 1, app: 'spider-daily', objs: objs.map((o) => ({ ...o, mesh: { positions: o.mesh.positions.map(r3), faces: o.mesh.faces } })) });
  const gz = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(gz).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};
const unpack = async (b64) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text).objs ?? [];
};

// ---- server

const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? `HTTP ${res.status}`);
  return data;
};

// ---- toast

let toastTimer = 0;
const toast = (text, ms = 2600) => {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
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
  const test = (m, k) => {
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
          best = { obj: k, fi, point: add(o, mul(d, t)), normal: n, t, outward: G.faceNormalOf(m, f) };
        }
      }
    });
  };
  if (!skip.includes(-1)) test(bench, -1);
  objs.forEach((ob, k) => !skip.includes(k) && test(ob.mesh, k));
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
  const ringScr = ring.map((p) => scr(c, p)).filter(Boolean);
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
  // the copy and the delete handles: on the ring's diagonals, a little out
  push('dup', 0, at(s.r * 1.3, Math.PI / 4, o.foot));
  push('del', 0, at(s.r * 1.3, (5 * Math.PI) / 4, o.foot));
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

/** The face gizmo's handles: the push arrow, the size knob, the copy-onto and the paint swatch. */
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
  // copy onto and paint: beside the middle, across the face
  const across = cross(N, side);
  push('fdup', 0, add(C, mul(across, L * 0.55)));
  push('paint', 0, add(C, mul(across, -L * 0.55)));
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

/** Every handle on the screen now, for picking. */
const handlesNow = (c) => {
  const out = [];
  if (sel >= 0 && objs[sel] && (tool === 'gizmo' || tool === 'mesh')) {
    const g = ggHandles(c, objs[sel]);
    out.push(...g.hs);
    out.ring = g.ringScr;
  }
  if (face && tool === 'face' && objs[face.obj]) out.push(...faceHandles(c, face).hs);
  if (blade && tool === 'blade') {
    const b = bladeHandles(c, blade);
    out.push(...b.hs);
    out.bring = b.ringScr;
  }
  if (mark && tool === 'sketch' && objs[mark.obj]) out.push(...markHandle(c, mark).hs);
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
    for (const [ring, kind] of [[hs.ring, 'ring'], [hs.bring, 'bring']])
      if (ring) for (let i = 1; i < ring.length; i++) if (segDist(p, ring[i - 1], ring[i]) < reach * 0.6) return { kind, k: 0 };
  }
  return best;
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

// ---- input: a handle drag, a stroke, or the view; a tap acts

const pointers = new Map();
let gest = null; // { kind, ... }
let lastTap = { t: 0, key: '' };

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
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gest = { kind: 'two', d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    stroke = null;
    return;
  }
  if (pointers.size > 2) return;
  const h = viewer ? null : pickHandle(p, e);
  if (h) return startHandle(h, p, e);
  if (!viewer && tool === 'sketch') {
    const hit = hitAt(p);
    if (hit) {
      stroke = { pts: [hit.point], n: hit.outward, at: hit.point, obj: hit.obj, screen: [p] };
      gest = { kind: 'stroke' };
      return;
    }
  }
  const hit = hitAt(p);
  gest = { kind: 'view', p0: p, last: p, moved: false, pivot: hit?.point ?? null, e, t: performance.now() };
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
  if (['dot', 'arrow', 'ring', 'size', 'lean', 'dup', 'del'].includes(h.kind)) {
    const o = objs[k];
    gest = { kind: 'gg', h, p0: p, moved: false, k, orig: JSON.parse(JSON.stringify(o)), s: ggShape(c, o) };
  } else if (['push', 'fsize', 'fdup', 'paint'].includes(h.kind)) {
    const o = objs[face.obj];
    gest = { kind: 'face', h, p0: p, moved: false, orig: JSON.parse(JSON.stringify(o)), ex: null };
  } else if (['bdot', 'bring', 'cut'].includes(h.kind)) {
    gest = { kind: 'blade', h, p0: p, moved: false, orig: { ...blade } };
    undoStack.pop(); // (moving the blade changes no model)
  } else if (h.kind === 'height') {
    gest = { kind: 'height', p0: p, moved: false, h0: mark.h };
  }
  draw();
};

const onMove = (e) => {
  if (!pointers.has(e.pointerId)) return;
  const p = local(e);
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, p);
  if (!gest) return;
  const c = camera();
  if (gest.kind === 'two' && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const f = fwd();
    cam.eye = add(cam.eye, mul(f, (d - gest.d) * 0.01));
    const r = norm(cross(f, [0, 1, 0]));
    cam.eye = add(cam.eye, add(mul(r, -(m.x - gest.m.x) * 0.004), mul([0, 1, 0], (m.y - gest.m.y) * 0.004)));
    gest.d = d;
    gest.m = m;
    return draw();
  }
  if (Math.hypot(p.x - (gest.p0?.x ?? p.x), p.y - (gest.p0?.y ?? p.y)) > 4) gest.moved = true;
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
    if (gest.pivot) {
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
  if (gest.kind === 'gg') return ggDrag(c, p);
  if (gest.kind === 'face') return faceDrag(c, p);
  if (gest.kind === 'blade') return bladeDrag(c, p);
  if (gest.kind === 'height') {
    const d = along(c, add(G.centroid(mark.outline), mul(mark.n, mark.h)), mark.n, gest.p0, p);
    mark.h = Math.max(0.01, gest.h0 + d);
    objs[mark.obj].mesh = G.outlineSolid(mark.outline, mark.n, mark.h, mark.mat);
    rebuild();
  }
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
  if (!g) return;
  if (g.kind === 'stroke') return endStroke();
  if (g.kind === 'view') {
    if (!g.moved && !viewer) tap(p, g.e);
    return;
  }
  if (g.kind === 'gg' && !g.moved) {
    // a click on a handle: one step
    const o0 = g.orig;
    const o = objs[g.k];
    if (g.h.kind === 'size') o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, mul(sub(q, o0.foot), g.h.k > 0 ? 1.1 : 1 / 1.1)));
    else if (g.h.kind === 'lean') {
      const a = axisOf(o0, g.h.k);
      const ax = norm(cross(o0.up, a));
      o.mesh = G.mapPoints(o0.mesh, (q) => add(o0.foot, turn(sub(q, o0.foot), ax, 5 * DEG)));
    } else if (g.h.kind === 'dup') {
      // a tap: the copy goes beside it on the surface
      placeAt(g.k, o0, add(o0.foot, mul(o0.u, Math.max(0.05, wideOf(o0) * 2.4))));
      toast('a copy beside it: the gizmo is on the copy');
    } else if (g.h.kind === 'del') {
      objs.splice(g.k, 1);
      sel = -1;
      if (mark?.obj === g.k) mark = null;
      if (mark && mark.obj > g.k) mark.obj--;
      toast('deleted (↶ brings it back)');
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
      const off = mul(N, Math.max(...ds) - Math.min(...ds));
      applyTo(objs[k], (q) => add(q, off));
      objs[k].foot = add(objs[k].foot, off);
      face = { obj: k, fi: face.fi };
      toast('a copy on the face: the face is on the copy');
    } else if (g.h.kind === 'paint' && !g.moved) paintTap(face.obj, face.fi);
    rebuild();
    return;
  }
  if (g.kind === 'blade' && g.h.kind === 'cut' && !g.moved) return bladeCut();
  if (g.kind === 'height') save();
  draw();
};

/** A paint tap: the face; a second tap soon on the same face: the whole model. */
const paintTap = (k, fi) => {
  const now = performance.now();
  const key = `${k}:${fi}`;
  const twice = now - lastTap.t < 380 && lastTap.key === key;
  lastTap = { t: now, key };
  if (twice) {
    for (const f of objs[k].mesh.faces) f.mat = mat;
    toast(`the whole model: ${mat}`);
  } else {
    objs[k].mesh.faces[fi].mat = mat;
  }
};

/** A tap on the picture: what the tool does there. */
const tap = (p) => {
  const hit = hitAt(p);
  switch (tool) {
    case 'mesh': {
      if (!hit) return;
      if (hit.obj >= 0 && hit.obj === sel && dot(hit.outward, [0, 1, 0]) < -0.5) return;
      pushUndo();
      const n = hit.outward;
      const u = perp(n, norm(cross(fwd(), [0, 1, 0])));
      objs.push({ mesh: G.shapeAt(shape, hit.point, n, u, mat), foot: hit.point, up: n, u });
      sel = objs.length - 1;
      rebuild();
      return;
    }
    case 'gizmo':
      sel = hit && hit.obj >= 0 ? hit.obj : -1;
      return draw();
    case 'face':
      face = hit && hit.obj >= 0 ? { obj: hit.obj, fi: hit.fi } : null;
      if (hit?.obj === -1) toast('the workbench stays as it is: tap a model’s face');
      return draw();
    case 'mat':
      if (!hit || hit.obj < 0) return;
      pushUndo();
      paintTap(hit.obj, hit.fi);
      rebuild();
      return;
    case 'blade':
      if (!hit) return;
      blade = { at: hit.point, n: hit.outward, u: perp(hit.outward, norm(cross(fwd(), [0, 1, 0]))) };
      toast('the blade lies there: its ring turns it, its dot slides it, ✂ cuts');
      return draw();
  }
};

const bladeCut = () => {
  if (!blade) return;
  const hit = rayScene(add(blade.at, mul(blade.n, 0.002)), mul(blade.n, -1), [], 0.05);
  const k = hit?.obj ?? -1;
  if (k < 0) return toast(hit ? 'the workbench stays whole: lay the blade on a model' : 'lay the blade on a model to cut it');
  const o = objs[k];
  try {
    const { front, back } = G.cut(o.mesh, blade.at, norm(cross(blade.u, blade.n)), mat);
    if (!front.faces.length || !back.faces.length) throw new Error('the blade does not go through it');
    pushUndo();
    o.mesh = G.measure(front) >= G.measure(back) ? front : back;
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
  const made = G.solidFromOutline(s.pts, s.n, h0, mat, tol);
  if (!made) {
    toast('that shape crosses itself or is too small: draw it again');
    return draw();
  }
  pushUndo();
  objs.push({ mesh: made.mesh, foot: G.centroid(made.outline), up: norm(s.n), u: perp(s.n, sub(made.outline[1], made.outline[0])) });
  mark = { obj: objs.length - 1, outline: made.outline, n: norm(s.n), h: h0, mat };
  toast('solid: drag its knob up or down for its height');
  rebuild();
};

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
    set(e);
  });
  el.addEventListener('pointermove', (e) => e.pointerId === id && set(e));
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    stick[side] = { x: 0, y: 0 };
    knob.style.transform = '';
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

let looping = false;
let lastT = 0;
let spin = viewer;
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
  if (moving) {
    spin = false;
    const speed = 1.6;
    const f = fwd();
    const flat = norm([f[0], 0, f[2]]);
    const r = norm(cross(flat, [0, 1, 0]));
    cam.eye = add(cam.eye, mul(add(add(mul(flat, my), mul(r, mx)), [0, mz, 0]), speed * dt));
    cam.yaw += yaw * 1.6 * dt;
  }
  if (spin) {
    // the viewer: the camera goes round the middle of the model slowly
    const P = scene.positions.length ? [0, 0.3, 0] : [0, 0, 0];
    const v = turn(sub(cam.eye, P), [0, 1, 0], -0.25 * dt);
    cam.eye = add(P, v);
    cam.yaw += 0.25 * dt;
  }
  if (moving || spin) draw();
  if (moving || spin || stick.left.x || stick.left.y || stick.right.x || stick.right.y || keys.size) requestAnimationFrame(step);
  else looping = false;
};

// ---- the picture and its marks

const handleLabel = { dup: '+', del: '✕', fdup: '+', cut: '✂', size: '', height: '↕' };
const marks = (c) => {
  const out = [];
  const ink = '#ffd8a8';
  const hot = '#ffa94d';
  const held = gest?.h?.kind;
  const labels = [];
  if (sel >= 0 && objs[sel] && (tool === 'gizmo' || tool === 'mesh')) {
    const g = ggHandles(c, objs[sel]);
    out.push({ lines: g.lines.ink, color: ink, width: 2 }, { lines: g.lines.dash, color: ink, width: 1.5, dash: 0.04 });
    for (const h of g.hs) {
      if (h.kind === 'size') labels.push({ ...h, text: h.k > 0 ? '▲' : '▼', hot: held === 'size' && gest.h.k === h.k });
      if (h.kind === 'dup' || h.kind === 'del') labels.push({ ...h, text: handleLabel[h.kind], hot: held === h.kind });
    }
  }
  if (face && tool === 'face' && objs[face.obj]) {
    const fh = faceHandles(c, face);
    out.push({ lines: fh.lines.ink, color: hot, width: 2.5 }, { lines: fh.lines.dash, color: ink, width: 1.5, dash: 0.03 });
    for (const h of fh.hs) {
      if (h.kind === 'fdup') labels.push({ ...h, text: '+' });
      if (h.kind === 'paint') labels.push({ ...h, text: '', swatch: PALETTE[mat].color });
      if (h.kind === 'fsize') labels.push({ ...h, text: '⤡', hot: held === 'fsize' });
    }
  }
  if (blade && tool === 'blade') {
    const b = bladeHandles(c, blade);
    out.push({ lines: b.kat.steel, color: '#dfe5ea', width: 2.5 }, { lines: b.kat.hilt, color: '#b08860', width: 3 }, { lines: [b.ring], color: ink, width: 1.5 });
    const cl = norm(cross(blade.u, blade.n));
    out.push({ lines: [[sub(blade.at, mul(blade.u, b.L * 0.6)), add(blade.at, mul(blade.u, b.L * 0.6))]], color: hot, width: 1.5, dash: 0.03 });
    void cl;
    for (const h of b.hs) if (h.kind === 'cut') labels.push({ ...h, text: '✂', big: true });
  }
  if (mark && tool === 'sketch' && objs[mark.obj]) {
    const m = markHandle(c, mark);
    out.push({ lines: [[m.C, m.knob]], color: ink, width: 2 });
    for (const h of m.hs) labels.push({ ...h, text: '↕', hot: gest?.kind === 'height' });
  }
  if (stroke && stroke.pts.length > 1) out.push({ lines: [stroke.pts], color: hot, width: 3 });
  if (sel >= 0 && objs[sel] && tool === 'mesh') void 0;
  showLabels(labels);
  return out;
};

const showLabels = (labels) => {
  const box = $('labels');
  box.innerHTML = labels
    .map((l) => `<b class="${l.hot ? 'hot' : ''} ${l.big ? 'big' : ''} ${l.swatch ? 'swatch' : ''}" style="left:${l.x + off.x}px;top:${l.y + off.y}px;${l.swatch ? `background:${l.swatch}` : ''}">${l.text}</b>`)
    .join('');
};

let queued = false;
const draw = () => {
  if (queued || !gpu) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const c = camera();
    gpu.render(scene, view(), {
      size,
      dpr: Math.min(2, window.devicePixelRatio || 1),
      fit: fit(),
      parts: [bench, ...objs.map((o) => o.mesh)],
      palette: PALETTE,
      edges: { crease: 35 },
      marks: viewer ? [] : marks(c),
      background: [0.08, 0.09, 0.11],
      studio: true,
    });
  });
};

// ---- the tools and the top right

const setTool = (t) => {
  tool = t;
  for (const b of document.querySelectorAll('#tools button')) b.classList.toggle('on', b.dataset.tool === t);
  const sub = $('sub');
  if (t === 'mesh') sub.innerHTML = SHAPE_KEYS.map(([k, name]) => `<button data-shape="${k}" class="${k === shape ? 'on' : ''}">${name}</button>`).join('');
  else if (t === 'mat' || t === 'face' || t === 'sketch' || t === 'blade')
    sub.innerHTML = MATS.map((m) => `<button class="sw ${m === mat ? 'on' : ''}" data-mat="${m}" title="${m}" style="background:${PALETTE[m].color};${m === mat ? 'outline:2px solid #ffa94d;outline-offset:2px' : ''}"></button>`).join('');
  else sub.innerHTML = '';
  const hint = {
    gizmo: 'tap a model: ring turns, arrows move on the surface, dot slides, ▼▲ size, top arrows lean, + copies, ✕ deletes',
    face: 'tap a face: the arrow pushes it out, ⤡ sizes it, + puts a copy onto it, the swatch paints it',
    blade: 'tap a model where the blade should lie, then ✂',
    sketch: 'draw a closed shape on a surface with one finger: it becomes a solid',
    mat: 'pick a material, tap a face (twice: the whole model)',
    mesh: 'pick a shape, tap a surface to put it there',
  }[t];
  if (hint) toast(hint, 3200);
  draw();
};
$('tools').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setTool(b.dataset.tool);
});
$('sub').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.shape) shape = b.dataset.shape;
  if (b.dataset.mat) mat = b.dataset.mat;
  setTool(tool);
});
$('zen').addEventListener('click', () => {
  document.body.classList.toggle('zen');
  $('zen').classList.toggle('on', document.body.classList.contains('zen'));
  draw();
});
$('undo').addEventListener('click', undo);
const openCmd = (text = '') => {
  $('cmd').hidden = false;
  $('cmdIn').value = text;
  $('cmdIn').focus();
};
$('enter').addEventListener('click', () => ($('cmd').hidden ? openCmd('') : ($('cmd').hidden = true)));
$('daily').addEventListener('click', () => openCmd('/daily '));
$('cmd').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('cmdIn').value.trim();
  $('cmd').hidden = true;
  $('cmdIn').blur();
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
    case '/clear':
      pushUndo();
      objs = [];
      sel = -1;
      face = null;
      blade = null;
      mark = null;
      toast('a clear workbench (↶ brings it back)');
      return rebuild();
    case '/help':
    case '':
      return toast('/daily my title: post the model · /undo · /clear: a clear workbench · sticks: move and turn · drag: look round · two fingers: closer, aside', 6000);
    default:
      if (SHAPE_KEYS.some(([k, n]) => head === `/${k}` || head === `/${n}`)) {
        shape = SHAPE_KEYS.find(([k, n]) => head === `/${k}` || head === `/${n}`)[0];
        return setTool('mesh');
      }
      if (MATS.includes(head.slice(1))) {
        mat = head.slice(1);
        return setTool(tool);
      }
      toast(`unknown: ${head} (/help)`);
  }
};

const postDaily = async (title) => {
  if (!objs.length) return toast('the workbench is empty: build something first');
  toast('posting…', 10000);
  try {
    const scene = await pack();
    const r = await api('daily', { title: title || 'A Spider Daily model', scene, objects: objs.length });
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

// ---- keys (a keyboard is optional: everything has a button)

addEventListener('keydown', (e) => {
  if (e.target === $('cmdIn')) {
    if (e.key === 'Escape') (($('cmd').hidden = true), $('cmdIn').blur());
    return;
  }
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') return (e.preventDefault(), undo());
  if (k === 'enter') return (e.preventDefault(), openCmd(''));
  if (k === 'u') return undo();
  if (k === 'escape') {
    sel = -1;
    face = null;
    blade = null;
    mark = null;
    return draw();
  }
  if (k === 'delete' || k === 'backspace') {
    if (sel >= 0) {
      pushUndo();
      objs.splice(sel, 1);
      sel = -1;
      return rebuild();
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
v.addEventListener('contextmenu', (e) => e.preventDefault());
v.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    spin = false;
    const r = rayAt(local(e));
    const hit = rayScene(r.origin, r.dir);
    const step = Math.min(0.6, Math.max(0.03, (hit ? hit.t : 2) * 0.12)) * Math.sign(-e.deltaY);
    cam.eye = add(cam.eye, mul(r.dir, step));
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
  rebuild();
  if (viewer) loop();
  else setTool('mesh');
  globalThis.__daily = { objs: () => objs, cam, setTool, command, tap: (x, y) => tap({ x: x - off.x, y: y - off.y }), handles: () => handlesNow(camera()).map((h) => ({ ...h, x: h.x + off.x, y: h.y + off.y })), state: () => ({ tool, sel, face, blade, mark, shape, mat }), screen: (p) => {
    const q = scr(camera(), p);
    return q && { x: q.x + off.x, y: q.y + off.y };
  } };
};
start();
