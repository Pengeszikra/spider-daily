// `npm test`: Spider Daily's geometry holds up. Every basic mesh, the workbench, every cut, every pushed-out face and every
// sketched solid is closed and faces outward (3Draft's own validate agrees), whichever way it stands.
import assert from 'node:assert/strict';
import { validate } from '../src/client/engine/42d8bbd1bf71/index.js';
import * as G from '../src/client/geom.js';

let n = 0;
const ok = (m, what, concave = false) => {
  assert.ok(G.closed(m), `${what}: closed`);
  assert.ok(G.volume(m) > 0, `${what}: faces outward (volume ${G.volume(m)})`);
  const v = validate(m);
  assert.ok(v.closed && !v.inside_out, `${what}: ${v.notes.join('; ')}`);
  assert.equal(v.degenerateFaces.length + v.nonPlanarFaces.length, 0, `${what}: ${v.notes.join('; ')}`);
  // (a sketched outline may be concave: 3Draft triangulates it to draw and pick it)
  if (!concave) assert.equal(v.nonConvexFaces.length, 0, `${what}: ${v.notes.join('; ')}`);
  n++;
};

ok(G.workbench(), 'the workbench');
const ups = [[0, 1, 0], G.norm([1, 1, 0]), [0, 0, 1], [0, -1, 0], G.norm([0.3, 0.2, -1])];
for (const kind of Object.keys(G.SHAPES))
  for (const up of ups) {
    const m = G.shapeAt(kind, [0.4, 0.1, -0.3], up, [1, 0, 0], 'white');
    ok(m, `${kind} on ${up}`);
    // its foot sits on the surface: the lowest point along the up is the foot
    const low = Math.min(...m.positions.map((p) => G.dot(G.sub(p, [0.4, 0.1, -0.3]), up)));
    assert.ok(Math.abs(low) < 1e-9, `${kind}: on the surface (${low})`);
  }

// the blade: through the middle, off the middle, slanted; the halves closed and adding up
for (const kind of Object.keys(G.SHAPES))
  for (const [at, dir] of [[[0, 0.2, 0], [1, 0, 0]], [[0.05, 0.3, 0.02], G.norm([1, 0.4, 0.2])], [[0, 0.1, 0], [0, 1, 0]]]) {
    const m = G.shapeAt(kind, [0, 0, 0], [0, 1, 0], [1, 0, 0], 'white');
    const { front, back } = G.cut(m, at, dir, 'cut');
    ok(front, `${kind} cut front`);
    ok(back, `${kind} cut back`);
    assert.ok(Math.abs(G.volume(front) + G.volume(back) - G.volume(m)) < 1e-9, `${kind}: the halves add up`);
  }
assert.throws(() => G.cut(G.shapeAt('kocka', [0, 0, 0], [0, 1, 0], [1, 0, 0], 'w'), [5, 0, 0], [1, 0, 0], 'c'), /does not go through/);

// the face gizmo: a face pushed out (out and in) and sized stays closed
for (const kind of Object.keys(G.SHAPES)) {
  const m = G.shapeAt(kind, [0, 0, 0], [0, 1, 0], [1, 0, 0], 'white');
  for (let fi = 0; fi < Math.min(m.faces.length, 6); fi++) {
    const { mesh, ring, base } = G.extrudeFace(m, fi);
    const nrm = G.faceNormalOf(m, m.faces[fi]);
    for (const d of [0.2, -0.05]) {
      const e = G.cloneMesh(mesh);
      ring.forEach((i, k) => (e.positions[i] = G.add(base[k], G.mul(nrm, d))));
      if (d > 0) ok(e, `${kind} face ${fi} pushed out ${d}`);
      else assert.ok(G.closed(e), `${kind} face ${fi} pushed in: closed`);
      // sized about its middle
      const c = G.centroid(ring.map((i) => e.positions[i]));
      ring.forEach((i) => (e.positions[i] = G.add(c, G.mul(G.sub(e.positions[i], c), 0.6))));
      if (d > 0) ok(e, `${kind} face ${fi} pushed out and sized`);
    }
  }
}

// the sketch: an L drawn on the workbench (clockwise or not), made solid at two heights; a figure eight is refused
const L = [[0, 0, 0], [1, 0, 0], [1, 0, -0.4], [0.4, 0, -0.4], [0.4, 0, -1], [0, 0, -1]];
for (const pts of [L, [...L].reverse()]) {
  const s = G.solidFromOutline(pts, [0, 1, 0], 0.3, 'white', 0.01);
  ok(s.mesh, 'a sketched L', true);
  ok(G.outlineSolid(s.outline, [0, 1, 0], 0.8, 'white'), 'the sketched L higher', true);
}
assert.equal(G.solidFromOutline([[0, 0, 0], [1, 0, -1], [1, 0, 0], [0, 0, -1]], [0, 1, 0], 0.3, 'w', 0.01), null, 'a figure eight');

console.log(`spider daily geometry: ${n} closed meshes OK`);
