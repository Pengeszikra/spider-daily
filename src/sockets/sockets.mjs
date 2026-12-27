// Sockets: a model says what may be built on it, and where. Pure data and maths (no DOM, no engine): the editor, a script and
// the tests use the same functions.
//
// In a scene file (3draft-scene, any version; a reader that does not know them leaves them out):
//   kit: { version: 1, parts: { nest: { proto: 'nest', label?, tags?: ['roof'], sockets: [socket, …] }, … } }
//        the parts that can be built with; the shape of each is prototypes[proto].lods[0]: its foot at the origin, up +y, front +z
//   objects[i].part: 'chimney'      the object is a copy of that part: it has the part's sockets, wherever it stands
//   objects[i].sockets: [socket, …] sockets of this one model, in the scene's coordinates
// socket: { at: [x, y, z], up?: [0, 1, 0], front?: [0, 0, 1], accepts?: ['nest', '#roof'], size?: 1, loose?: true }
//   accepts: part names or #tags; none: every part fits. size: how big the part gets there. loose: what is built there does not
//   join the model's group (a house on a piece of land).

export const KIT_VERSION = 1;
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(...a);
const unit = (a) => a.map((v) => v / len(a));
const r5 = (v) => v.map((x) => +x.toFixed(5) || 0);

/** a socket as read from a file -> a clean one, or null (no place, no direction) */
export const socketOk = (s) => {
  if (!vec3(s?.at)) return null;
  const up = vec3(s.up) && len(s.up) > 1e-9 ? unit(s.up) : [0, 1, 0];
  let front = vec3(s.front) ? s.front : [0, 0, 1];
  front = sub(front, up.map((c) => c * dot(front, up))); // (square to up)
  if (len(front) < 1e-6) front = cross(Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], up);
  const accepts = (Array.isArray(s.accepts) ? s.accepts : []).filter((a) => typeof a === 'string' && a);
  return { at: [...s.at], up, front: unit(front), accepts, size: Number.isFinite(s.size) && s.size > 0 ? s.size : 1, ...(s.loose === true ? { loose: true } : {}) };
};
/** a socket for the file: what is as usual is left out */
export const socketOut = (s) => ({
  at: r5(s.at),
  ...(len(sub(s.up, [0, 1, 0])) > 1e-5 ? { up: r5(s.up) } : {}),
  ...(len(sub(s.front, [0, 0, 1])) > 1e-5 ? { front: r5(s.front) } : {}),
  ...(s.accepts.length ? { accepts: [...s.accepts] } : {}),
  ...(Math.abs(s.size - 1) > 1e-6 ? { size: +s.size.toFixed(5) } : {}),
  ...(s.loose ? { loose: true } : {}),
});

/** the socket carried by an affine map { point, vec } (the model was moved, turned, sized) */
export const carrySocket = (s, map) => {
  const u = map.vec(s.up);
  return { ...socketOk({ ...s, at: map.point(s.at), up: u, front: map.vec(s.front) }), size: s.size * len(u) };
};

/** does this part go on this socket */
export const fits = (socket, name, part) => !socket.accepts.length || socket.accepts.some((a) => a === '*' || a === name || (a[0] === '#' && (part?.tags ?? []).includes(a.slice(1))));
/** the names of the parts that fit, in the order the socket lists them */
export const fitting = (socket, kit) => {
  const rank = (n) => { const i = socket.accepts.findIndex((a) => a === n); return i < 0 ? socket.accepts.length : i; };
  return Object.keys(kit).filter((n) => fits(socket, n, kit[n])).sort((a, b) => rank(a) - rank(b));
};

/** a part's mesh standing on a socket (scene coordinates) */
export const meshOn = (mesh, s) => {
  const right = cross(s.up, s.front);
  return { ...mesh, positions: mesh.positions.map((p) => s.at.map((c, i) => c + s.size * (right[i] * p[0] + s.up[i] * p[1] + s.front[i] * p[2]))) };
};
/** upright: the turn about y an instance needs there; null: it leans (a plain mesh then) */
export const yawOf = (s) => (s.up[1] > 1 - 1e-6 ? Math.atan2(s.front[0], s.front[2]) : null);

/** the kit of a file -> { name: { label, tags, sockets, key, proto } }; parts without a shape are left out */
export const readKit = (doc) => {
  const out = {};
  const parts = doc?.kit?.parts;
  if (!parts || typeof parts !== 'object' || (doc.kit.version ?? 1) > KIT_VERSION) return out;
  for (const [name, p] of Object.entries(parts)) {
    const key = p?.proto ?? name;
    const proto = Object.hasOwn(doc.prototypes ?? {}, key) ? doc.prototypes[key] : null;
    if (!proto?.lods?.[0]?.positions?.length) continue;
    out[name] = { key, proto, ...(typeof p.label === 'string' ? { label: p.label } : {}), tags: (p.tags ?? []).filter((t) => typeof t === 'string'), sockets: (p.sockets ?? []).map(socketOk).filter(Boolean) };
  }
  return out;
};
/** the kit for the file (the shapes go to `prototypes`: keyOf(part) says under which key) */
export const writeKit = (kit, keyOf = (p) => p.key) => ({
  version: KIT_VERSION,
  parts: Object.fromEntries(Object.entries(kit).map(([n, p]) => [n, { proto: keyOf(p), ...(p.label ? { label: p.label } : {}), ...(p.tags.length ? { tags: [...p.tags] } : {}), ...(p.sockets.length ? { sockets: p.sockets.map(socketOut) } : {}) }])),
});

const same = (a, b) => a.proto === b.proto || JSON.stringify([a.proto.lods[0], a.sockets.map(socketOut), a.tags]) === JSON.stringify([b.proto.lods[0], b.sockets.map(socketOut), b.tags]);
/** a second kit joins the first: the same part once, another part under a taken name gets a new one. -> { kit, names: Map(old -> new) } */
export const joinKits = (kit, more) => {
  const names = new Map();
  for (const [n, p] of Object.entries(more)) {
    let now = n;
    for (let i = 2; kit[now] && !same(kit[now], p); i++) now = `${n}-${i}`;
    names.set(n, now);
  }
  const accepts = (list) => list.map((a) => names.get(a) ?? a);
  const out = { ...kit };
  for (const [n, p] of Object.entries(more)) out[names.get(n)] ??= { ...p, sockets: p.sockets.map((s) => ({ ...s, accepts: accepts(s.accepts) })) };
  return { kit: out, names, accepts };
};
