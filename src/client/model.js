// The build model: parts in grid cells turned into one clean 3Draft mesh.
//
// Clean means: a face that lies against a neighbour's face which covers it is left out (two cubes side by side share no
// faces, a cube on a cylinder hides the cylinder's top), so a build has no hidden faces inside it and no two faces ever
// fight for the same pixels. One part per cell, so parts never overlap. A part's bottom on the ground is left out too.
//
// Every shape is convex and is described by its points in the unit cell; the faces are oriented outwards here, from the
// shape's centre, so no face of any shape can be inside out.

import { HALF, HEIGHT, SHAPES } from '../shared/daily.ts';
// (only the mesh module: the feed card imports this file too, and should stay light)
import { faceNormal } from './engine/5b780bcd6a4d/mesh.js';

const EPS = 1e-6;

// ---- the shapes, in the unit cell [0, 1]³ (before the quarter turn)

const quad = (a, b, c, d) => [a, b, c, d];
const C = (x, y, z) => [x, y, z];

const boxFaces = (x0, y0, z0, x1, y1, z1) => {
  const p = (i, j, k) => C(i ? x1 : x0, j ? y1 : y0, k ? z1 : z0);
  return [
    quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)), // -x
    quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)), // +x
    quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)), // -y
    quad(p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)), // +y
    quad(p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)), // -z
    quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)), // +z
  ];
};

const prism = (n, r, y0, y1) => {
  const ring = (y) => Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    return C(0.5 + r * Math.cos(a), y, 0.5 + r * Math.sin(a));
  });
  const lo = ring(y0);
  const hi = ring(y1);
  const sides = lo.map((p, i) => quad(p, lo[(i + 1) % n], hi[(i + 1) % n], hi[i]));
  return [lo.slice(), hi.slice(), ...sides];
};

/** Each shape: its faces (lists of points in the unit cell) and a one-line description for the toolbar. */
export const SHAPE_DEFS = {
  cube: { label: 'Cube', faces: boxFaces(0, 0, 0, 1, 1, 1) },
  slab: { label: 'Slab', faces: boxFaces(0, 0, 0, 1, 0.5, 1) },
  // a ramp rising towards +z: the back wall at z = 1, the slope down to the front edge at z = 0
  wedge: {
    label: 'Wedge',
    faces: [
      quad(C(0, 0, 0), C(1, 0, 0), C(1, 0, 1), C(0, 0, 1)),
      quad(C(0, 0, 1), C(1, 0, 1), C(1, 1, 1), C(0, 1, 1)),
      quad(C(0, 0, 0), C(0, 1, 1), C(1, 1, 1), C(1, 0, 0)),
      [C(0, 0, 0), C(0, 0, 1), C(0, 1, 1)],
      [C(1, 0, 0), C(1, 1, 1), C(1, 0, 1)],
    ],
  },
  // a roof: the ridge along x at the top, two slopes
  gable: {
    label: 'Roof',
    faces: [
      quad(C(0, 0, 0), C(1, 0, 0), C(1, 0, 1), C(0, 0, 1)),
      quad(C(0, 0, 0), C(0, 1, 0.5), C(1, 1, 0.5), C(1, 0, 0)),
      quad(C(0, 0, 1), C(1, 0, 1), C(1, 1, 0.5), C(0, 1, 0.5)),
      [C(0, 0, 0), C(0, 0, 1), C(0, 1, 0.5)],
      [C(1, 0, 0), C(1, 1, 0.5), C(1, 0, 1)],
    ],
  },
  pyramid: {
    label: 'Pyramid',
    faces: [
      quad(C(0, 0, 0), C(1, 0, 0), C(1, 0, 1), C(0, 0, 1)),
      [C(0, 0, 0), C(0.5, 1, 0.5), C(1, 0, 0)],
      [C(1, 0, 0), C(0.5, 1, 0.5), C(1, 0, 1)],
      [C(1, 0, 1), C(0.5, 1, 0.5), C(0, 0, 1)],
      [C(0, 0, 1), C(0.5, 1, 0.5), C(0, 0, 0)],
    ],
  },
  cylinder: { label: 'Cylinder', faces: prism(12, 0.5, 0, 1) },
  post: { label: 'Post', faces: boxFaces(0.3, 0, 0.3, 0.7, 1, 0.7) },
};

// ---- small vector helpers

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const centerOf = (pts) => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);

/** A point of the unit cell turned `r` quarter turns about the cell's vertical axis (+x towards +z). */
const turn = ([x, y, z], r) => {
  let u = x - 0.5;
  let w = z - 0.5;
  for (let i = 0; i < r; i++) [u, w] = [-w, u];
  return [u + 0.5, y, w + 0.5];
};

// ---- the faces of a shape, prepared once per (shape, turn): outward, with the side of the cell they lie on

const AXES = [
  ['-x', 0, 0], ['+x', 0, 1],
  ['-y', 1, 0], ['+y', 1, 1],
  ['-z', 2, 0], ['+z', 2, 1],
];
export const DIRS = { '-x': [-1, 0, 0], '+x': [1, 0, 0], '-y': [0, -1, 0], '+y': [0, 1, 0], '-z': [0, 0, -1], '+z': [0, 0, 1] };
const OPPOSITE = { '-x': '+x', '+x': '-x', '-y': '+y', '+y': '-y', '-z': '+z', '+z': '-z' };

/** The outline of a face on a side of the cell as a key: equal keys are the same polygon on the shared plane. */
const sideKey = (pts, axis) => {
  const [a, b] = [0, 1, 2].filter((i) => i !== axis);
  return pts
    .map((p) => `${Math.round(p[a] * 1e4)},${Math.round(p[b] * 1e4)}`)
    .sort()
    .join(' ');
};
const FULL = { 0: '', 1: '', 2: '' };
for (const ax of [0, 1, 2]) {
  const [a, b] = [0, 1, 2].filter((i) => i !== ax);
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
    const p = [0, 0, 0];
    p[a] = u;
    p[b] = v;
    return p;
  });
  FULL[ax] = sideKey(sq, ax);
}

const prepared = new Map();
export const facesOf = (shape, r) => {
  const id = `${shape}:${r}`;
  if (prepared.has(id)) return prepared.get(id);
  const def = SHAPE_DEFS[shape];
  const all = def.faces.flat();
  const mid = centerOf(all.map((p) => turn(p, r)));
  const out = def.faces.map((face) => {
    let pts = face.map((p) => turn(p, r));
    if (dot(faceNormal(pts), sub(centerOf(pts), mid)) < 0) pts = pts.slice().reverse();
    // on a side of the cell? (all its points on one of the six planes)
    let side = null;
    let key = null;
    for (const [name, axis, at] of AXES) {
      if (pts.every((p) => Math.abs(p[axis] - at) < EPS)) {
        side = name;
        key = sideKey(pts, axis);
        break;
      }
    }
    const full = side !== null && key === FULL[AXES.find((a) => a[0] === side)[1]];
    return { pts, side, key, full };
  });
  prepared.set(id, out);
  return out;
};

// ---- a build

export const cellKey = (x, y, z) => `${x},${y},${z}`;

/** The cells a build fills: "x,y,z" -> index of the part. */
export const occupancy = (parts) => {
  const m = new Map();
  parts.forEach((p, i) => m.set(cellKey(p[1], p[2], p[3]), i));
  return m;
};

export const inArea = (x, y, z) => x >= -HALF && x < HALF && z >= -HALF && z < HALF && y >= 0 && y < HEIGHT;

/**
 * The build as one mesh, and for every face of it the part it belongs to and the side of the cell it lies on.
 * `palette` is the day's colours; `highlight` (optional) a part index drawn lighter.
 */
export const buildMesh = (parts, palette) => {
  const positions = [];
  const faces = [];
  const meta = [];
  const occ = occupancy(parts);
  // corners are shared (welded), so faces that meet know they are neighbours: the edge lines skip the seams of a smooth
  // or flat surface of one colour (a cylinder's facets, two cubes side by side) and keep the real outline
  const at = new Map();
  const point = (p) => {
    const k = p.map((c) => Math.round(c * 1e4)).join(',');
    let i = at.get(k);
    if (i === undefined) at.set(k, (i = positions.push(p) - 1));
    return i;
  };
  parts.forEach((part, pi) => {
    const [s, x, y, z, r, k] = part;
    const shape = SHAPES[s];
    const color = palette[k] ?? palette[0];
    for (const f of facesOf(shape, r)) {
      if (f.side) {
        if (f.side === '-y' && y === 0) continue; // on the ground
        const d = DIRS[f.side];
        const ni = occ.get(cellKey(x + d[0], y + d[1], z + d[2]));
        if (ni !== undefined) {
          const n = parts[ni];
          const theirs = facesOf(SHAPES[n[0]], n[4]).find((g) => g.side === OPPOSITE[f.side]);
          if (theirs && (theirs.full || theirs.key === f.key)) continue; // covered by the neighbour
        }
      }
      faces.push({ v: f.pts.map((p) => point([p[0] + x, p[1] + y, p[2] + z])), color });
      meta.push({ part: pi, side: f.side });
    }
  });
  return { mesh: { positions, faces }, meta };
};

/** The ground: a checkerboard of the build area, its top at y = 0 (to aim at, to see where things stand). */
export const groundMesh = () => {
  const positions = [];
  const faces = [];
  for (let x = -HALF; x < HALF; x++)
    for (let z = -HALF; z < HALF; z++) {
      const b = positions.length;
      positions.push([x, 0, z], [x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z]);
      faces.push({ v: [b, b + 1, b + 2, b + 3], color: (x + z) & 1 ? '#3b4a3f' : '#435446' });
    }
  return { positions, faces };
};

/**
 * Where a new part goes when the pointer is on `hit` (a face of ground + build, `meta` for the build's faces, null for
 * the ground's): the cell beside the face, or the ground cell under the point.
 */
export const cellFor = (hit, meta, parts, groundFaces) => {
  if (!hit) return null;
  if (hit.face < groundFaces) {
    return [Math.floor(hit.point[0]), 0, Math.floor(hit.point[2])];
  }
  const m = meta[hit.face - groundFaces];
  if (!m) return null;
  const p = parts[m.part];
  let d;
  if (m.side) d = DIRS[m.side];
  else {
    // a slope or a round side: the main direction of its normal
    const n = hit.normal;
    const ax = [0, 1, 2].reduce((a, b) => (Math.abs(n[b]) > Math.abs(n[a]) ? b : a), 0);
    d = [0, 0, 0];
    d[ax] = Math.sign(n[ax]);
  }
  return [p[1] + d[0], p[2] + d[1], p[3] + d[2]];
};

/** The part a hit is on (index), or -1 for the ground / nothing. */
export const partFor = (hit, meta, groundFaces) => (hit && hit.face >= groundFaces ? (meta[hit.face - groundFaces]?.part ?? -1) : -1);

/** The twelve edges of a cell, as mark lines (the place a part would go). */
export const cellLines = ([x, y, z]) => {
  const p = (i, j, k) => [x + i, y + j, z + k];
  const e = [];
  for (const [a, b] of [
    [p(0, 0, 0), p(1, 0, 0)], [p(0, 1, 0), p(1, 1, 0)], [p(0, 0, 1), p(1, 0, 1)], [p(0, 1, 1), p(1, 1, 1)],
    [p(0, 0, 0), p(0, 1, 0)], [p(1, 0, 0), p(1, 1, 0)], [p(0, 0, 1), p(0, 1, 1)], [p(1, 0, 1), p(1, 1, 1)],
    [p(0, 0, 0), p(0, 0, 1)], [p(1, 0, 0), p(1, 0, 1)], [p(0, 1, 0), p(0, 1, 1)], [p(1, 1, 0), p(1, 1, 1)],
  ])
    e.push([a, b]);
  return e;
};

/** A build as a 3Draft scene file (format 3draft-scene), to open in Spider Paint. */
export const toScene = (parts, challenge) => {
  const { mesh } = buildMesh(parts, challenge.palette);
  return {
    format: '3draft-scene',
    version: 1,
    name: `Spider Daily #${challenge.day + 1}: ${challenge.title}`,
    objects: [{ name: challenge.title, mesh }],
  };
};

/** A renderView SVG without its panel label and frame, for icons and thumbnails. */
export const bare = (svg) => svg.replace(/<text[^>]*>[^<]*<\/text>/g, '').replace('stroke="#cfcfd4"', 'stroke="none"');
