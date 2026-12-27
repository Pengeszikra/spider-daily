// The town builder of the editor (/build), without a page: what a click changes in the plan, and what of the town is new then.
import { build, parsePlan, PALETTE, MAT, C, partMesh } from './build.mjs';
import { KITS, DEMO } from './kits.mjs';

export { KITS, DEMO, PALETTE, C, parsePlan };
export const TOWN_VERSION = 1;
export const SIZE = 12; // cells along a side of an empty plot
/** the buttons, in order; the keys 1–9 take them */
export const TOOLS = [
  ['house', 'House', 'a house; again on it: one floor more'], ['tower', 'Tower', 'a tower; again on it: one floor more'], ['trees', 'Trees', 'trees'],
  ['road', 'Road', 'a road (over water a bridge)'], ['water', 'Water', 'water'], ['meadow', 'Meadow', 'level grass'], ['hill', 'Hill', 'a hill'], ['rock', 'Rock', 'rocks'],
  ['less', 'Remove', 'a floor less, then the building or the trees away'],
];
const GROUND = { water: '~', meadow: '.', hill: 'n', rock: 'M', road: '=' };
export const kitOf = (id) => KITS.find((k) => k.id === id) ?? null;
export const emptyPlan = (n = SIZE) => ({ format: 'spider-town-plan', version: 0, seed: 7, ground: Array(n).fill('.'.repeat(n)), build: Array(n).fill('-'.repeat(n)) });
export const demoPlan = () => structuredClone(DEMO);

/** the plan after a click with a tool on the cell x, z; the same object when nothing changes */
export const paintPlan = (plan, tool, x, z) => {
  const g = plan.ground[z]?.[x], o = plan.build[z]?.[x];
  if (g === undefined || o === undefined) return plan;
  const up = (from, max) => String.fromCharCode(Math.min(from.charCodeAt(0) + 1, max.charCodeAt(0)));
  let G = g, B = o;
  if (GROUND[tool]) { G = GROUND[tool]; if (o === 't' || (tool === 'road' && o !== '-')) B = '-'; }
  else if (tool === 'house') B = /\d/.test(o) ? up(o, '6') : '1';
  else if (tool === 'tower') B = /[A-F]/.test(o) ? up(o, 'F') : 'A';
  else if (tool === 'trees') { B = 't'; if (g === '~' || g === '=') G = '.'; }
  else if (tool === 'less') B = /[2-6B-F]/.test(o) ? String.fromCharCode(o.charCodeAt(0) - 1) : '-';
  if (G === g && B === o) return plan;
  const set = (rows, c) => rows.map((r, i) => (i === z ? r.slice(0, x) + c + r.slice(x + 1) : r));
  return { ...plan, ground: set(plan.ground, G), build: set(plan.build, B) };
};

// the kit's parts for the editor (src/sockets/): made once per style, so every copy shares its shape
const partsMade = new Map();
const front = (yaw) => [Math.sin(yaw), 0, Math.cos(yaw)];
export const kitParts = (kit) => {
  let p = partsMade.get(kit.id);
  if (!p) {
    const color = (c) => { const v = kit.colors[c]; return typeof v === 'string' ? { c: v, m: PALETTE[0].name } : { c: v[0], m: MAT[v[1]] ?? v[1] }; };
    p = Object.fromEntries(Object.entries(kit.parts).map(([n, part]) => [n, { key: `${kit.id}-${n}`, proto: { halo: false, lods: [partMesh(part, color)] }, tags: [],
      sockets: (part.sockets ?? []).map((s) => ({ at: [...s.at], up: [0, 1, 0], front: front(s.turn ?? 0), accepts: [...s.accepts], size: 1 })) }]));
    partsMade.set(kit.id, p);
  }
  return p;
};

const mix = (h, v) => Math.imul(h ^ v, 16777619);
const signOf = (list, kitId) => {
  let h = 2166136261;
  const text = (t) => { for (let i = 0; i < t.length; i++) h = mix(h, t.charCodeAt(i)); };
  text(kitId);
  for (const o of list) {
    if (o.mesh) { text(o.name); for (const p of o.mesh.positions) for (const c of p) h = mix(h, Math.round(c * 1000)); for (const f of o.mesh.faces) text(f.color); text(JSON.stringify(o.sockets ?? 0)); }
    else text(JSON.stringify([o.part, o.at, o.rot, o.scale]));
  }
  return h >>> 0;
};
/** the town of a plan: Map(owner -> { sign, list }); an owner is a cell ("3,4") or a layer of the ground. The objects are at the
 *  town's own place: { name, group, mesh, sockets? } or a copy of a part { name, group, part, at, rot, scale } */
export const townOf = (plan, kit) => {
  const b = build(plan, kit), out = new Map(), left = new Set(Object.keys(b.slots));
  const add = (owner, o) => { const k = String(owner); (out.get(k) ?? out.set(k, { list: [] }).get(k)).list.push(o); };
  const group = (owner) => (/,/.test(String(owner)) ? `cell-${String(owner).replace(',', '-')}` : 'ground');
  for (const { name, owner = name, mesh } of b.meshes) {
    const free = left.has(String(owner)) ? [...b.slots[owner].values()] : [];
    left.delete(String(owner));
    add(owner, { name: name.replace('/', '-').replace(',', '-'), group: group(owner), mesh, ...(free.length ? { sockets: free.map((s) => ({ at: s.at, up: [0, 1, 0], front: front(s.yaw), accepts: [...s.accepts], size: s.scale })) } : {}) });
  }
  for (const p of b.places) add(p.owner, { name: p.proto, group: group(p.owner), part: p.proto, at: p.at, rot: p.rot, scale: p.scale });
  for (const e of out.values()) e.sign = signOf(e.list, kit.id);
  return out;
};
/** who each object of a scene made by the first sketch of this builder belongs to (its file has the plan as metadata), in order */
export const ownersOf = (plan, kit) => { const b = build(plan, kit); return [...b.meshes.map((m) => ({ name: m.name, owner: String(m.owner ?? m.name) })), ...b.places.map((p) => ({ part: p.proto, owner: String(p.owner) }))]; };
/** a saved town, checked: { plan, style, at } or null */
export const readTown = (t) => {
  try {
    if (!t || (t.version ?? 1) > TOWN_VERSION || !kitOf(t.style)) return null;
    parsePlan(t.plan);
    if (t.plan.ground.length > 40) return null;
    return { plan: structuredClone(t.plan), style: t.style, at: [0, 1, 2].map((k) => (Number.isFinite(t.at?.[k]) ? t.at[k] : 0)) };
  } catch { return null; }
};
