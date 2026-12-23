// What a model is shown as: its own mesh is the plain shape every tool works on (the cage), and `form` says what is made of it,
// the Spider Paint way (src/client/paint: Spider Paint's own curve and thickness, unchanged):
//   form.curve  0…1     smooth: the shape melted round (Catmull-Clark)
//   form.thick  metres  hollow: walls this thick, grown inward; the faces with `open: true` are not there
//   form.frame  metres  a frame: the shape's edges as square beams this thick, no faces
// shownOf(o) -> { mesh, src }: the mesh to draw, pick and post, and the cage face each of its faces was made from.

import { textMesh } from './engine.js';
import { NONE, thickMesh } from './paint/thick.js';
import { splineMesh } from './paint/spline.js';
import * as G from './geom.js';

const { add, sub, mul, dot, cross, norm, perp } = G;

export const WALL = 0.03;
export const BEAM = 0.04;
const THIN = [0.004, 0.25]; // the thinnest and the thickest wall or beam
const FACES = 1600; // a smooth model is made of at most about this many faces (a phone turns it and picks it)
const BEAM_FACES = 200; // a frame of at most this many faces
const ROUND = '~'; // `red~`: red, lit smoothly across its faces' edges
export const SMOOTH = 90; // the renderer's angle for those (3Draft: angle × 2 × soft; the plain materials keep every edge)

/** The palette with a smooth-lit twin of every material. */
export const withRound = (palette) => ({ ...palette, ...Object.fromEntries(Object.entries(palette).map(([k, m]) => [k + ROUND, { ...m, soft: 0.17 }])) });

export const hasForm = (o) => Boolean(o.form && (o.form.curve > 0 || o.form.thick > 0 || o.form.frame > 0));
const clampThick = (t) => Math.max(THIN[0], Math.min(THIN[1], t));

/** The light frame of a shape with many edges (a sphere): a plain box along each, a little into its neighbours. Spider Paint's
 * mitred joints would make some 40 faces an edge, too much for a phone. */
const MITRED = 60; // up to this many edges the joints are mitred
const edgesOf = (m) => {
  const edges = new Map(); // key -> { a, b, fi, n }
  m.faces.forEach((f, fi) => {
    const n = G.faceNormalOf(m, f);
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % f.v.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const e = edges.get(key);
      if (e) e.n = add(e.n, n);
      else edges.set(key, { a, b, fi, n });
    });
  });
  return [...edges.values()];
};
const boxFrame = (m, edges, t, from) => {
  const out = { mesh: { positions: [], faces: [] }, src: [] };
  for (const { a, b, fi, n } of edges) {
    const d = norm(sub(m.positions[b], m.positions[a]));
    const l = G.len(sub(m.positions[b], m.positions[a])) + t * 0.6;
    if (!(l > t * 0.6)) continue;
    const up = perp(d, n);
    const box = G.local(G.boxLocal(l, t, t, m.faces[fi].mat), sub(mul(add(m.positions[a], m.positions[b]), 0.5), mul(up, t / 2)), up, d);
    const at = out.mesh.positions.length;
    out.mesh.positions.push(...box.positions);
    for (const f of box.faces) (out.mesh.faces.push({ ...f, v: f.v.map((i) => i + at) }), out.src.push(from ? from[fi] : fi));
  }
  return out;
};

const make = (o) => {
  const cage = o.mesh;
  const { thick = 0, frame = 0 } = o.form;
  const corners = cage.faces.reduce((t, f) => t + f.v.length, 0);
  // (a frame of a shape already as fine as a sphere stays as it is: smoother it would only be more beams)
  const curve = frame > 0 && corners * 4 > 2 * BEAM_FACES ? 0 : o.form.curve ?? 0;
  const look = {};
  if (curve > 0) look.curve = curve;
  if (frame > 0) ((look.thick = frame), (look.frame = true));
  else if (thick > 0) look.thick = thick;
  // the materials as Spider Paint's, all of them with this model's form (a face left open keeps the smooth surface going)
  const palette = { [NONE]: curve > 0 ? { curve } : {} };
  for (const f of cage.faces) palette[f.mat] ??= look;
  const mesh = {
    positions: cage.positions,
    faces: cage.faces.map((f) => ({ v: f.v, mat: thick > 0 && !(frame > 0) && f.open ? NONE : f.mat })),
  };
  let spline;
  if (curve > 0) {
    const most = frame > 0 ? BEAM_FACES : FACES;
    let levels = 1;
    while (levels < 3 && corners * 4 ** levels <= most) levels++;
    spline = splineMesh(mesh, palette, { levels });
  }
  const edges = frame > 0 ? edgesOf(spline?.mesh ?? mesh) : [];
  const made = edges.length > MITRED ? boxFrame(spline?.mesh ?? mesh, edges, frame, spline?.src) : thick > 0 || frame > 0 ? thickMesh(mesh, palette, spline ? { spline } : {}) : spline;
  const src = made.src ?? made.mesh.faces.map((_, i) => i);
  // only the points in use, and standing where the shape itself stands (a smooth shape is smaller, a beam sticks out)
  const out = G.compact(made.mesh.positions, made.mesh.faces);
  const low = (m) => m.positions.reduce((t, p) => Math.min(t, dot(sub(p, o.foot), o.up)), Infinity);
  const lift = mul(o.up, low(cage) - low(out));
  out.positions = out.positions.map((p) => add(p, lift));
  if (curve > 0 && !(frame > 0)) out.faces = out.faces.map((f) => ({ ...f, mat: f.mat + ROUND }));
  return { mesh: out, src };
};

const cache = new WeakMap(); // (a changed model is a new mesh; a changed form or stand is another key)
export const shownOf = (o) => {
  if (!hasForm(o)) return { mesh: o.mesh, src: null };
  const key = JSON.stringify([o.form, o.foot, o.up, o.mesh.faces.reduce((s, f, i) => (f.open ? `${s},${i}` : s), '')]);
  const had = cache.get(o.mesh);
  if (had?.key === key) return had.made;
  const made = make(o);
  cache.set(o.mesh, { key, made });
  return made;
};

/** The model as plain geometry, its form worked in (before the blade cuts it). */
export const baked = (o) => {
  if (!hasForm(o)) return o.mesh;
  const { mesh } = shownOf(o);
  return { positions: mesh.positions, faces: mesh.faces.map(({ v, mat }) => ({ v: [...v], mat: mat.endsWith(ROUND) ? mat.slice(0, -1) : mat })) };
};

// ---- the tools: each gives the model's new { mesh, form }, or null when it cannot be done

const formed = (o, form, mesh = o.mesh) => ({ mesh, form });
/** Smooth (again: as it was). */
export const toggleCurve = (o) => {
  const { curve, ...rest } = o.form ?? {};
  return formed(o, curve > 0 ? rest : { ...rest, curve: 1 });
};
/** A frame of its edges (again: as it was); the walls go. */
export const toggleFrame = (o) => {
  const { frame, thick: _t, ...rest } = o.form ?? {};
  const mesh = { positions: o.mesh.positions, faces: o.mesh.faces.map(({ open: _o, ...f }) => f) };
  return frame > 0 ? formed(o, rest) : formed(o, { ...rest, frame: BEAM }, mesh);
};
/** Hollow, the face `fi` open (an open one: closed again; the last one closed: solid). Null: a last face stays. */
export const toggleOpen = (o, fi) => {
  const { frame: _f, thick, ...rest } = o.form ?? {};
  const faces = o.mesh.faces.map(({ open, ...f }, i) => ((i === fi ? !open : open) ? { ...f, open: true } : f));
  if (faces.every((f) => f.open)) return null;
  const mesh = { positions: o.mesh.positions, faces };
  return formed(o, faces.some((f) => f.open) ? { ...rest, thick: thick ?? WALL } : rest, mesh);
};
/** What the ↕ of a tool changes, k times as much. */
export const FORM_KEY = { curve: 'curve', wall: 'thick', frame: 'frame' };
export const tuned = (form, tool, k) => {
  const key = FORM_KEY[tool];
  const v = form[key] * k;
  return { ...form, [key]: key === 'curve' ? Math.max(0.1, Math.min(1, v)) : clampThick(v) };
};
/** The form of the model sized k times: its walls and beams grow with it. */
export const sizedForm = (form, k) => {
  if (!form) return form;
  const out = { ...form };
  for (const key of ['thick', 'frame']) if (out[key] > 0) out[key] = clampThick(out[key] * k);
  return out;
};

// ---- the text

export const TEXT_MAX = 40;
const TEXT_H = 0.4;
const TEXT_W = 3.2; // (a longer one is made smaller: it stays on the workbench)
/** A text standing on a surface: its foot (the middle of its line) at `at`, up `n`, reading along `u`. Null: nothing to write. */
export const textAt = (text, at, n, u, mat) => {
  const line = [...text.trim()].slice(0, TEXT_MAX).join('');
  if (!line) return null;
  const flat = textMesh(line, { origin: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1], height: 1 }, { mat });
  if (!flat.faces.length) return null;
  const b = G.boundsOf(flat);
  const h = Math.min(TEXT_H, TEXT_W / (b.hi[0] - b.lo[0]));
  const x = perp(n, u);
  const z = cross(x, n); // (toward the reader)
  return {
    positions: flat.positions.map((p) => add(at, add(mul(x, (p[0] - b.center[0]) * h), add(mul(n, (p[1] - b.lo[1]) * h), mul(z, (p[2] - b.center[2]) * h))))),
    faces: flat.faces.map((f) => ({ v: [...f.v], mat })),
  };
};
