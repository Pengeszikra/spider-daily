// `npm test`: Spider Daily's geometry holds up. Every basic mesh, the workbench, every cut, every pushed-out face and every
// sketched solid is closed and faces outward (3Draft's own validate agrees), whichever way it stands.
import assert from 'node:assert/strict';
import { validate } from '../src/client/engine/42d8bbd1bf71/index.js';
import * as F from '../src/client/form.js';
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

// Spider Paint's newer tools: smooth, hollow, a frame. What is shown is closed, faces outward, and stands on the same surface;
// the shape under it stays as it was, and every tool used again gives it back
const model = (kind, up) => ({ mesh: G.shapeAt(kind, [0.2, 0.1, 0.3], up, [1, 0, 0], 'red'), foot: [0.2, 0.1, 0.3], up, u: G.perp(up, [1, 0, 0]) });
const lowOf = (o, m) => Math.min(...m.positions.map((p) => G.dot(G.sub(p, o.foot), o.up)));
const solid = (m, what) => {
  assert.ok(G.closed(m), `${what}: closed`);
  assert.ok(G.volume(m) > 0, `${what}: faces outward`);
  assert.ok(m.positions.flat().every(Number.isFinite), `${what}: finite`);
  n++;
};
for (const kind of Object.keys(G.SHAPES))
  for (const up of ups) {
    const o = model(kind, up);
    const full = G.volume(o.mesh);
    const top = o.mesh.faces.findIndex((f) => G.dot(G.faceNormalOf(o.mesh, f), up) > 0.9);
    const smooth = { ...o, ...F.toggleCurve(o) };
    const hollow = { ...o, ...F.toggleOpen(o, top) };
    const both = { ...smooth, ...F.toggleOpen(smooth, top) };
    const frame = { ...o, ...F.toggleFrame(o) };
    for (const [name, x] of Object.entries({ smooth, hollow, both, frame })) {
      const { mesh, src } = F.shownOf(x);
      solid(F.baked(x), `${kind} ${name} on ${up}`);
      assert.ok(Math.abs(lowOf(x, mesh)) < 1e-9, `${kind} ${name}: on the surface (${lowOf(x, mesh)})`);
      assert.equal(src.length, mesh.faces.length, `${kind} ${name}: every face knows where it is from`);
      assert.ok(mesh.faces.length < 5000, `${kind} ${name}: ${mesh.faces.length} faces`);
      assert.ok(G.volume(mesh) < full, `${kind} ${name}: less than the full shape`);
    }
    assert.ok(!F.shownOf(hollow).src.includes(top), `${kind}: the open face is not there`);
    assert.ok(!F.hasForm(F.toggleCurve(smooth)) && !F.hasForm(F.toggleFrame(frame)) && !F.hasForm(F.toggleOpen(hollow, top)), `${kind}: again, as it was`);
    assert.deepEqual(F.toggleOpen(hollow, top).mesh, o.mesh, `${kind}: the shape itself never changed`);
    // the blade through a hollow model: closed halves (a little off the middle: not along the opening's own edge)
    const c = G.add(G.boundsOf(o.mesh).center, G.mul(o.u, 0.013));
    const { front, back } = G.cut(F.baked(hollow), c, o.u, 'red');
    solid(front, `${kind} hollow cut front`);
    solid(back, `${kind} hollow cut back`);
  }
// an open face pushed out stays open, on new walls
{
  const o = model('kocka', [0, 1, 0]);
  const cup = { ...o, ...F.toggleOpen(o, 4) };
  const { mesh } = G.extrudeFace(cup.mesh, 4);
  assert.equal(mesh.faces.filter((f) => f.open).length, 1, 'one opening');
  let left = { ...cup };
  for (const fi of [0, 1, 2, 3]) left = { ...left, ...F.toggleOpen(left, fi) };
  assert.equal(F.toggleOpen(left, 5), null, 'the last face stays');
}

// a text: closed letters, on every surface, no wider than the workbench
for (const up of ups)
  for (const text of ['Spider', 'árvíztűrő tükörfúrógép', 'W8, Q? 3+4/5']) {
    const m = F.textAt(text, [0.4, 0.1, -0.3], up, [1, 0, 0], 'gold');
    solid(m, `"${text}" on ${up}`);
    const u = G.perp(up, [1, 0, 0]);
    const xs = m.positions.map((p) => G.dot(p, u));
    assert.ok(Math.max(...xs) - Math.min(...xs) <= 3.2 + 1e-9, `"${text}": fits`);
    assert.ok(Math.abs(lowOf({ foot: [0.4, 0.1, -0.3], up }, m)) < 1e-9, `"${text}": on the surface`);
  }
assert.equal(F.textAt('  ', [0, 0, 0], [0, 1, 0], [1, 0, 0], 'w'), null, 'nothing to write');

console.log(`spider daily geometry: ${n} closed meshes OK`);
