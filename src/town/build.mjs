// The town builder's geometry (/build): a PLAN (what stands where, a small text map) + a KIT (the style: colours, parts, rules) → meshes and part copies.
// Both are plain data. The parts have sockets: they say what may be built on them (src/sockets/).
export const C = 4, SUB = 5, WATER = -0.45;
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const GROUND = { '~': 'water', '.': 'meadow', '=': 'road', n: 'hill', M: 'rock' };
const LEVEL = { water: -1.5, meadow: 0, road: 0, hill: 2.2, rock: 5.5 }, AMP = { water: 0.35, meadow: 0.14, road: 0.02, hill: 0.4, rock: 1.7 };
export const MAT = { matt: 'town-matt', uveg: 'town-glass', feny: 'town-glow', viz: 'town-water', fem: 'town-metal' };
export const PALETTE = [
  { name: 'town-matt', metal: 0, rough: 0.92, emit: 0, alpha: 1, soft: 0 }, { name: 'town-glass', metal: 0.2, rough: 0.2, emit: 0, alpha: 1, soft: 0 },
  { name: 'town-glow', metal: 0, rough: 0.6, emit: 0.9, alpha: 1, soft: 0 }, { name: 'town-water', metal: 0.1, rough: 0.12, emit: 0.03, alpha: 0.72, soft: 0 },
  { name: 'town-metal', metal: 0.6, rough: 0.45, emit: 0, alpha: 1, soft: 0 }];

// ---- a random number that is always the same for the same place
export const hash = (...a) => { let h = 2166136261; for (const v of a) for (const c of String(v) + '|') h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; h = Math.imul(h, 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pickOf = (list, r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (t) => t * t * (3 - 2 * t);
const shade = (hex, k) => '#' + [1, 3, 5].map((i) => clamp(Math.round(parseInt(hex.slice(i, i + 2), 16) * k), 0, 255).toString(16).padStart(2, '0')).join('');

// ---- mesh builder: every face looks outward (n: the wanted direction)
const R3 = (v) => Math.round(v * 1000) / 1000;
class Mesh {
  constructor() { this.positions = []; this.faces = []; }
  face(pts, col, n) {
    pts = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-3; });
    if (pts.length < 3) return;
    const N = [0, 0, 0]; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; N[0] += (p[1] - q[1]) * (p[2] + q[2]); N[1] += (p[2] - q[2]) * (p[0] + q[0]); N[2] += (p[0] - q[0]) * (p[1] + q[1]); });
    if (Math.hypot(...N) < 1e-5) return;
    if (N[0] * n[0] + N[1] * n[1] + N[2] * n[2] < 0) pts.reverse();
    const b = this.positions.length; for (const p of pts) this.positions.push(p.map(R3));
    this.faces.push({ v: pts.map((_, i) => b + i), color: col.c, mat: col.m });
  }
  quad(a, b, c, d, col, n) { this.face([a, b, c], col, n); this.face([a, c, d], col, n); } // (for a quad that is not flat)
  solid(rings, col) { // a closed convex body of rings above each other
    const all = rings.flat(), c = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length), out = (pts) => [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length - c[k]);
    this.face([...rings[0]], col, out(rings[0])); this.face([...rings.at(-1)], col, out(rings.at(-1)));
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0, n = rings[r].length; i < n; i++) { const p = [rings[r][i], rings[r][(i + 1) % n], rings[r + 1][(i + 1) % n], rings[r + 1][i]]; this.face(p, col, out(p)); }
  }
  // a surface of faces in slightly different shades (tiles, reed, grass)
  panel(a, b, c, d, nu, nv, col, n, seed) { const P = (u, v) => [0, 1, 2].map((k) => lerp(lerp(a[k], b[k], u), lerp(d[k], c[k], u), v)); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.face([P(i / nu, j / nv), P((i + 1) / nu, j / nv), P((i + 1) / nu, (j + 1) / nv), P(i / nu, (j + 1) / nv)], { c: shade(col.c, 0.88 + 0.22 * hash(seed, i, j)), m: col.m }, n); }
}
const boxInto = (m, [w, h, d], [x, y, z], col) => m.solid([y, y + h].map((Y) => [[x - w / 2, Y, z - d / 2], [x + w / 2, Y, z - d / 2], [x + w / 2, Y, z + d / 2], [x - w / 2, Y, z + d / 2]]), col);

// ---- a part: a list of basic shapes [shape, colour, size, place, extra]
export const partMesh = (part, color) => {
  const m = new Mesh();
  for (const [shape, c, s, at = [0, 0, 0], extra] of part.shapes) {
    const col = color(c), [x, y, z] = at;
    if (shape === 'box') boxInto(m, s, at, col);
    else if (shape === 'cyl') { const [r, h, r2 = r] = s, n = extra ?? 8, ring = (q, Y) => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [x + Math.cos(a) * q, Y, z + Math.sin(a) * q]; }); m.solid([ring(r, y), ring(Math.max(r2, 0.004), y + h)], col); }
    else if (shape === 'gable') { const [w, h, d] = s; m.solid([-d / 2, d / 2].map((Z) => [[x - w / 2, y, z + Z], [x + w / 2, y, z + Z], [x, y + h, z + Z]]), col); }
    else if (shape === 'blob') { const [a, b, d] = s, n = 7, seed = `${x}${y}${z}${a}`; const ring = (f, r, k) => Array.from({ length: n }, (_, i) => { const t = ((i + (k % 2) / 2) / n) * Math.PI * 2, j = 0.86 + 0.26 * hash(seed, k, i); return [x + Math.cos(t) * a * r * j, y + b * f, z + Math.sin(t) * d * r * j]; });
      const rs = [[-0.75, 0.55], [-0.2, 0.98], [0.4, 0.86], [0.82, 0.42]].map(([f, r], k) => ring(f, r, k)), top = [x, y + b, z], bot = [x, y - b, z], O = (p) => { const q = [0, 1, 2].map((k) => p.reduce((t, v) => t + v[k], 0) / p.length); return [q[0] - x, q[1] - y, q[2] - z]; }, F = (p, k) => m.face(p, { c: shade(col.c, 0.84 + 0.3 * hash(seed, k, p[0][0])), m: col.m }, O(p));
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; F([rs[0][i], rs[0][j], bot], 9); F([rs[3][i], rs[3][j], top], 8); for (let k = 0; k < 3; k++) { F([rs[k][i], rs[k][j], rs[k + 1][i]], k); F([rs[k][j], rs[k + 1][j], rs[k + 1][i]], k + 4); } } }
    else if (shape === 'beam') { const a = at, b = extra, D = [0, 1, 2].map((k) => b[k] - a[k]), L = Math.hypot(...D), f = D.map((v) => v / L), up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; let r = X(f, up); const l = Math.hypot(...r); r = r.map((v) => v / l); const u = X(r, f), t = s / 2; m.solid([a, b].map((p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [0, 1, 2].map((k) => p[k] + r[k] * i * t + u[k] * j * t))), col); }
    else throw new Error(`unknown shape: ${shape}`);
  }
  return { positions: m.positions, faces: m.faces };
};

// ---- reading and checking a plan
export const parsePlan = (plan) => {
  if (plan.format !== 'spider-town-plan') throw new Error('not a spider-town-plan');
  const g = plan.ground, b = plan.build, n = g?.length; if (!n || b?.length !== n) throw new Error('ground and build have different numbers of rows');
  g.forEach((r, z) => { if (r.length !== n || b[z].length !== n) throw new Error(`row ${z + 1} is not ${n} long`); for (const c of r) if (!GROUND[c]) throw new Error(`unknown ground sign: ${c}`); for (const c of b[z]) if (!/[-t1-6A-F]/.test(c)) throw new Error(`unknown building sign: ${c}`); });
  const cell = (x, z) => { if (x < 0 || z < 0 || x >= n || z >= n) return null; const ground = GROUND[g[z][x]], c = b[z][x], kind = c === 't' ? 'tree' : /\d/.test(c) ? 'house' : /[A-F]/.test(c) ? 'tower' : null; return { x, z, ground, kind, floors: kind === 'house' ? +c : kind === 'tower' ? c.charCodeAt(0) - 62 : 0, base: ground === 'water' ? (kind === 'tree' ? -0.6 : 0.25) : LEVEL[ground] }; };
  return { n, cell };
};

export function build(plan, kit) {
  const { n, cell } = parsePlan(plan), seed = plan.seed ?? 1, half = (n * C) / 2, H = (...a) => hash(seed, ...a);
  const color = (c) => { const v = kit.colors[c]; if (!v) throw new Error(`missing colour: ${c}`); return typeof v === 'string' ? { c: v, m: 'town-matt' } : { c: v[0], m: MAT[v[1]] ?? v[1] }; };
  const cx = (x) => (x + 0.5) * C - half, meshes = [], places = [], stats = { rules: {}, parts: 0 };
  const isB = (k) => k === 'house' || k === 'tower', cls = (c) => (!c ? 'out' : c.kind ?? c.ground), arr = (v) => (Array.isArray(v) ? v : [v]);
  const topOf = (c) => c.base + c.floors * kit.floor;

  // ---- the ground, its layers, the water
  const N = n * SUB, amp = (c) => (isB(c.kind) ? 0 : AMP[c.ground]), noise = (i, j, k) => H('n', i, j, k) * 2 - 1;
  const h = (i, j) => { const f = (v) => { const u = v / SUB - 0.5, a = Math.floor(u); return [clamp(a, 0, n - 1), clamp(a + 1, 0, n - 1), sm(clamp((u - a - 0.28) / 0.44, 0, 1))]; }, [x0, x1, tx] = f(i), [z0, z1, tz] = f(j), v = (q) => lerp(lerp(q(cell(x0, z0)), q(cell(x1, z0)), tx), lerp(q(cell(x0, z1)), q(cell(x1, z1)), tx), tz); return v((c) => LEVEL[c.ground]) + v(amp) * noise(i, j, 0); };
  const hs = Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => h(i, j))), P = (i, j) => [(i * C) / SUB - half, hs[i][j], (j * C) / SUB - half];
  const T = new Mesh(), W = new Mesh();
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const c = cell(Math.floor(i / SUB), Math.floor(j / SUB)), y = [hs[i][j], hs[i + 1][j], hs[i + 1][j + 1], hs[i][j + 1]], steep = Math.max(...y) - Math.min(...y), mid = (y[0] + y[2]) / 2;
    const name = mid < -0.9 ? 'fenek' : mid < -0.12 ? 'part' : steep > 0.75 || (c.ground === 'rock' && !isB(c.kind)) ? 'szikla' : c.ground === 'road' ? 'ut' : c.kind === 'house' ? 'ut' : 'ret', col = color(name), k = 0.9 + 0.2 * H('t', i, j);
    const q = { c: shade(col.c, k), m: col.m }; T.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), q, [0, 1, 0]);
  }
  const LAY = [['fold1', -2.1], ['fold2', -3.4], ['fold3', -4.3], ['fold1', -5.6], ['fold4', -7.4]], deep = (i, j) => -7.6 - 1.6 * noiseB(i, j), noiseB = (i, j) => { const a = Math.floor(i / SUB), b = Math.floor(j / SUB), u = i / SUB - a, v = j / SUB - b, q = (p, r) => H('b', p, r); return lerp(lerp(q(a, b), q(a + 1, b), u), lerp(q(a, b + 1), q(a + 1, b + 1), u), v); };
  for (const [side, nrm] of [[(t) => [t, N], [0, 0, 1]], [(t) => [N, t], [1, 0, 0]], [(t) => [t, 0], [0, 0, -1]], [(t) => [0, t], [-1, 0, 0]]]) for (let t = 0; t < N; t++) {
    const A = side(t), B = side(t + 1), pa = P(...A), pb = P(...B), wave = (k, q) => LAY[k][1] + 0.45 * Math.sin(q[0] * 0.13 + q[1] * 0.17 + k * 2) + 0.25 * noise(q[0], q[1], k), at = (p, y) => [p[0], y, p[2]];
    let ya = pa[1], yb = pb[1];
    LAY.forEach(([name], k) => { const last = k === LAY.length - 1, na = last ? deep(...A) : Math.min(ya, wave(k, A)), nb = last ? deep(...B) : Math.min(yb, wave(k, B)), col = color(name); T.face([at(pa, ya), at(pb, yb), at(pb, nb), at(pa, na)], { c: shade(col.c, 0.86 + 0.28 * H('l', k, t)), m: col.m }, nrm); ya = na; yb = nb; });
    if (Math.min(pa[1], pb[1]) < WATER) W.face([at(pa, WATER), at(pb, WATER), at(pb, Math.min(pb[1], WATER)), at(pa, Math.min(pa[1], WATER))], color('viz'), nrm);
  }
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const q = (i, j) => [i * C - half, deep(i * SUB, j * SUB), j * C - half]; T.quad(q(a, b), q(a + 1, b), q(a + 1, b + 1), q(a, b + 1), color('fold4'), [0, -1, 0]); }
  for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) { let near = false; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) near ||= cell(x + i, z + j)?.ground === 'water'; if (near) { const a = x * C - half, b = z * C - half; W.face([[a, WATER, b], [a + C, WATER, b], [a + C, WATER, b + C], [a, WATER, b + C]], color('viz'), [0, 1, 0]); } }
  meshes.push({ name: 'terep', group: 'terep', mesh: T }); if (W.faces.length) meshes.push({ name: 'viz', group: 'terep', mesh: W });

  // ---- putting a part down; its sockets are built on
  // slots: every place on the walls, corners and roofs where a rule could put a part (also the ones left empty)
  const slots = {}; let slotOf = null;
  const place = (name, at, yaw, key, owner, scale = 1, depth = 0) => {
    if (slotOf) { const own = slots[owner] ??= new Map(), k = at.map((v) => v.toFixed(2)).join(); if (!own.has(k)) own.set(k, { at: at.map(R3), yaw: R3(yaw), scale, accepts: new Set() }); slotOf.forEach((a) => own.get(k).accepts.add(a)); return; }
    const part = kit.parts[name]; if (!part) throw new Error(`Hiányzó elem: ${name}`);
    places.push({ proto: name, at: at.map(R3), rot: [0, R3(yaw)], scale: R3(scale), owner }); stats.parts++;
    if (depth < 4) (part.sockets ?? []).forEach((s, i) => { if (H('s', key, i) < (s.chance ?? 1)) { const [x, y, z] = s.at, c = Math.cos(yaw), q = Math.sin(yaw); place(pickOf(s.accepts, H('a', key, i)), [at[0] + (c * x + q * z) * scale, at[1] + y * scale, at[2] + (-q * x + c * z) * scale], yaw + (s.turn ?? 0), `${key}/${i}`, owner, scale, depth + 1); } });
  };
  const rulesAt = Object.groupBy ? (a) => kit.rules.map((r, i) => ({ ...r, i })).filter((r) => r.at === a) : (a) => kit.rules.map((r, i) => ({ ...r, i })).filter((r) => r.at === a);
  const R = Object.fromEntries(['wall', 'corner', 'ridge', 'ridgeEnd', 'roof', 'edge', 'cell'].map((a) => [a, rulesAt(a)]));
  const has = (want, v) => want === undefined || arr(want).includes(v);
  const run = (at, ctx, key, owner, put, seen) => { let done = false; for (const r of R[at]) {
    if (!has(r.on, ctx.on) || !has(r.side, ctx.side) || !has(r.floor, ctx.floor) && !(ctx.floors1 && has(r.floor, 'ground')) || (r.minFloors ?? 0) > (ctx.floors ?? 0)) continue;
    if (r.near && !arr(r.near).some((q) => ctx.near?.includes(q))) continue;
    if (r.between && !ctx.between?.includes(r.between)) continue;
    if (at !== 'cell' && at !== 'edge') { slotOf = r.add; put(r, r.add[0]); slotOf = null; }
    if (done || r.once && seen?.has(r.i)) continue;
    if (H('r', r.i, key) >= (r.chance ?? 1)) continue;
    seen?.add(r.i); stats.rules[r.i] = (stats.rules[r.i] ?? 0) + 1; put(r, pickOf(r.add, H('p', r.i, key))); if (r.stop) done = true; } };

  // ---- buildings: a wall stands where the neighbour does not cover it
  const cells = []; for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) cells.push(cell(x, z));
  const wallCol = (c) => { let x = c.x, z = c.z; const v = pickOf(kit.walls, H('w', Math.floor(x / 2), Math.floor(z / 2))); return color(kit.mixWalls ? v : kit.walls[0]); };
  for (const c of cells) if (isB(c.kind)) {
    const M = new Mesh(), id = `${c.x},${c.z}`, tw = c.kind === 'tower', r = tw ? 1.6 : C / 2, X = cx(c.x), Z = cx(c.z), y0 = c.base, seen = new Set(), wall = tw ? color(kit.tower?.wall ?? kit.walls[0]) : wallCol(c), open = [];
    DIRS.forEach(([dx, dz], d) => {
      const nb = cell(c.x + dx, c.z + dz), hide = !tw && nb?.kind === 'house', F = (u, y, o = 0) => [X + dx * (r + o) + dz * u, y, Z + dz * (r + o) - dx * u], nr = [dx, 0, dz], yaw = Math.atan2(dx, dz), low = c.ground === 'water' ? y0 - 0.3 : Math.min(y0, nb ? nb.base : y0) - 1.2;
      open[d] = !hide;
      if (!hide || nb.base > y0 || nb.base < y0) M.face([F(-r, low), F(r, low), F(r, y0), F(-r, y0)], color('alap'), nr);
      for (let f = 0; f < c.floors; f++) {
        const a = y0 + f * kit.floor, b = a + kit.floor; if (hide && nb.base <= a + 0.01 && topOf(nb) >= b - 0.01) continue;
        const base = f === 0 && kit.plinth ? Math.min(kit.plinth, kit.floor) : 0;
        if (base) M.face([F(-r, a), F(r, a), F(r, a + base), F(-r, a + base)], color('labazat'), nr);
        M.face([F(-r, a + base), F(r, a + base), F(r, b), F(-r, b)], wall, nr);
        if (hide && topOf(nb) > a - 0.5 && nb.base <= a && kit.roof.type !== 'flat') continue; // (the neighbour's roof would cover it)
        run('wall', { on: c.kind, side: cls(nb), floor: f === 0 ? 'ground' : f === c.floors - 1 ? 'top' : 'middle', floors1: false, floors: c.floors }, `${id}/${d}/${f}`, id, (q, p) => place(p, F(0, a), yaw, `${id}/${d}/${f}/${q.i}`, id, tw ? 0.8 : 1), seen);
      }
    });
    DIRS.forEach(([dx, dz], d) => { const e = (d + 1) % 4; if (!open[d] || !open[e]) return; const [ex, ez] = DIRS[e]; for (let f = 0; f < c.floors; f++) run('corner', { on: c.kind, floor: f === 0 ? 'ground' : 'upper', floors: c.floors }, `${id}/${d}/${f}`, id, (q, p) => place(p, [X + (dx + ex) * r, y0 + f * kit.floor, Z + (dz + ez) * r], Math.atan2(dx, dz), `${id}/c${d}/${f}`, id)); });
    if (c.ground === 'water') for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) boxInto(M, [0.28, 2, 0.28], [X + i * r * 0.85, y0 - 2.1, Z + j * r * 0.85], color('fa'));
    if (tw) { const y = topOf(c), R0 = kit.tower ?? {}; if (R0.skirts) for (let f = 1; f < c.floors; f++) hip(M, X, Z, r + 0.7, r + 0.7, y0 + f * kit.floor - 0.25, 0.6, 0.3, 0.42, r - 0.02);
      if (R0.roof === 'crenel') { M.face([[X - r, y, Z - r], [X + r, y, Z - r], [X + r, y, Z + r], [X - r, y, Z + r]], color('teteje'), [0, 1, 0]); DIRS.forEach(([dx, dz]) => { for (const u of [-1.3, 0, 1.3]) boxInto(M, dx ? [0.35, 0.8, 0.7] : [0.7, 0.8, 0.35], [X + dx * (r + 0.05) + dz * u, y, Z + dz * (r + 0.05) - dx * u], wall); }); }
      else hip(M, X, Z, r + (R0.over ?? 0.5), r + (R0.over ?? 0.5), y, R0.rise ?? 4, R0.lift ?? 0, 1);
      if (R0.roof !== 'crenel') run('ridgeEnd', { on: 'tower', floors: c.floors }, `${id}/t`, id, (q, p) => place(p, [X, y + (R0.rise ?? 4), Z], 0, `${id}/t`, id)); else run('roof', { on: 'tower', floors: c.floors }, `${id}/t`, id, (q, p) => place(p, [X, y, Z], 0, `${id}/t`, id)); }
    meshes.push({ name: `${c.kind === 'tower' ? 'torony' : 'haz'}/${id}`, group: 'epulet', owner: id, mesh: M });
  }

  // a hipped / curved roof: rings inward and up, the corners turned up; part < 1: only the lower rim
  function hip(M, X, Z, a, b, y, rise, lift, part = 1, inner) {
    const m = Math.min(a, b), curve = kit.roof.curve ?? 1, steps = curve === 1 && !lift ? (part < 1 ? 1 : 4) : 5, seg = 4, col = color('teto');
    const pt = (t, side, s) => { const q = m * t * part, A = a - q, B = b - q, u = s * 2 - 1, L = lift * Math.abs(u) ** 3 * (1 - t) ** 2, Y = y + rise * t ** curve + L; return [[X + u * A, Y, Z + B], [X + A, Y, Z - u * B], [X - u * A, Y, Z - B], [X - A, Y, Z + u * B]][side]; };
    for (let d = 0; d < 4; d++) { const nr = [DIRS[d][0], 0.8, DIRS[d][1]]; for (let i = 0; i < steps; i++) for (let k = 0; k < seg; k++) M.quad(pt(i / steps, d, k / seg), pt(i / steps, d, (k + 1) / seg), pt((i + 1) / steps, d, (k + 1) / seg), pt((i + 1) / steps, d, k / seg), { c: shade(col.c, 0.88 + 0.2 * H('h', X, Z, d, i, k)), m: col.m }, nr);
      const I = inner ?? m - 0.6, w = (s) => { const u = s * 2 - 1, A = a - m + I, B = b - m + I; return [[X + u * A, y, Z + B], [X + A, y, Z - u * B], [X - u * A, y, Z - B], [X - A, y, Z + u * B]][d]; }; for (let k = 0; k < seg; k++) M.quad(pt(0, d, k / seg), pt(0, d, (k + 1) / seg), w((k + 1) / seg), w(k / seg), color('eresz'), [0, -1, 0]); }
  }

  // ---- roofs: neighbouring cells of one height share a roof
  const used = new Set(), same = (a, b) => b && a.kind === 'house' && b.kind === 'house' && Math.abs(topOf(a) - topOf(b)) < 0.01, houses = cells.filter((c) => c.kind === 'house');
  while (used.size < houses.length) {
    let best = null; for (const c of houses) { if (used.has(c)) continue; for (let w = 1; w <= n; w++) for (let d = 1; d <= n; d++) { if (Math.min(w, d) > 2 || (best && w * d <= best.w * best.d)) continue; let ok = true; for (let i = 0; i < w && ok; i++) for (let j = 0; j < d && ok; j++) { const q = houses.find((e) => e.x === c.x + i && e.z === c.z + j); ok = !!q && !used.has(q) && same(c, q); } if (ok) best = { c, w, d }; else if (d === 1) { w = n; break; } } }
    const { c, w, d } = best; for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) used.add(houses.find((e) => e.x === c.x + i && e.z === c.z + j));
    const id = `${c.x},${c.z}`, M = new Mesh(), y = topOf(c), X = (cx(c.x) + cx(c.x + w - 1)) / 2, Z = (cx(c.z) + cx(c.z + d - 1)) / 2, rf = kit.roof, wall = wallCol(c);
    const touch = (dx, dz) => { let join = false, tall = false; for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) { const q = cell(c.x + i + dx, c.z + j + dz); if (!q || (dx > 0 && i < w - 1) || (dx < 0 && i > 0) || (dz > 0 && j < d - 1) || (dz < 0 && j > 0)) continue; join ||= !!same(c, q); tall ||= q.kind === 'house' && topOf(q) > y + 0.5; } return join ? 'join' : tall ? 'tall' : null; };
    if (rf.type === 'flat') {
      M.panel([X - w * 2, y, Z - d * 2], [X + w * 2, y, Z - d * 2], [X + w * 2, y, Z + d * 2], [X - w * 2, y, Z + d * 2], w * 2, d * 2, color('teteje'), [0, 1, 0], id);
      for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) { DIRS.forEach(([dx, dz]) => { const q = cell(c.x + i + dx, c.z + j + dz); if (q?.kind === 'house' && topOf(q) >= y - 0.01) return; const o = rf.over ?? 0, t = 0.28; boxInto(M, dx ? [t + o, rf.parapet + 0.35, C + 2 * o] : [C + 2 * o, rf.parapet + 0.35, t + o], [cx(c.x + i) + dx * (2 + (o - t) / 2 + 0.01), y - 0.35, cx(c.z + j) + dz * (2 + (o - t) / 2 + 0.01)], color(rf.trim ?? 'szegely')); });
        run('roof', { on: 'house', floors: c.floors }, `${id}/${i}/${j}`, id, (q, p) => place(p, [cx(c.x + i), y, cx(c.z + j)], (Math.floor(H('y', id, i, j) * 4) * Math.PI) / 2, `${id}/r${i}/${j}`, id)); }
    } else {
      const jx = touch(1, 0) || touch(-1, 0), jz = touch(0, 1) || touch(0, -1), alongX = w !== d ? w > d : jx && !jz ? true : jz && !jx ? false : H('ax', id) < 0.5, dir = alongX ? [1, 0] : [0, 1];
      const HW = (Math.min(w, d) * C) / 2, HL = (Math.max(w, d) * C) / 2, o = rf.over, ends = [1, -1].map((s) => touch(dir[0] * s, dir[1] * s)), rise = rf.pitch * HW, L = (u, v, Y) => (alongX ? [X + u, Y, Z + v] : [X + v, Y, Z + u]);
      if (rf.type === 'hip') { const e = ends.map((q) => (q === 'join' ? 2 : 0)), mid = (e[0] - e[1]) / 2, len = HL + (e[0] + e[1]) / 2 + o, q = L(mid, 0, y); hip(M, q[0], q[2], alongX ? len : HW + o, alongX ? HW + o : len, y, rise, rf.lift ?? 0); const rl = HL + (e[0] + e[1]) / 2 - HW; for (const s of [1, -1]) run('ridgeEnd', { on: 'house', side: ends[s > 0 ? 0 : 1] ?? 'free', floors: c.floors }, `${id}/e${s}`, id, (_, p) => place(p, L(mid + s * Math.max(rl, 0), 0, y + rise), Math.atan2(dir[0] * s, dir[1] * s), `${id}/e${s}`, id)); }
      else { const e = [1, -1].map((s, i) => s * (HL + (ends[i] === 'join' ? 2 : ends[i] === 'tall' ? 0 : o))), t = 0.2, eave = -rf.pitch * o, col = color('teto');
        for (const s of [1, -1]) { const nr = [...L(0, s, 0)].map((v, k) => (k === 1 ? 1 : v - [X, 0, Z][k])), A = (u, k, up) => L(u, s * (k ? HW + o : 0), y + (k ? eave : rise) + up), top = [A(e[0], 1, t), A(e[1], 1, t), A(e[1], 0, t), A(e[0], 0, t)];
          M.panel(...top, Math.max(2, Math.round((e[0] - e[1]) / 1)), 5, col, nr, id + s); M.face([A(e[0], 1, 0), A(e[1], 1, 0), A(e[1], 0, 0), A(e[0], 0, 0)], color('eresz'), nr.map((v) => -v)); M.face([A(e[0], 1, 0), A(e[1], 1, 0), A(e[1], 1, t), A(e[0], 1, t)], color('eresz'), L(0, s, 0).map((v, k) => (k === 1 ? 0 : v - [X, 0, Z][k])));
          for (const i of [0, 1]) M.face([A(e[i], 1, 0), A(e[i], 0, 0), A(e[i], 0, t), A(e[i], 1, t)], color('eresz'), L(i ? -1 : 1, 0, 0).map((v, k) => (k === 1 ? 0 : v - [X, 0, Z][k]))); }
        [1, -1].forEach((s, i) => { if (ends[i] === 'join') return; const g = L(s, 0, 0).map((v, k) => (k === 1 ? 0 : v - [X, 0, Z][k])); M.face([L(s * HL, -HW, y), L(s * HL, HW, y), L(s * HL, 0, y + rise)], rf.gable ? color(rf.gable) : wall, g); run('ridgeEnd', { on: 'house', side: ends[i] ?? 'free', floors: c.floors }, `${id}/e${s}`, id, (_, p) => place(p, L(e[i], 0, y + rise + t), Math.atan2(dir[0] * s, dir[1] * s), `${id}/e${s}`, id)); }); }
      run('ridge', { on: 'house', floors: c.floors }, `${id}/m`, id, (_, p) => place(p, L((H('rm', id) - 0.5) * HL, 0, y + rise), alongX ? Math.PI / 2 : 0, `${id}/m`, id));
    }
    meshes.push({ name: `teto/${id}`, group: 'teto', owner: id, mesh: M });
  }

  // ---- surroundings: the rules of cells and their edges
  for (const c of cells) {
    const id = `${c.x},${c.z}`, nb = DIRS.map(([dx, dz]) => cell(c.x + dx, c.z + dz)), near = nb.map(cls), key = c.kind === 'tree' ? 'tree' : c.ground; if (isB(c.kind)) continue;
    const between = [...new Set([0, 1].filter((d) => near[d] === near[d + 2]).map((d) => near[d]))], y = (px, pz) => { const i = clamp((px + half) / C * SUB, 0, N - 1e-6), j = clamp((pz + half) / C * SUB, 0, N - 1e-6), a = Math.floor(i), b = Math.floor(j); return lerp(lerp(hs[a][b], hs[a + 1][b], i - a), lerp(hs[a][b + 1], hs[a + 1][b + 1], i - a), j - b); };
    run('cell', { on: key, near, between }, id, id, (r, p0) => { const count = r.scatter ?? 1, d = r.between ? [0, 1].find((q) => near[q] === r.between && near[q + 2] === r.between) : r.near ? near.findIndex((q) => arr(r.near).includes(q)) : -1;
      for (let k = 0; k < count; k++) { const K = `${id}/${r.i}/${k}`, s = r.scatter ? 1.7 : 0, px = cx(c.x) + (H('x', K) * 2 - 1) * s, pz = cx(c.z) + (H('z', K) * 2 - 1) * s, yw = d >= 0 ? Math.atan2(...DIRS[d]) : H('q', K) * 6.28; place(r.scatter ? pickOf(r.add, H('k', K)) : p0, [px, r.level === 'water' ? WATER : r.level === 'bank' ? 0 : y(px, pz) - 0.04, pz], yw, K, id, r.vary ? 1 - r.vary / 2 + r.vary * H('v', K) : 1); } }, new Set());
    DIRS.forEach(([dx, dz], d) => run('edge', { on: key, side: near[d], near }, `${id}/${d}`, id, (r, p) => place(p, [cx(c.x) + dx * 1.9, r.level === 'bank' ? 0 : LEVEL[c.ground], cx(c.z) + dz * 1.9], Math.atan2(dx, dz), `${id}/g${d}`, id)));
  }
  // (rocks in the side of the block)
  for (let k = 0; k < n * 4; k++) { const [dx, dz] = DIRS[k % 4], u = (H('ru', k) - 0.5) * (n - 1) * C; place('rog', [dx * half + dz * u, -4.6 - 3 * H('ry', k), dz * half + dx * u], H('rr', k) * 6.28, `rog${k}`, 'szikla', 0.7 + H('rs', k) * 1.3); }

  const protos = {}; for (const p of places) protos[p.proto] ??= partMesh(kit.parts[p.proto], color);
  return { meshes: meshes.map((m) => ({ ...m, mesh: { positions: m.mesh.positions, faces: m.mesh.faces } })), protos, partOf: (k) => partMesh(kit.parts[k], color), places, slots, stats, size: n * C };
}
