// Spider Daily's geometry: the workbench, the four basic meshes, and what the tools do to a mesh (cut, push out a face,
// size a face, a sketched shape made solid). A mesh is 3Draft's { positions: [[x, y, z]], faces: [{ v: [...], mat }] },
// faces counter-clockwise seen from outside. Units are metres.

// ---- vectors

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0];
};
export const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
/** `v` turned round the unit `axis` (through the origin) by `ang` radians (Rodrigues). */
export const turn = (v, axis, ang) => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
};
/** The axis in the plane square to `n` nearest `want`. */
export const perp = (n, want) => {
  const u = sub(want, mul(n, dot(want, n)));
  if (len(u) > 1e-9) return norm(u);
  const h = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  return norm(sub(h, mul(n, dot(h, n))));
};
/** The turn taking unit `a` onto unit `b`: { axis, ang }, or null when they are the same. */
export const turnBetween = (a, b) => {
  const c = cross(a, b);
  const s = len(c);
  const ang = Math.atan2(s, dot(a, b));
  if (Math.abs(ang) < 1e-9) return null;
  if (s < 1e-9) return { axis: perp(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]), ang };
  return { axis: mul(c, 1 / s), ang };
};

export const newell = (pts) => {
  const n = [0, 0, 0];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
};
export const facePoints = (m, f) => f.v.map((i) => m.positions[i]);
export const faceNormalOf = (m, f) => norm(newell(facePoints(m, f)));
export const centroid = (pts) => mul(pts.reduce((t, p) => add(t, p), [0, 0, 0]), 1 / Math.max(1, pts.length));
export const cloneMesh = (m) => ({ positions: m.positions.map((p) => [...p]), faces: m.faces.map((f) => ({ ...f, v: [...f.v] })) });
export const mapPoints = (m, fn) => ({ positions: m.positions.map(fn), faces: m.faces.map((f) => ({ ...f, v: [...f.v] })) });
export const boundsOf = (m) => {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of m.positions) for (let i = 0; i < 3; i++) ((lo[i] = Math.min(lo[i], p[i])), (hi[i] = Math.max(hi[i], p[i])));
  const center = mul(add(lo, hi), 0.5);
  return { lo, hi, center, radius: len(sub(hi, center)) };
};

// ---- the workbench and the basic meshes

/** The flat workbench: a 4 × 4 m board, its top at y = 0. */
export const WORKBENCH = { half: 2, thick: 0.08 };
export const workbench = () => {
  const { half: h, thick: t } = WORKBENCH;
  return local(boxLocal(2 * h, t, 2 * h, 'workbench'), [0, -t, 0], [0, 1, 0], [1, 0, 0]);
};

/** A box standing on its foot at the origin: x across, y up, z across. */
export const boxLocal = (sx, sy, sz, mat) => {
  const [x, z] = [sx / 2, sz / 2];
  const positions = [[-x, 0, -z], [x, 0, -z], [x, sy, -z], [-x, sy, -z], [-x, 0, z], [x, 0, z], [x, sy, z], [-x, sy, z]];
  const faces = [[4, 5, 6, 7], [1, 0, 3, 2], [1, 2, 6, 5], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]].map((v) => ({ v, mat }));
  return { positions, faces };
};

/** A cylinder (a column) on its foot: `n` sides, radius r, height h. */
export const cylinderLocal = (r, h, n, mat) => {
  const positions = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    positions.push([Math.cos(a) * r, 0, -Math.sin(a) * r], [Math.cos(a) * r, h, -Math.sin(a) * r]);
  }
  const faces = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push({ v: [2 * i, 2 * j, 2 * j + 1, 2 * i + 1], mat });
  }
  faces.push({ v: Array.from({ length: n }, (_, i) => 2 * i + 1), mat }); // the top, counter-clockwise from above
  faces.push({ v: Array.from({ length: n }, (_, i) => 2 * (n - 1 - i)), mat }); // the bottom, from below
  return { positions, faces };
};

/** A sphere resting on its foot: `seg` round, `rings` from pole to pole. */
export const sphereLocal = (r, seg, rings, mat) => {
  const positions = [[0, 0, 0]];
  for (let k = 1; k < rings; k++) {
    const t = (k / rings) * Math.PI;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      positions.push([Math.sin(t) * Math.cos(a) * r, r - Math.cos(t) * r, -Math.sin(t) * Math.sin(a) * r]);
    }
  }
  positions.push([0, 2 * r, 0]);
  const top = positions.length - 1;
  const at = (k, i) => 1 + (k - 1) * seg + (i % seg);
  const faces = [];
  for (let i = 0; i < seg; i++) faces.push({ v: [0, at(1, i + 1), at(1, i)], mat });
  for (let k = 1; k < rings - 1; k++) for (let i = 0; i < seg; i++) faces.push({ v: [at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i)], mat });
  for (let i = 0; i < seg; i++) faces.push({ v: [at(rings - 1, i), at(rings - 1, i + 1), top], mat });
  // (the bottom cap's winding: the triangles round the lowest point face down)
  for (const f of faces) {
    const p = f.v.map((i) => positions[i]);
    const c = centroid(p);
    if (dot(newell(p), sub(c, [0, r, 0])) < 0) f.v.reverse();
  }
  return { positions, faces };
};

/** A mesh made in its own frame (x along u, y along n, z along u × n... see below) put at `at` with up `n`. */
export const local = (m, at, n, u) => {
  const w = cross(u, n); // (x, y, z) -> u, n, w keeps the right hand: u × n = w? x × y = z needs u × n = w
  return mapPoints(m, (p) => add(at, add(mul(u, p[0]), add(mul(n, p[1]), mul(w, p[2])))));
};

export const SHAPES = {
  kocka: { name: 'cube', make: (mat) => boxLocal(0.5, 0.5, 0.5, mat) },
  hasab: { name: 'block', make: (mat) => boxLocal(0.35, 1, 0.35, mat) },
  oszlop: { name: 'column', make: (mat) => cylinderLocal(0.16, 1.2, 16, mat) },
  gomb: { name: 'sphere', make: (mat) => sphereLocal(0.3, 16, 10, mat) },
  henger: { name: 'cylinder', make: (mat) => cylinderLocal(0.2, 0.5, 16, mat) },
};

/** A cone (a pencil's tip) on its foot: `n` sides, radius r, height h. */
export const coneLocal = (r, h, n, mat) => {
  const positions = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    positions.push([Math.cos(a) * r, 0, -Math.sin(a) * r]);
  }
  positions.push([0, h, 0]);
  const faces = [];
  for (let i = 0; i < n; i++) faces.push({ v: [i, (i + 1) % n, n], mat });
  faces.push({ v: Array.from({ length: n }, (_, i) => n - 1 - i), mat });
  return { positions, faces };
};
/** One of the basic meshes standing on a surface: its foot at `at`, its up `n`, turned so its x runs along `u`. */
export const shapeAt = (kind, at, n, u, mat) => local(SHAPES[kind].make(mat), at, n, perp(n, u));

// ---- checks

/** Closed: every line used once each way. */
export const closed = (m) => {
  const dir = new Map();
  for (const f of m.faces) for (let k = 0; k < f.v.length; k++) {
    const key = `${f.v[k]},${f.v[(k + 1) % f.v.length]}`;
    dir.set(key, (dir.get(key) ?? 0) + 1);
  }
  if (!m.faces.length) return false;
  for (const [key, c] of dir) {
    const [a, b] = key.split(',');
    if (c !== 1 || dir.get(`${b},${a}`) !== 1) return false;
  }
  return true;
};
/** The signed volume (positive for a closed mesh facing out). */
export const volume = (m) => {
  let v = 0;
  for (const f of m.faces) {
    const p = facePoints(m, f);
    for (let i = 1; i < p.length - 1; i++) v += dot(p[0], cross(p[i], p[i + 1]));
  }
  return v / 6;
};
const area = (m) => {
  let a = 0;
  for (const f of m.faces) {
    const p = facePoints(m, f);
    for (let i = 1; i < p.length - 1; i++) a += len(cross(sub(p[i], p[0]), sub(p[i + 1], p[0]))) / 2;
  }
  return a;
};
/** How much of it there is: a closed mesh's volume, else its area as a thin plate. */
export const measure = (m) => (closed(m) ? Math.abs(volume(m)) : area(m) * 1e-3);

/** The face of the mesh a point is nearest to (by the faces' planes, then their middles). */
export const nearestFace = (m, p) => {
  let best = 0;
  let bd = Infinity;
  m.faces.forEach((f, i) => {
    const pts = facePoints(m, f);
    const c = centroid(pts);
    const n = norm(newell(pts));
    const d = Math.abs(dot(sub(p, c), n)) + len(sub(p, c)) * 0.1;
    if (d < bd) ((bd = d), (best = i));
  });
  return best;
};

// ---- 2D helpers

/** Ear clipping of a simple counter-clockwise polygon; points standing on another (a bridge into a hole) block no ear. */
export const earClip = (p) => {
  const n = p.length;
  const idx = Array.from({ length: n }, (_, i) => i);
  const out = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12;
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n + 10) {
    const m = idx.length;
    let cut = false;
    for (let i = 0; i < m; i++) {
      const [ia, ib, ic] = [idx[(i + m - 1) % m], idx[i], idx[(i + 1) % m]];
      const [a, b, c] = [p[ia], p[ib], p[ic]];
      if (cr(a, b, c) <= 1e-15) continue;
      const blocked = idx.some((j) => {
        const q = p[j];
        return j !== ia && j !== ib && j !== ic && !same(q, a) && !same(q, b) && !same(q, c) && cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0;
      });
      if (blocked) continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length >= 3) for (let k = 1; k < idx.length - 1; k++) out.push([idx[0], idx[k], idx[k + 1]]);
  return out;
};
const area2 = (p) => p.reduce((a, q, k) => {
  const r = p[(k + 1) % p.length];
  return a + q[0] * r[1] - r[0] * q[1];
}, 0);
/** Douglas–Peucker: the polyline with fewer points, none further than `tol` from it. */
export const simplify = (pts, tol) => {
  if (pts.length < 3) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1;
    let bd = tol;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pts[a], pts[b]);
      if (d > bd) ((bd = d), (best = i));
    }
    if (best >= 0) ((keep[best] = true), stack.push([a, best], [best, b]));
  }
  return pts.filter((_, i) => keep[i]);
};
export const segDist = (p, a, b) => {
  const [vx, vy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = vx * vx + vy * vy;
  const t = l2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t);
};
/** Two sides of the closed polygon cross (sides that share a point are not counted). */
export const selfCrossing = (p) => {
  const n = p.length;
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]];
      if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) return true;
    }
  return false;
};

/** The plane's 2D frame: e1, e2 with e1 × e2 = n. */
export const frame2 = (n) => {
  const h = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1 = norm(cross(h, n));
  return { e1, e2: cross(n, e1) };
};

// ---- the blade: a plane cut

/** The cut faces of one side: its open rim (on the plane) chained into loops, holes bridged in, each loop ear-clipped. */
const caps = (pos, faces, out, mat) => {
  const dir = new Set();
  for (const f of faces) for (let k = 0; k < f.v.length; k++) dir.add(`${f.v[k]},${f.v[(k + 1) % f.v.length]}`);
  const next = new Map();
  for (const key of dir) {
    const [a, b] = key.split(',').map(Number);
    if (!dir.has(`${b},${a}`)) {
      if (!next.has(b)) next.set(b, []);
      next.get(b).push(a);
    }
  }
  const loops = [];
  for (;;) {
    let start = null;
    for (const [k, v] of next) if (v.length) ((start = k), 0);
    if (start === null) break;
    const lp = [start];
    let at = start;
    for (;;) {
      const v = next.get(at);
      if (!v || !v.length) break;
      const nx = v.pop();
      if (nx === start) break;
      lp.push(nx);
      at = nx;
      if (lp.length > pos.length + 2) break;
    }
    if (lp.length >= 3) loops.push(lp);
  }
  const { e1, e2 } = frame2(out);
  const flat = (i) => [dot(pos[i], e1), dot(pos[i], e2)];
  const inside = (pt, lp) => {
    let c = false;
    for (let k = 0; k < lp.length; k++) {
      const [a, b] = [flat(lp[k]), flat(lp[(k + 1) % lp.length])];
      if (a[1] > pt[1] !== b[1] > pt[1] && pt[0] < a[0] + ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1])) c = !c;
    }
    return c;
  };
  const outers = loops.filter((l) => area2(l.map(flat)) > 0);
  for (const h of loops.filter((l) => area2(l.map(flat)) <= 0)) {
    const oi = outers.findIndex((o) => inside(flat(h[0]), o));
    if (oi < 0) continue;
    let hk = 0;
    h.forEach((i, k) => (flat(i)[0] > flat(h[hk])[0] ? (hk = k) : 0));
    const hp = flat(h[hk]);
    const o = outers[oi];
    let ok = 0;
    o.forEach((i, k) => {
      const [q, r] = [flat(i), flat(o[ok])];
      if ((q[0] - hp[0]) ** 2 + (q[1] - hp[1]) ** 2 < (r[0] - hp[0]) ** 2 + (r[1] - hp[1]) ** 2) ok = k;
    });
    const merged = o.slice(0, ok + 1);
    for (let j = 0; j <= h.length; j++) merged.push(h[(hk + j) % h.length]);
    merged.push(o[ok], ...o.slice(ok + 1));
    outers[oi] = merged;
  }
  const res = [];
  for (const lp of outers)
    for (const t of earClip(lp.map(flat))) {
      let v = [lp[t[0]], lp[t[1]], lp[t[2]]];
      const tn = cross(sub(pos[v[1]], pos[v[0]]), sub(pos[v[2]], pos[v[0]]));
      if (dot(tn, out) < 0) v = [v[0], v[2], v[1]];
      res.push({ v, mat });
    }
  return res;
};

export const compact = (pos, faces) => {
  const map = new Map();
  const positions = [];
  const out = faces.map((f) => ({
    ...f,
    v: f.v.map((i) => {
      if (!map.has(i)) ((map.set(i, positions.length)), positions.push(pos[i]));
      return map.get(i);
    }),
  }));
  return { positions, faces: out };
};

/**
 * The mesh cut by the plane through `at` with normal `n`: { front, back } (the side n points to, the other); throws when the
 * plane misses it. A closed mesh gives closed halves, the cut face in `mat`; an open one is only split.
 */
export const cut = (m, at, n, mat) => {
  n = norm(n);
  const eps = 1e-9 * Math.max(1, boundsOf(m).radius);
  const d = m.positions.map((p) => dot(sub(p, at), n));
  if (d.every((x) => x >= -eps) || d.every((x) => x <= eps)) throw new Error('the blade does not go through it');
  const solid = closed(m);
  const pos = m.positions.map((p) => [...p]);
  const cuts = new Map();
  const atCut = (i, j) => {
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    if (!cuts.has(key)) {
      const t = d[i] / (d[i] - d[j]);
      pos.push(lerp(m.positions[i], m.positions[j], t));
      cuts.set(key, pos.length - 1);
    }
    return cuts.get(key);
  };
  const front = [];
  const back = [];
  for (const f of m.faces) {
    const ds = f.v.map((i) => d[i]);
    if (ds.every((x) => x >= -eps)) {
      front.push(f);
      continue;
    }
    if (ds.every((x) => x <= eps)) {
      back.push(f);
      continue;
    }
    const fp = [];
    const bp = [];
    for (let k = 0; k < f.v.length; k++) {
      const [i, j] = [f.v[k], f.v[(k + 1) % f.v.length]];
      const [di, dj] = [d[i], d[j]];
      if (di >= -eps) fp.push(i);
      if (di <= eps) bp.push(i);
      if ((di > eps && dj < -eps) || (di < -eps && dj > eps)) {
        const x = atCut(i, j);
        fp.push(x);
        bp.push(x);
      }
    }
    if (fp.length >= 3) front.push({ ...f, v: fp });
    if (bp.length >= 3) back.push({ ...f, v: bp });
  }
  if (solid) {
    const cf = caps(pos, front, mul(n, -1), mat);
    const cb = caps(pos, back, n, mat);
    front.push(...cf);
    back.push(...cb);
  }
  return { front: compact(pos, front), back: compact(pos, back) };
};

// ---- the face gizmo: push a face out, size it

/**
 * Face `fi` pushed out: its points doubled, a side face along each of its lines, the face itself on the new points.
 * Returns { mesh, ring (the new points' indices, in the face's order), base (their places before the push) }.
 */
export const extrudeFace = (m, fi) => {
  const out = cloneMesh(m);
  const f = out.faces[fi];
  const ring = f.v.map((i) => {
    out.positions.push([...out.positions[i]]);
    return out.positions.length - 1;
  });
  const k = f.v.length;
  const { open: _open, ...wall } = f; // (an open face of a hollow model stays open further out, on new walls)
  for (let j = 0; j < k; j++) out.faces.push({ ...wall, v: [f.v[j], f.v[(j + 1) % k], ring[(j + 1) % k], ring[j]] });
  out.faces[fi] = { ...f, v: [...ring] };
  return { mesh: out, ring, base: ring.map((i) => [...out.positions[i]]) };
};

// ---- the sketch: a closed stroke made solid

/**
 * A closed outline on a plane (points in 3D on the plane with normal n) made a solid `h` high along n: the outline
 * simplified, counter-clockwise seen from n, the top and the bottom as one face each and a side face per line. Null when it
 * is too small or crosses itself.
 */
export const solidFromOutline = (pts, n, h, mat, tol) => {
  n = norm(n);
  const { e1, e2 } = frame2(n);
  const o = pts[0];
  let flat = pts.map((p) => [dot(sub(p, o), e1), dot(sub(p, o), e2)]);
  flat = simplify([...flat, flat[0]], tol).slice(0, -1);
  if (flat.length < 3) return null;
  if (area2(flat) < 0) flat.reverse();
  if (Math.abs(area2(flat)) / 2 < tol * tol * 2 || selfCrossing(flat)) return null;
  const k = flat.length;
  const at = (q, up) => add(add(o, add(mul(e1, q[0]), mul(e2, q[1]))), mul(n, up));
  const positions = [...flat.map((q) => at(q, 0)), ...flat.map((q) => at(q, h))];
  const faces = [{ v: Array.from({ length: k }, (_, i) => k - 1 - i), mat }, { v: Array.from({ length: k }, (_, i) => k + i), mat }];
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    faces.push({ v: [i, j, k + j, k + i], mat });
  }
  return { mesh: { positions, faces }, outline: flat.map((q) => at(q, 0)) };
};
/** The sketched solid again at another height (its outline kept). */
export const outlineSolid = (outline, n, h, mat) => {
  const k = outline.length;
  const positions = [...outline.map((p) => [...p]), ...outline.map((p) => add(p, mul(n, h)))];
  const faces = [{ v: Array.from({ length: k }, (_, i) => k - 1 - i), mat }, { v: Array.from({ length: k }, (_, i) => k + i), mat }];
  for (let i = 0; i < k; i++) faces.push({ v: [i, (i + 1) % k, k + ((i + 1) % k), k + i], mat });
  return { positions, faces };
};

// ---- the katana (the blade, drawn as lines)

/** The katana's lines: lying with its edge on the surface at `f`, `n` up, `u` toward the tip, `l` long. */
export const katanaLines = (f, n, u, l) => {
  const w = cross(u, n);
  const p = (x, y, z) => add(f, add(mul(u, x), add(mul(n, y), mul(w, z))));
  const [x0, x1, nn] = [-0.3 * l, 0.5 * l, 12];
  const hb = 0.045 * l;
  const edge = [];
  const spine = [];
  for (let k = 0; k <= nn; k++) {
    const s = k / nn;
    const x = x0 + (x1 - x0) * s;
    const e = (0.2 * x * x) / l;
    const tip = Math.max(0, (s - 0.875) / 0.125);
    const raise = hb * (1 - Math.sqrt(Math.max(0, 1 - tip * tip)));
    edge.push(p(x, e + raise, 0));
    spine.push(p(x, e + hb, 0));
  }
  const g0 = p(x0, (0.2 * x0 * x0) / l + hb / 2, 0);
  const back = norm(sub(mul(n, -0.4 * (x0 / l)), u));
  const up2 = norm(sub(n, mul(back, dot(n, back))));
  const along = (d, h, s = 0) => add(g0, add(mul(back, d), add(mul(up2, h), mul(w, s))));
  const guard = [along(0.006 * l, 0.06 * l, 0), along(0.006 * l, -0.06 * l, 0)];
  const grip = [along(0.012 * l, 0.02 * l), along(0.25 * l, 0.02 * l), along(0.25 * l, -0.02 * l), along(0.012 * l, -0.02 * l), along(0.012 * l, 0.02 * l)];
  return { steel: [edge, spine, [edge[0], spine[0]]], hilt: [guard, grip] };
};
