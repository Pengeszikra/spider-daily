// Free modelling, the Spider Paint way: a part taken off the grid becomes a free shape, and its points, lines and faces can be
// selected (1 / 2 / 3), grabbed (G), scaled (S), extruded (E) and loop cut (Ctrl+R).
//
// A working shape is { pos: [[x, y, z], …], faces: [{ v: [point indices, CCW from outside], k: colour, m: material }, …] }.
// Every operation here returns a new shape and leaves the old one as it was (undo keeps the old ones).

const ek = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0];
};

export const copyShape = (w) => ({ pos: w.pos.map((p) => [...p]), faces: w.faces.map((f) => ({ ...f, v: [...f.v] })) });

/** The normal of a face (Newell's method: right for any flat polygon, CCW from outside). */
export const normalOf = (w, f) => {
  const n = [0, 0, 0];
  const v = f.v;
  for (let i = 0; i < v.length; i++) {
    const a = w.pos[v[i]];
    const b = w.pos[v[(i + 1) % v.length]];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return unit(n);
};

export const centroid = (w, idx) => {
  const c = [0, 0, 0];
  for (const i of idx) for (let a = 0; a < 3; a++) c[a] += w.pos[i][a] / idx.length;
  return c;
};

/** Every line of the shape once: [a, b] and the faces that have it. */
export const edgesOf = (w) => {
  const m = new Map();
  w.faces.forEach((f, fi) =>
    f.v.forEach((a, i) => {
      const b = f.v[(i + 1) % f.v.length];
      const k = ek(a, b);
      if (!m.has(k)) m.set(k, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
      m.get(k).faces.push(fi);
    }),
  );
  return m;
};

/** The points a selection moves: its points, the ends of its lines, the corners of its faces. */
export const pointsOf = (w, sel) => {
  const out = new Set();
  if (sel.kind === 'vertex') sel.items.forEach((i) => out.add(i));
  else if (sel.kind === 'edge') sel.items.forEach((k) => k.split(',').forEach((i) => out.add(Number(i))));
  else sel.items.forEach((fi) => w.faces[fi]?.v.forEach((i) => out.add(i)));
  return [...out];
};

export const movePoints = (w, idx, delta) => {
  const out = copyShape(w);
  for (const i of idx) out.pos[i] = add(out.pos[i], delta);
  return out;
};

export const scalePoints = (w, idx, center, k) => {
  const out = copyShape(w);
  for (const i of idx) out.pos[i] = add(center, mul(sub(out.pos[i], center), k));
  return out;
};

/**
 * E: the selected faces pulled out as one region. Its points are doubled; the faces take the new ones, and every line on the
 * region's border gets a side wall between the old and the new points. The new points still sit on the old ones: the grab
 * that follows moves them out (along `normal`, the region's mean normal). Returns the shape, the new points and the normal.
 */
export const extrudeFaces = (w, faceIdx) => {
  const out = copyShape(w);
  const picked = new Set(faceIdx);
  const edges = edgesOf(w);
  const twin = new Map();
  const twinOf = (i) => {
    if (!twin.has(i)) twin.set(i, out.pos.push([...w.pos[i]]) - 1);
    return twin.get(i);
  };
  let normal = [0, 0, 0];
  for (const fi of picked) normal = add(normal, normalOf(w, w.faces[fi]));
  for (const fi of picked) {
    const f = w.faces[fi];
    f.v.forEach((a, i) => {
      const b = f.v[(i + 1) % f.v.length];
      const inside = edges.get(ek(a, b)).faces.filter((g) => picked.has(g)).length > 1;
      // a border line a -> b of the region: the wall a, b, b', a' faces out (it runs b' -> a' against the moved face)
      if (!inside) out.faces.push({ v: [a, b, twinOf(b), twinOf(a)], k: f.k, m: f.m });
    });
  }
  for (const fi of picked) out.faces[fi] = { ...w.faces[fi], v: w.faces[fi].v.map(twinOf) };
  return { shape: out, moved: [...twin.values()], normal: unit(normal) };
};

/**
 * E on lines: each selected line is pulled out into a face (four corners), on the side of the line's one face (a line on the
 * border of an open shape) or, inside the shape, as a fin. Returns the new points to grab.
 */
export const extrudeLines = (w, keys) => {
  const out = copyShape(w);
  const edges = edgesOf(w);
  const twin = new Map();
  const twinOf = (i) => {
    if (!twin.has(i)) twin.set(i, out.pos.push([...w.pos[i]]) - 1);
    return twin.get(i);
  };
  let normal = [0, 0, 0];
  for (const key of keys) {
    const e = edges.get(key);
    if (!e) continue;
    // keep the winding of the line's (first) face, so the new face continues it
    const f = w.faces[e.faces[0]];
    const i = f.v.indexOf(e.a);
    const forward = f.v[(i + 1) % f.v.length] === e.b;
    const [a, b] = forward ? [e.a, e.b] : [e.b, e.a];
    out.faces.push({ v: [b, a, twinOf(a), twinOf(b)], k: f.k, m: f.m });
    normal = add(normal, normalOf(w, f));
  }
  return { shape: out, moved: [...twin.values()], normal: unit(normal) };
};

/**
 * Ctrl+R: a loop cut across the ring of four-cornered faces the line (a, b) is on. The ring is walked both ways from the line
 * (each quad hands over to the one across its opposite line) until it closes or meets a face that is not four-cornered; every
 * line crossed gets a point at `t` along it, every quad on the ring is split in two, and a face at an open end that has a cut
 * line takes the new point into its outline (it stays flat). Returns null when the line has no quad.
 */
export const loopCut = (w, a, b, t = 0.5) => {
  const edges = edgesOf(w);
  const start = edges.get(ek(a, b));
  if (!start) return null;
  const isQuad = (fi) => w.faces[fi].v.length === 4;
  if (!start.faces.some(isQuad)) return null;
  const opposite = (fi, key) => {
    const v = w.faces[fi].v;
    for (let i = 0; i < 4; i++) if (ek(v[i], v[(i + 1) % 4]) === key) return ek(v[(i + 2) % 4], v[(i + 3) % 4]);
    return null;
  };
  // walk: from a line through a quad to its opposite line, on and on
  const ringFaces = new Set();
  const ringEdges = [ek(a, b)];
  const seen = new Set(ringEdges);
  for (const first of start.faces.filter(isQuad)) {
    let fi = first;
    let key = ek(a, b);
    while (fi !== undefined && isQuad(fi) && !ringFaces.has(fi)) {
      ringFaces.add(fi);
      const next = opposite(fi, key);
      if (!next) break;
      if (!seen.has(next)) {
        seen.add(next);
        ringEdges.push(next);
      }
      key = next;
      fi = edges.get(next).faces.find((g) => g !== fi);
    }
  }
  const out = copyShape(w);
  // the new points: one per ring line, at t from its lower end (a ring line keeps its direction along the ring: from the
  // start line's side; for a smooth cut at 0.5 the direction does not matter)
  const mid = new Map();
  for (const key of ringEdges) {
    const [p, q] = key.split(',').map(Number);
    mid.set(key, out.pos.push(add(w.pos[p], mul(sub(w.pos[q], w.pos[p]), t))) - 1);
  }
  const faces = [];
  w.faces.forEach((f, fi) => {
    if (ringFaces.has(fi)) {
      const v = f.v;
      // the two cut lines of this quad: (v0 v1) and (v2 v3), or (v1 v2) and (v3 v0)
      const r = mid.has(ek(v[0], v[1])) && mid.has(ek(v[2], v[3])) ? 0 : 1;
      const p0 = v[r], p1 = v[(r + 1) % 4], p2 = v[(r + 2) % 4], p3 = v[(r + 3) % 4];
      const m01 = mid.get(ek(p0, p1));
      const m23 = mid.get(ek(p2, p3));
      faces.push({ ...f, v: [p0, m01, m23, p3] }, { ...f, v: [m01, p1, p2, m23] });
      return;
    }
    // a face beside the ring (an end of an open ring, or a cap): take the new points into its outline
    const v = [];
    f.v.forEach((p, i) => {
      v.push(p);
      const m = mid.get(ek(p, f.v[(i + 1) % f.v.length]));
      if (m !== undefined) v.push(m);
    });
    faces.push({ ...f, v });
  });
  out.faces = faces;
  return { shape: out, ring: ringEdges.map((key) => mid.get(key)) };
};

/** X: the selected faces taken away (the points nobody uses any more are dropped when the shape is stored). */
export const deleteFaces = (w, faceIdx) => {
  const gone = new Set(faceIdx);
  const out = copyShape(w);
  out.faces = out.faces.filter((_, fi) => !gone.has(fi));
  return out;
};

/** Turn a shape a quarter about the vertical axis through `center`. */
export const turnShape = (w, center) => {
  const out = copyShape(w);
  out.pos = out.pos.map(([x, y, z]) => [center[0] - (z - center[2]), y, center[2] + (x - center[0])]);
  return out;
};

/** The nearest point (of `idx`) to the screen point, with project(p) -> { x, y }. */
export const nearestPoint = (w, idx, project, x, y) => {
  let best = -1;
  let bd = Infinity;
  for (const i of idx) {
    const s = project(w.pos[i]);
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bd) (bd = d), (best = i);
  }
  return best;
};

/** The nearest line of a face to the screen point: its key. */
export const nearestLine = (w, f, project, x, y) => {
  let best = null;
  let bd = Infinity;
  f.v.forEach((a, i) => {
    const b = f.v[(i + 1) % f.v.length];
    const p = project(w.pos[a]);
    const q = project(w.pos[b]);
    const dx = q.x - p.x, dy = q.y - p.y;
    const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(p.x + dx * t - x, p.y + dy * t - y);
    if (d < bd) (bd = d), (best = ek(a, b));
  });
  return best;
};

export { ek as lineKey, cross, unit, sub, add, mul, len };
