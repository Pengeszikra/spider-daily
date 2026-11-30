// Spider Daily: the editor (the expanded view of the post).
//
// One clean build per day: parts snap to the grid cells, one part per cell, faces against a covering neighbour are left
// out (model.js). Drawn by 3Draft with WebGPU, else WebGL2. Touch first: a tap acts, a drag looks around, two fingers zoom
// and pan. The build is saved as you go; Submit puts it in today's gallery, where everyone votes.

import { createGpu, createGl, makeCamera, merge, orbit, pick, project, ray, renderView } from './engine.js';
import { SHAPES, PALETTE, DEFAULT_COLOR, MATERIALS, cleanBuild } from '../shared/daily.ts';
import { SCENE_PALETTE, SHAPE_DEFS, bare, buildMesh, cellLines, groundMesh, inArea, occupancy, cellKey, toScene, openShape, packShape, partToShape, sceneOf, shapeMesh } from './model.js';
import * as E from './edit.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;

// ---- state

let challenge = null;
let parts = [];
let shapes = []; // free shapes (edit.js working shapes)
// Edit mode: the free shape being modelled, what is selected in it, and the grab / scale in progress
const edit = { shape: -1, kind: 'face', items: new Set(), op: null };
let submitted = false;
let mode = 'build';
let shape = 0;
let color = DEFAULT_COLOR;
let mat = 0;
let lights = true;
let rot = 0;
const undo = [];
const redo = [];
const view = { yaw: -35 * DEG, pitch: 32 * DEG, radius: 11.5, center: [0, 0.6, 0] };
const VIEW0 = { ...view, center: [...view.center] };

const ground = groundMesh();
let S = sceneOf(ground, [], []);
let scene = ground;
let hover = null; // { x, y } in CSS pixels of the canvas, the pointer's place (a mouse)
let gpu = null;
let size = 300;

// ---- server

const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? `HTTP ${res.status}`);
  return data;
};

const buildNow = () => ({ v: 3, parts, shapes: shapes.map(packShape) });
let saveTimer = 0;
const save = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api('save', { build: buildNow() }).catch((e) => toast(`Not saved: ${e.message}`)), 700);
};

// ---- the toast

let toastTimer = 0;
const toast = (text) => {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2200);
};

// ---- editing

const snapshot = () => JSON.stringify({ parts, shapes });
const restore = (json) => {
  const st = JSON.parse(json);
  parts = st.parts;
  shapes = st.shapes;
  if (edit.shape >= shapes.length) edit.shape = -1;
  edit.items.clear();
  edit.op = null;
};
const change = (next, why, nextShapes = shapes) => {
  undo.push(snapshot());
  if (undo.length > 200) undo.shift();
  redo.length = 0;
  parts = next;
  shapes = nextShapes;
  rebuild();
  save();
  if (why) toast(why);
};

const rebuild = () => {
  S = sceneOf(ground, parts, shapes);
  scene = merge(...S.parts);
  $('count').textContent = String(parts.length + shapes.length);
  $('undo').disabled = undo.length === 0;
  $('redo').disabled = redo.length === 0;
  draw();
};

const fit = () => ({ center: view.center, radius: view.radius });
const spec = () => orbit({ yaw: view.yaw, pitch: view.pitch });
const camera = () => makeCamera(spec(), scene, size, fit());

const hitAt = (x, y) => pick(scene, camera(), x, y);

/** The cell a new part goes to from a hit: beside a grid part's side, beside a free shape's face, or on the island's top. */
const cellAt = (hit) => {
  if (!hit) return null;
  const o = S.owner(hit.face);
  if (!o) return null;
  if (o.kind === 'ground') return o.top ? [Math.floor(hit.point[0]), 0, Math.floor(hit.point[2])] : null;
  if (o.kind === 'part') {
    const p = parts[o.part];
    let d;
    if (o.side) d = { '-x': [-1, 0, 0], '+x': [1, 0, 0], '-y': [0, -1, 0], '+y': [0, 1, 0], '-z': [0, 0, -1], '+z': [0, 0, 1] }[o.side];
    else {
      const n = hit.normal;
      const ax = [0, 1, 2].reduce((a, b) => (Math.abs(n[b]) > Math.abs(n[a]) ? b : a), 0);
      d = [0, 0, 0];
      d[ax] = Math.sign(n[ax]);
    }
    return [p[1] + d[0], p[2] + d[1], p[3] + d[2]];
  }
  // a free shape: the cell just off its face
  const q = E.add(hit.point, E.mul(hit.normal, 0.5));
  return q.map(Math.floor);
};

/** What a tap at (x, y) does, in the current mode. */
const act = (x, y) => {
  const hit = hitAt(x, y);
  if (mode === 'edit') return editTap(hit, x, y);
  if (mode === 'build') {
    const cell = cellAt(hit);
    if (!cell) return;
    if (!inArea(...cell)) return toast('That is outside the build area');
    if (occupancy(parts).has(cellKey(...cell))) return;
    change([...parts, [shape, cell[0], cell[1], cell[2], rot, color, mat]]);
    return;
  }
  const o = hit && S.owner(hit.face);
  if (!o || o.kind === 'ground') return;
  if (o.kind === 'shape') {
    const next = shapes.map(E.copyShape);
    const w = next[o.shape];
    if (mode === 'paint') {
      const f = w.faces[o.face];
      if (f.k === color && f.m === mat) return;
      f.k = color;
      f.m = mat;
    } else if (mode === 'turn') next[o.shape] = E.turnShape(w, E.centroid(w, w.pos.map((_, i) => i)));
    else if (mode === 'erase') next.splice(o.shape, 1);
    return change(parts, null, next);
  }
  const i = o.part;
  const next = parts.map((p) => [...p]);
  if (mode === 'paint') {
    if (next[i][5] === color && (next[i][6] ?? 0) === mat) return;
    next[i][5] = color;
    next[i][6] = mat;
  } else if (mode === 'turn') next[i][4] = (next[i][4] + 1) % 4;
  else if (mode === 'erase') next.splice(i, 1);
  change(next);
};

// ---- Edit: free modelling (edit.js does the geometry)

const cam = () => camera();
const toScreen = (p) => project(cam(), p);
const editing = () => (edit.shape >= 0 ? shapes[edit.shape] : null);

const setKind = (k) => {
  edit.kind = k;
  edit.items.clear();
  for (const b of $('editbar').querySelectorAll('[data-kind]')) b.classList.toggle('on', b.dataset.kind === k);
  draw();
};

/** A tap in Edit mode: on a grid part, take it off the grid (a free shape); on a free shape, select in it. */
const editTap = (hit, x, y) => {
  if (edit.op) return confirmOp();
  const o = hit && S.owner(hit.face);
  if (!o || o.kind === 'ground') {
    if (!multi()) edit.items.clear();
    return draw();
  }
  if (o.kind === 'part') {
    const w = partToShape(parts[o.part]);
    const nextParts = parts.filter((_, i) => i !== o.part);
    change(nextParts, 'Free shape: select points (1), lines (2) or faces (3)', [...shapes, w]);
    edit.shape = shapes.length - 1;
    edit.items.clear();
    return draw();
  }
  if (o.shape !== edit.shape) {
    edit.shape = o.shape;
    edit.items.clear();
  }
  const w = shapes[o.shape];
  const f = w.faces[o.face];
  let item;
  if (edit.kind === 'face') item = o.face;
  else if (edit.kind === 'vertex') item = E.nearestPoint(w, f.v, toScreen, x, y);
  else item = E.nearestLine(w, f, toScreen, x, y);
  if (multi()) edit.items.has(item) ? edit.items.delete(item) : edit.items.add(item);
  else if (edit.items.size === 1 && edit.items.has(item)) edit.items.clear();
  else {
    edit.items.clear();
    edit.items.add(item);
  }
  draw();
};

let shiftDown = false;
const multi = () => shiftDown || $('multi').classList.contains('on');

const selected = () => {
  const w = editing();
  if (!w || !edit.items.size) return null;
  return { w, idx: E.pointsOf(w, { kind: edit.kind, items: [...edit.items] }) };
};

/** The point under the pointer on the plane through `c` square to the view (where a grab drags things). */
const onViewPlane = (x, y, c) => {
  const r = ray(cam(), x, y);
  const n = cam().f;
  const t = (n[0] * (c[0] - r.origin[0]) + n[1] * (c[1] - r.origin[1]) + n[2] * (c[2] - r.origin[2])) / (n[0] * r.dir[0] + n[1] * r.dir[1] + n[2] * r.dir[2] || 1e-9);
  return E.add(r.origin, E.mul(r.dir, t));
};

const SNAP = 1 / 8;
const snap = (v) => Math.round(v / SNAP) * SNAP;

/** G / S / E: start a grab or a scale of the selection (E first makes the new faces, then grabs along their normal). */
const startOp = (type, x, y, extra = {}) => {
  const sel = extra.idx ? { w: editing(), idx: extra.idx } : selected();
  if (!sel || !sel.idx.length) return toast('Select something first (1 points · 2 lines · 3 faces)');
  const p = hover ?? { x: size / 2, y: size / 2 };
  const c = E.centroid(sel.w, sel.idx);
  edit.op = { type, base: extra.base ?? sel.w, w0: sel.w, idx: sel.idx, center: c, from: onViewPlane(x ?? p.x, y ?? p.y, c), axis: extra.axis ?? null, screen0: toScreen(c), p0: { x: x ?? p.x, y: y ?? p.y } };
  barText();
  draw();
};

const opAt = (x, y) => {
  const op = edit.op;
  if (!op) return;
  const w0 = op.w0;
  let next;
  if (op.type === 'grab') {
    let d;
    if (op.axis) {
      // along an axis: the point of the axis line nearest to the pointer's ray (follows the pointer, whatever the view)
      const along = (px, py) => {
        const r = ray(cam(), px, py);
        const a = op.axis;
        const w0 = E.sub(op.center, r.origin);
        const b = a[0] * r.dir[0] + a[1] * r.dir[1] + a[2] * r.dir[2];
        const dd = a[0] * w0[0] + a[1] * w0[1] + a[2] * w0[2];
        const e = r.dir[0] * w0[0] + r.dir[1] * w0[1] + r.dir[2] * w0[2];
        const den = 1 - b * b;
        return den < 1e-6 ? 0 : (b * e - dd) / den;
      };
      d = E.mul(op.axis, snap(along(x, y) - along(op.p0.x, op.p0.y)));
    } else d = E.sub(onViewPlane(x, y, op.center), op.from).map(snap);
    op.delta = d;
    next = E.movePoints(w0, op.idx, d);
  } else {
    const r0 = Math.hypot(op.p0.x - op.screen0.x, op.p0.y - op.screen0.y) || 1;
    const r1 = Math.hypot(x - op.screen0.x, y - op.screen0.y);
    const k = Math.max(0.05, Math.round((r1 / r0) * 20) / 20);
    op.k = k;
    next = E.scalePoints(w0, op.idx, op.center, k);
  }
  shapes = shapes.map((w, i) => (i === edit.shape ? next : w));
  S = sceneOf(ground, parts, shapes);
  scene = merge(...S.parts);
  barText();
  draw();
};

const confirmOp = () => {
  const op = edit.op;
  if (!op) return;
  edit.op = null;
  const now = shapes[edit.shape];
  // undo goes back to before the whole operation (an extrude and its grab are one step)
  shapes = shapes.map((w, i) => (i === edit.shape ? op.base : w));
  change(parts, null, shapes.map((w, i) => (i === edit.shape ? now : w)));
  barText();
};

const cancelOp = () => {
  const op = edit.op;
  if (!op) return;
  edit.op = null;
  shapes = shapes.map((w, i) => (i === edit.shape ? op.base : w));
  rebuild();
  barText();
};

const lockAxis = (a) => {
  if (!edit.op || edit.op.type !== 'grab') return;
  const axis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]][a];
  edit.op.axis = edit.op.axis && edit.op.axis[a] === 1 ? null : axis;
  if (hover) opAt(hover.x, hover.y);
  barText();
};

const doGrab = () => startOp('grab');
const doScale = () => startOp('scale');
const doExtrude = () => {
  const w = editing();
  if (!w || !edit.items.size) return toast('E: select faces (3) or lines (2) first');
  if (edit.kind === 'vertex') return toast('E works on faces (3) and lines (2)');
  const r = edit.kind === 'face' ? E.extrudeFaces(w, [...edit.items]) : E.extrudeLines(w, [...edit.items]);
  shapes = shapes.map((x, i) => (i === edit.shape ? r.shape : x));
  if (edit.kind === 'face') {
    // the faces keep their indices; select them on their new points
  } else {
    edit.kind = 'edge';
  }
  rebuild();
  startOp('grab', undefined, undefined, { idx: r.moved, axis: edit.kind === 'face' ? r.normal : null, base: w });
};
const doLoopCut = () => {
  const w = editing();
  if (!w) return toast('Ctrl+R: take a part off the grid first (tap it in Edit)');
  if (edit.kind !== 'edge' || edit.items.size !== 1) return toast('Ctrl+R cuts a loop: select one line (2) across the ring');
  const [a, b] = [...edit.items][0].split(',').map(Number);
  const r = E.loopCut(w, a, b);
  if (!r) return toast('That line has no four-cornered face to cut');
  change(parts, `Loop cut: ${r.ring.length} new points`, shapes.map((x, i) => (i === edit.shape ? r.shape : x)));
  setKind('vertex');
  r.ring.forEach((i) => edit.items.add(i));
  draw();
};
const doDelete = () => {
  const w = editing();
  if (!w || edit.kind !== 'face' || !edit.items.size) return toast('X deletes faces: select faces (3) first');
  change(parts, null, shapes.map((x, i) => (i === edit.shape ? E.deleteFaces(w, [...edit.items]) : x)));
  edit.items.clear();
  draw();
};
const selectAll = () => {
  const w = editing();
  if (!w) return;
  if (edit.items.size) edit.items.clear();
  else if (edit.kind === 'vertex') w.pos.forEach((_, i) => edit.items.add(i));
  else if (edit.kind === 'face') w.faces.forEach((_, i) => edit.items.add(i));
  else for (const k of E.edgesOf(w).keys()) edit.items.add(k);
  draw();
};

const barText = () => {
  const op = edit.op;
  const t = $('edit-note');
  if (!t) return;
  if (op?.type === 'grab') {
    const d = op.delta ?? [0, 0, 0];
    t.textContent = `grab ${op.axis ? (op.axis[0] === 1 ? 'X ' : op.axis[1] === 1 ? 'Y ' : op.axis[2] === 1 ? 'Z ' : 'normal ') : ''}${d.map((v) => v.toFixed(2)).join(' ')} · tap ✓ · Esc ✕`;
  } else if (op?.type === 'scale') t.textContent = `scale ×${(op.k ?? 1).toFixed(2)} · tap ✓ · Esc ✕`;
  else {
    const w = editing();
    t.textContent = w ? `${edit.items.size} ${edit.kind === 'vertex' ? 'points' : edit.kind === 'edge' ? 'lines' : 'faces'} selected` : 'tap a part to model it freely';
  }
  $('op-ok').hidden = $('op-no').hidden = !op;
  for (const b of $('editbar').querySelectorAll('[data-axis]')) b.hidden = !op || op.type !== 'grab';
};

const doUndo = () => {
  if (edit.op) return cancelOp();
  if (!undo.length) return;
  redo.push(snapshot());
  restore(undo.pop());
  rebuild();
  save();
};
const doRedo = () => {
  if (!redo.length) return;
  undo.push(snapshot());
  restore(redo.pop());
  rebuild();
  save();
};

// ---- drawing

const editMarks = () => {
  const w = editing();
  if (!w) return [];
  const out = [];
  // the wire of the shape, thin, and the selection over it
  const wire = [];
  for (const e of E.edgesOf(w).values()) wire.push([w.pos[e.a], w.pos[e.b]]);
  out.push({ lines: wire, color: '#9fd8e6', width: 1, opacity: 0.55 });
  const sel = [];
  if (edit.kind === 'vertex') for (const i of edit.items) { const p = w.pos[i]; if (p) sel.push([p, E.add(p, [0.0005, 0, 0])]); }
  else if (edit.kind === 'edge') for (const k of edit.items) { const [a, b] = k.split(',').map(Number); if (w.pos[a] && w.pos[b]) sel.push([w.pos[a], w.pos[b]]); }
  else for (const fi of edit.items) { const f = w.faces[fi]; if (f) sel.push([...f.v.map((i) => w.pos[i]), w.pos[f.v[0]]]); }
  if (sel.length) out.push({ lines: sel, color: '#ff9d3c', width: edit.kind === 'vertex' ? 9 : 3 });
  if (edit.kind === 'vertex') out.push({ lines: w.pos.map((p) => [p, E.add(p, [0.0005, 0, 0])]), color: '#e8f6fa', width: 4, opacity: 0.7 });
  return out;
};

const marks = () => {
  if (mode === 'edit') return editMarks();
  if (!hover) return [];
  const hit = hitAt(hover.x, hover.y);
  if (mode === 'build') {
    const cell = cellAt(hit);
    if (!cell || !inArea(...cell) || occupancy(parts).has(cellKey(...cell))) return [];
    return [{ lines: cellLines(cell), color: '#5cc8da', width: 2 }];
  }
  const o = hit && S.owner(hit.face);
  if (!o || o.kind === 'ground') return [];
  const c = mode === 'erase' ? '#ff6b6b' : mode === 'paint' ? PALETTE[color] : '#f2c14e';
  if (o.kind === 'shape') {
    const w = shapes[o.shape];
    const f = w.faces[o.face];
    return [{ lines: mode === 'paint' ? [[...f.v.map((i) => w.pos[i]), w.pos[f.v[0]]]] : [...E.edgesOf(w).values()].map((e) => [w.pos[e.a], w.pos[e.b]]), color: c, width: 2 }];
  }
  const p = parts[o.part];
  return [{ lines: cellLines([p[1], p[2], p[3]]), color: c, width: 2 }];
};

// lights on: the studio light; lights off: a night where only the glowing parts give light (and light what is near them)
const DAY = { background: [0.08, 0.09, 0.11], studio: true };
const NIGHT = { background: [0.015, 0.02, 0.04], light: { sky: [0.05, 0.07, 0.13], ground: [0.02, 0.02, 0.03], direction: [0.3, 1, 0.2] }, material: { ambient: 0.6, diffuse: 0.08, specular: 0.15 }, glow: true, tonemap: { exposure: 1.1, emit: 2.5 } };

let queued = false;
const draw = () => {
  if (queued || !gpu) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    gpu.render(scene, spec(), {
      size,
      dpr: Math.min(2, window.devicePixelRatio || 1),
      fit: fit(),
      parts: S.parts,
      palette: SCENE_PALETTE,
      edges: { crease: 35 },
      marks: marks(),
      ...(lights ? DAY : NIGHT),
    });
  });
};

const resize = () => {
  const st = $('stage').getBoundingClientRect();
  size = Math.max(160, Math.floor(Math.min(st.width, st.height)));
  // the engine sizes the drawing buffer (size x dpr); the CSS size stays `size`
  $('view').style.width = $('view').style.height = `${size}px`;
  draw();
};

// ---- input: a tap acts, a drag turns the view, two fingers zoom and pan

const pointers = new Map();
let gesture = null;

const local = (e) => {
  const r = $('view').getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

const onDown = (e) => {
  $('view').setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, local(e));
  if (edit.op && e.pointerType === 'mouse') {
    // a click ends the grab (right click cancels), as in Blender
    pointers.delete(e.pointerId);
    return e.button === 2 ? cancelOp() : confirmOp();
  }
  if (pointers.size === 1) gesture = { kind: 'tap', start: local(e), yaw: view.yaw, pitch: view.pitch, button: e.button };
  else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, radius: view.radius, center: [...view.center] };
  }
  $('hint').style.opacity = '0';
};

const onMove = (e) => {
  const p = local(e);
  if (e.pointerType === 'mouse') {
    hover = p;
    if (edit.op && !pointers.size) return opAt(p.x, p.y);
    if (!pointers.size) return draw();
  }
  if (edit.op && pointers.size === 1 && pointers.has(e.pointerId)) {
    pointers.set(e.pointerId, p);
    gesture = { kind: 'op' };
    return opAt(p.x, p.y);
  }
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, p);
  if (gesture?.kind === 'tap' || gesture?.kind === 'turn') {
    const dx = p.x - gesture.start.x;
    const dy = p.y - gesture.start.y;
    if (gesture.kind === 'tap' && Math.hypot(dx, dy) < 6) return;
    gesture.kind = 'turn';
    view.yaw = gesture.yaw - dx * 0.008;
    view.pitch = Math.min(85 * DEG, Math.max(5 * DEG, gesture.pitch + dy * 0.008));
    draw();
  } else if (gesture?.kind === 'pinch' && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    view.radius = Math.min(24, Math.max(2.5, gesture.radius * (gesture.dist / Math.max(d, 1))));
    // pan: the midpoint's move, across the ground, in the camera's frame
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const k = (view.radius * 2) / size;
    const sx = (mid.x - gesture.mid.x) * k;
    const sy = (mid.y - gesture.mid.y) * k;
    // the camera's right is (cos yaw, 0, sin yaw) (orbit()): the scene follows the fingers
    const right = [Math.cos(view.yaw), 0, Math.sin(view.yaw)];
    view.center = [gesture.center[0] - sx * right[0], Math.min(10, Math.max(0, gesture.center[1] + sy)), gesture.center[2] - sx * right[2]];
    draw();
  }
};

const onUp = (e) => {
  const was = gesture;
  pointers.delete(e.pointerId);
  if (pointers.size === 0) {
    if (was?.kind === 'tap' && was.button === 0) act(was.start.x, was.start.y);
    else if (was?.kind === 'op' && e.pointerType !== 'mouse') confirmOp(); // a finger: lifting it ends the grab
    gesture = null;
    draw();
  } else gesture = { kind: 'done' };
};

const onWheel = (e) => {
  e.preventDefault();
  view.radius = Math.min(24, Math.max(2.5, view.radius * Math.exp(e.deltaY * 0.0015)));
  draw();
};

// ---- the toolbar

const setMode = (m) => {
  mode = m;
  for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === m);
  $('shapes').style.display = m === 'build' ? '' : 'none';
  $('editbar').hidden = m !== 'edit';
  if (m !== 'edit') {
    cancelOp();
    edit.shape = -1;
    edit.items.clear();
  }
  barText();
  draw();
};

const setShape = (i) => {
  shape = i;
  [...$('shapes').children].forEach((b, j) => b.classList.toggle('on', i === j));
  if (mode !== 'build') setMode('build');
};

const setColor = (i) => {
  color = i;
  $('swatch-c').style.background = PALETTE[i];
  [...$('palette').children].forEach((b, j) => b.classList.toggle('on', i === j));
};
const setMat = (m) => {
  mat = ((m % MATERIALS.length) + MATERIALS.length) % MATERIALS.length;
  [...$('mats').children].forEach((b, j) => b.classList.toggle('on', j === mat));
  shapeIcons();
};
const setLights = (on) => {
  lights = on;
  $('light').classList.toggle('off', !on);
  $('light').textContent = on ? '☀' : '☾';
  document.body.classList.toggle('night', !on);
  draw();
};

const setRot = (r) => {
  rot = ((r % 4) + 4) % 4;
  $('rot').textContent = `${rot * 90}°`;
  shapeIcons();
};

/** The shape buttons show the shape itself, drawn by 3Draft (SVG), turned as the next part will be. */
const shapeIcons = () => {
  const box = $('shapes');
  const first = !box.children.length;
  SHAPES.forEach((name, i) => {
    const mesh = buildMesh([[i, 0, 0, 0, rot, color, mat]]).mesh;
    // (the ground cull removes the bottom: draw it a hair above the ground for the icon)
    const svg = bare(renderView(mesh, orbit({ yaw: -35 * DEG, pitch: 28 * DEG }), { size: 34, points: false, palette: SCENE_PALETTE, background: 'transparent', stroke: '#14161b', fit: { center: [0.5, 0.5, 0.5], radius: 0.95 } }));
    const b = first ? document.createElement('button') : box.children[i];
    b.innerHTML = svg;
    b.title = `${SHAPE_DEFS[name].label} (${i + 1})`;
    if (first) {
      b.type = 'button';
      b.addEventListener('click', () => setShape(i));
      box.appendChild(b);
    }
  });
  [...box.children].forEach((b, j) => b.classList.toggle('on', j === shape));
};

const colorButtons = () => {
  const box = $('palette');
  box.innerHTML = '';
  PALETTE.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.background = c;
    b.addEventListener('click', () => {
      setColor(i);
      shapeIcons();
      box.hidden = true;
    });
    box.appendChild(b);
  });
  setColor(color);
};

// ---- the gallery

const buildScene = (ps, shs = []) => merge(buildMesh(ps).mesh, ...shs.map((sh) => shapeMesh(openShape(sh))));
const thumb = (ps, shs) => {
  const mesh = buildScene(ps, shs);
  if (!mesh.faces.length) return '';
  return bare(renderView(merge(groundMesh(), mesh), orbit({ yaw: -35 * DEG, pitch: 30 * DEG }), { size: 300, points: false, occlude: true, palette: SCENE_PALETTE, background: '#101216', stroke: '#1b1e24', fit: { center: [0, 0.8, 0], radius: 9.5 } }));
};

// ---- the viewer: a build of the gallery, live, turning on its turntable; the lights can go off

const viewer = { gpu: null, b: null, scene: null, parts: null, yaw: -35 * DEG, pitch: 28 * DEG, spin: true, lights: true, raf: 0, last: 0, drag: null, size: 300 };

const viewerDraw = (t) => {
  const v = viewer;
  if ($('viewer').hidden || !v.gpu) return;
  const dt = v.last ? Math.min(0.05, (t - v.last) / 1000) : 0;
  v.last = t;
  if (v.spin && !v.drag) v.yaw += dt * 0.45;
  const st = $('viewer-stage').getBoundingClientRect();
  v.size = Math.max(160, Math.floor(Math.min(st.width, st.height)));
  $('viewer-view').style.width = $('viewer-view').style.height = `${v.size}px`;
  v.gpu.render(v.scene, orbit({ yaw: v.yaw, pitch: v.pitch }), {
    size: v.size,
    dpr: Math.min(2, window.devicePixelRatio || 1),
    fit: { center: [0, 0.8, 0], radius: 11 },
    parts: v.parts,
    palette: SCENE_PALETTE,
    edges: { crease: 35 },
    ...(v.lights ? DAY : NIGHT),
  });
  v.raf = requestAnimationFrame(viewerDraw);
};

const openViewer = async (b) => {
  const v = viewer;
  $('viewer').hidden = false;
  if (!v.gpu) {
    const canvas = $('viewer-view');
    try {
      if (/[?&]gl\b/.test(location.search)) throw new Error('gl asked');
      v.gpu = await createGpu(canvas);
    } catch {
      try {
        v.gpu = await createGl(canvas);
      } catch (e) {
        toast(`3D is not available here (${e.message})`);
        return;
      }
    }
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      v.drag = { x: e.clientX, y: e.clientY, yaw: v.yaw, pitch: v.pitch };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!v.drag) return;
      v.yaw = v.drag.yaw - (e.clientX - v.drag.x) * 0.008;
      v.pitch = Math.min(85 * DEG, Math.max(5 * DEG, v.drag.pitch + (e.clientY - v.drag.y) * 0.008));
    });
    const up = () => (v.drag = null);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }
  v.b = b;
  const blocks = buildMesh(b.parts).mesh;
  const free = (b.shapes ?? []).map((sh) => shapeMesh(openShape(sh)));
  v.parts = [ground, blocks, ...free];
  v.scene = merge(...v.parts);
  $('viewer-who').textContent = `u/${b.user} · ${b.parts.length + (b.shapes?.length ?? 0)} parts`;
  const vote = $('viewer-vote');
  vote.querySelector('span').textContent = String(b.votes);
  vote.disabled = b.mine || b.voted;
  vote.classList.toggle('on', !!b.voted);
  cancelAnimationFrame(v.raf);
  v.last = 0;
  v.raf = requestAnimationFrame(viewerDraw);
};

const viewerControls = () => {
  const v = viewer;
  $('viewer-close').addEventListener('click', () => {
    $('viewer').hidden = true;
    cancelAnimationFrame(v.raf);
  });
  $('viewer-light').addEventListener('click', () => {
    v.lights = !v.lights;
    $('viewer-light').textContent = v.lights ? '☀' : '☾';
    $('viewer-light').classList.toggle('off', !v.lights);
    $('viewer').classList.toggle('night', !v.lights);
  });
  $('viewer-spin').addEventListener('click', () => {
    v.spin = !v.spin;
    $('viewer-spin').classList.toggle('on', v.spin);
  });
  $('viewer-vote').addEventListener('click', async () => {
    const b = v.b;
    try {
      const r = await api('vote', { user: b.user });
      b.votes = r.votes;
      b.voted = true;
      $('viewer-vote').querySelector('span').textContent = String(r.votes);
      $('viewer-vote').disabled = true;
      $('viewer-vote').classList.add('on');
    } catch (e) {
      toast(e.message);
    }
  });
};

const openGallery = async () => {
  $('gallery').hidden = false;
  const cards = $('cards');
  cards.innerHTML = '<p class="empty">Loading…</p>';
  try {
    const { builds } = await api('gallery');
    cards.innerHTML = '';
    if (!builds.length) cards.innerHTML = '<p class="empty">No builds yet today. Be the first: build, then Submit.</p>';
    for (const b of builds) {
      const card = document.createElement('div');
      card.className = `card${b.mine ? ' mine' : ''}`;
      card.innerHTML = `<div class="pic">${thumb(b.parts, b.shapes)}</div><div class="meta"><span class="who"></span><button type="button">▲ <span>${b.votes}</span></button></div>`;
      card.querySelector('.who').textContent = `u/${b.user} · ${b.parts.length + (b.shapes?.length ?? 0)} parts`;
      card.querySelector('.pic').addEventListener('click', () => openViewer(b));
      const vote = card.querySelector('button');
      vote.disabled = b.mine || b.voted;
      if (b.voted) vote.classList.add('on');
      vote.addEventListener('click', async () => {
        try {
          const r = await api('vote', { user: b.user });
          vote.querySelector('span').textContent = String(r.votes);
          vote.disabled = true;
          vote.classList.add('on');
        } catch (e) {
          toast(e.message);
        }
      });
      cards.appendChild(card);
    }
  } catch (e) {
    cards.innerHTML = `<p class="empty">The gallery did not load: ${e.message}</p>`;
  }
};

const submit = async () => {
  if (!parts.length && !shapes.length) return toast('Place a few parts first');
  try {
    clearTimeout(saveTimer);
    await api('submit', { build: buildNow() });
    submitted = true;
    $('submit').textContent = 'Update';
    toast('Submitted! Vote for your favourites in the gallery');
    openGallery();
  } catch (e) {
    toast(e.message);
  }
};

// ---- keys (a keyboard, when there is one)

window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') shiftDown = false;
});
const onKey = (e) => {
  if (e.key === 'Shift') shiftDown = true;
  if (e.target instanceof HTMLInputElement) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') {
    e.preventDefault();
    return e.shiftKey ? doRedo() : doUndo();
  }
  if ((e.ctrlKey || e.metaKey) && k === 'y') return doRedo();
  if (k === 'tab') {
    e.preventDefault();
    return setMode(mode === 'edit' ? 'build' : 'edit');
  }
  if (mode === 'edit') {
    if ((e.ctrlKey || e.metaKey) && k === 'r') {
      e.preventDefault(); // Ctrl+R would reload the page
      if (!e.repeat) doLoopCut();
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    if (edit.op) {
      if (k === 'escape') return cancelOp();
      if (k === 'enter') return confirmOp();
      if (k === 'x' || k === 'y' || k === 'z') return lockAxis('xyz'.indexOf(k));
      return;
    }
    if (k === '1') return setKind('vertex');
    if (k === '2') return setKind('edge');
    if (k === '3') return setKind('face');
    if (k === 'g') return doGrab();
    if (k === 's') return doScale();
    if (k === 'e') return doExtrude();
    if (k === 'a') return selectAll();
    if (k === 'x' || k === 'delete') return doDelete();
    if (k === 'escape') return edit.items.size ? (edit.items.clear(), draw()) : setMode('build');
    if (k === 'u') return doUndo();
  }
  if (k >= '1' && k <= String(SHAPES.length)) return setShape(Number(k) - 1);
  if (k === 'b') setMode('build');
  else if (k === 'p') setMode('paint');
  else if (k === 't') setMode('turn');
  else if (k === 'e' || k === 'delete' || k === 'backspace') setMode('erase');
  else if (k === 'r') setRot(rot + 1);
  else if (k === 'm') setMat(mat + 1);
  else if (k === 'l') setLights(!lights);
  else if (k === 'c' && !e.shiftKey) $('palette').hidden = !$('palette').hidden;
  else if (k === 'escape') $('palette').hidden = true;
  else if (k === 'c' && e.shiftKey) copyScene();
};

/** Shift+C: the build as a 3Draft scene on the clipboard, to open in Spider Paint. */
const copyScene = async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(toScene(parts, challenge, shapes)));
    toast('Copied as a .3draft scene (open it in Spider Paint)');
  } catch {
    toast('The clipboard is not available here');
  }
};

// ---- start

const start = async () => {
  const canvas = $('view');
  try {
    if (/[?&]gl\b/.test(location.search)) throw new Error('gl asked');
    gpu = await createGpu(canvas, { onError: (m) => console.error(m) });
  } catch {
    try {
      gpu = await createGl(canvas);
    } catch (e) {
      $('hint').textContent = `3D is not available here (${e.message})`;
    }
  }
  let init;
  try {
    init = await api('init');
  } catch (e) {
    $('hint').textContent = `Could not load today's challenge: ${e.message}`;
    return;
  }
  challenge = init.challenge;
  submitted = init.submitted;
  const b0 = cleanBuild(init.build).build;
  parts = b0.parts;
  shapes = b0.shapes.map(openShape);
  $('day').textContent = `#${challenge.day + 1}`;
  $('title').textContent = challenge.title;
  $('prompt').textContent = challenge.prompt;
  if (submitted) $('submit').textContent = 'Update';
  colorButtons();
  shapeIcons();
  setRot(0);

  for (const b of $('modes').children) b.addEventListener('click', () => setMode(b.dataset.mode));
  $('undo').addEventListener('click', doUndo);
  $('redo').addEventListener('click', doRedo);
  $('rotate').addEventListener('click', () => setRot(rot + 1));
  for (const b of $('mats').children) b.addEventListener('click', () => setMat(Number(b.dataset.mat)));
  $('swatch').addEventListener('click', () => ($('palette').hidden = !$('palette').hidden));
  $('light').addEventListener('click', () => setLights(!lights));
  for (const b of $('editbar').querySelectorAll('[data-kind]')) b.addEventListener('click', () => setKind(b.dataset.kind));
  const on = (id, f) => $(id).addEventListener('click', () => f());
  viewerControls();
  $('viewer-spin').classList.add('on');
  on('ed-grab', doGrab);
  on('ed-scale', doScale);
  on('ed-extrude', doExtrude);
  on('ed-loop', doLoopCut);
  on('ed-all', selectAll);
  on('ed-del', doDelete);
  on('op-ok', confirmOp);
  on('op-no', cancelOp);
  $('multi').addEventListener('click', () => $('multi').classList.toggle('on'));
  for (const b of $('editbar').querySelectorAll('[data-axis]')) b.addEventListener('click', () => lockAxis(Number(b.dataset.axis)));
  $('recenter').addEventListener('click', () => {
    Object.assign(view, { ...VIEW0, center: [...VIEW0.center] });
    draw();
  });
  $('submit').addEventListener('click', submit);
  $('gallery-open').addEventListener('click', openGallery);
  $('gallery-close').addEventListener('click', () => ($('gallery').hidden = true));
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    draw();
  });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKey);
  new ResizeObserver(resize).observe($('stage'));
  rebuild();
  resize();
  if (/[?&]debug\b/.test(location.search)) window.__sd = { toScreen, parts: () => parts, shapes: () => shapes, edit, setKind, hitAt, owner: (f) => S.owner(f) };
};

start();
