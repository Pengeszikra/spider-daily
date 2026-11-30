// The modelling checks: every build, however wild, must come out as a clean mesh. Random and dense builds of every shape,
// turn and colour go through buildMesh, then through 3Draft's own checks:
//   - no two faces ever lie in the same plane facing the same way and overlapping (findCoplanar: no z-fighting),
//   - every face is flat, convex and not degenerate (validate),
//   - no face is hidden inside the build (a face whose cell side is fully covered by a neighbour is never emitted),
//   - a solid block of cubes has only its outer skin, and the welded corners leave only the outline as edge lines.
// Run: node dev/test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPES, HALF, HEIGHT, MATERIALS, PALETTE, MAX_PARTS, cleanBuild } from '../src/shared/daily.ts';
import { buildMesh, facesOf, islandMesh, TOP_FACES, partToShape, packShape, openShape, shapeMesh } from '../src/client/model.js';
import * as E from '../src/client/edit.js';
import { cleanShape } from '../src/shared/daily.ts';
import { findCoplanar, validate, buildEdges } from '../src/client/engine.js';


// a small seeded random, so a failure can be replayed
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const randomBuild = (seed, count, box = HALF) => {
  const r = rng(seed);
  const used = new Set();
  const parts = [];
  count = Math.min(count, Math.floor(4 * box * box * Math.min(HEIGHT, 2 * box) * 0.7)); // leave some cells empty
  while (parts.length < count) {
    const x = Math.floor(r() * 2 * box) - box;
    const z = Math.floor(r() * 2 * box) - box;
    const y = Math.floor(r() * Math.min(HEIGHT, 2 * box));
    const k = `${x},${y},${z}`;
    if (used.has(k)) continue;
    used.add(k);
    parts.push([Math.floor(r() * SHAPES.length), x, y, z, Math.floor(r() * 4), Math.floor(r() * PALETTE.length), Math.floor(r() * MATERIALS.length)]);
  }
  return parts;
};

const check = (parts, label) => {
  const { mesh, meta } = buildMesh(parts);
  assert.equal(meta.length, mesh.faces.length, `${label}: one meta entry per face`);
  const v = validate(mesh);
  assert.deepEqual(v.degenerateFaces, [], `${label}: degenerate faces`);
  assert.deepEqual(v.nonPlanarFaces, [], `${label}: non-planar faces`);
  assert.deepEqual(v.nonConvexFaces, [], `${label}: non-convex faces`);
  const overlaps = findCoplanar([{ mesh }], undefined);
  assert.equal(overlaps.length, 0, `${label}: ${overlaps.length} coplanar overlaps, the first ${JSON.stringify(overlaps[0])}`);
  return mesh;
};

test('every shape in every turn is a clean convex solid', () => {
  SHAPES.forEach((name, s) => {
    for (let r = 0; r < 4; r++) {
      const faces = facesOf(name, r);
      assert.ok(faces.length >= 4, `${name} r${r} has faces`);
      check([[s, 0, 1, 0, r, 0]], `${name} r${r} in the air`);
      check([[s, 0, 0, 0, r, 0]], `${name} r${r} on the ground`);
    }
  });
});

test('every pair of neighbours, every shape, turn, side and material: no z-fighting', () => {
  const sides = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let a = 0; a < SHAPES.length; a++)
    for (let b = 0; b < SHAPES.length; b++)
      for (let ra = 0; ra < 4; ra++)
        for (let rb = 0; rb < 4; rb++)
          for (const [dx, dy, dz] of sides)
            for (let ma = 0; ma < MATERIALS.length; ma++)
              for (let mb = 0; mb < MATERIALS.length; mb++)
                check([[a, 0, 1, 0, ra, 0, ma], [b, dx, 1 + dy, dz, rb, 9, mb]], `${SHAPES[a]}/${ra}/${MATERIALS[ma]} + ${SHAPES[b]}/${rb}/${MATERIALS[mb]} at ${dx},${dy},${dz}`);
});

test('random builds of every size come out clean', () => {
  for (let seed = 1; seed <= 300; seed++) check(randomBuild(seed, 4 + (seed % 60), 1 + (seed % 6)), `random #${seed}`);
});

test('a solid block of cubes keeps only its skin, and its edge lines are only the outline', () => {
  const parts = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) parts.push([0, x, y, z, 0, 0]);
  const mesh = check(parts, 'block');
  assert.equal(mesh.faces.length, 9 * 5, 'five visible sides of nine squares (the bottom sits on the ground)');
  // the outline of a 3x3x3 box (its 12 edges, 3 unit segments each); every seam inside a flat side is left out
  assert.equal(buildEdges(mesh, 35).length / 6, 12 * 3, 'only the outline');
  assert.equal(buildEdges(mesh).length / 6 > 36, true, 'without the crease every seam is drawn');
});

test('glass shows what is behind it: an opaque face against glass stays, glass against glass merges', () => {
  const pair = (ma, mb) => buildMesh([[0, 0, 1, 0, 0, 0, ma], [0, 1, 1, 0, 0, 0, mb]]).mesh.faces.length;
  assert.equal(pair(0, 0), 10, 'two matte cubes: the shared wall is gone');
  assert.equal(pair(0, 1), 11, 'matte beside glass: the matte wall is seen through the glass');
  assert.equal(pair(1, 1), 10, 'two glass cubes: one clear block');
  assert.equal(pair(2, 3), 10, 'metal and glow are opaque');
});

test('the island diorama is clean, and only its top is ground to build on', () => {
  const g = islandMesh();
  assert.equal(TOP_FACES, 4 * HALF * HALF);
  const v = validate(g);
  assert.deepEqual([v.degenerateFaces, v.nonPlanarFaces, v.nonConvexFaces], [[], [], []]);
  assert.equal(findCoplanar([{ mesh: g }]).length, 0);
  for (let i = 0; i < TOP_FACES; i++) assert.ok(g.faces[i].v.every((j) => g.positions[j][1] === 0), 'the top cells lie at y = 0');
});

test('cleanBuild keeps the rules: no budget but the cells, the area, one part per cell, colours and materials', () => {
  const many = randomBuild(7, 900, 6);
  assert.equal(cleanBuild({ v: 2, parts: many }).build.parts.length, many.length, 'hundreds of parts are fine');
  const bad = [[0, 99, 0, 0, 0, 0, 0], [0, 0, -1, 0, 0, 0, 0], [99, 0, 0, 0, 0, 0, 0], [0, 1, 1, 1, 0, 64, 0], [0, 1, 1, 1, 0, 0, 4], [0, 1, 1, 1, 0, 63, 3], [0, 1, 1, 1, 0, 0, 1]];
  assert.deepEqual(cleanBuild({ v: 2, parts: bad }).build.parts, [[0, 1, 1, 1, 0, 63, 3]]);
  assert.deepEqual(cleanBuild({ v: 1, parts: [[0, 0, 0, 0, 0, 5]] }).build.parts, [[0, 0, 0, 0, 0, 5, 0]], 'an old part is matte');
  assert.equal(MAX_PARTS, 12 * 12 * 12);
});

test('the check bites: two parts forced into one cell are caught', () => {
  const { mesh } = buildMesh([[0, 0, 1, 0, 0, 0, 0], [1, 0, 1, 0, 0, 1, 0]]);
  assert.ok(findCoplanar([{ mesh }]).length > 0, 'a cube and a slab in one cell overlap');
});

// ---- Edit: free shapes stay clean solids through every operation

const solid = (w, label) => {
  const mesh = shapeMesh(w);
  const v = validate(mesh);
  assert.ok(v.closed, `${label}: closed (${v.notes.join('; ')})`);
  assert.equal(v.inside_out, false, `${label}: not inside out`);
  assert.deepEqual([v.degenerateFaces, v.nonPlanarFaces, v.nonConvexFaces], [[], [], []], `${label}: faces`);
  assert.equal(findCoplanar([{ mesh }]).length, 0, `${label}: no coplanar overlaps`);
  return v;
};

test('every grid part, taken off the grid, is a closed solid', () => {
  SHAPES.forEach((name, s) => {
    for (let r = 0; r < 4; r++) solid(partToShape([s, 0, 0, 0, r, 3, 0]), `${name} r${r}`);
  });
});

test('extrude: a face pulled out (and a region of faces) keeps the solid closed', () => {
  const cube = partToShape([0, 0, 0, 0, 0, 3, 0]);
  const top = cube.faces.findIndex((f) => f.v.every((i) => cube.pos[i][1] === 1));
  const r = E.extrudeFaces(cube, [top]);
  assert.deepEqual(r.normal, [0, 1, 0]);
  const up = E.movePoints(r.shape, r.moved, [0, 0.75, 0]);
  const v = solid(up, 'cube + extruded top');
  assert.ok(Math.abs(v.volume - 1.75) < 1e-9, `volume ${v.volume}`);
  // two neighbouring faces at once: one region, one wall round it, no wall between them
  const topLine = [...E.edgesOf(cube).values()].find((e) => cube.pos[e.a][1] === 1 && cube.pos[e.b][1] === 1 && cube.pos[e.a][2] === cube.pos[e.b][2]);
  const cut = E.loopCut(cube, topLine.a, topLine.b);
  const tops = cut.shape.faces.map((f, i) => (f.v.every((j) => cut.shape.pos[j][1] === 1) ? i : -1)).filter((i) => i >= 0);
  assert.equal(tops.length, 2, 'the cut splits the top in two');
  const r2 = E.extrudeFaces(cut.shape, tops);
  solid(E.movePoints(r2.shape, r2.moved, [0, 0.5, 0]), 'two faces extruded as one region');
});

test('loop cut: a ring of quads split across, the solid still closed; a cylinder ring too', () => {
  const cube = partToShape([0, 0, 0, 0, 0, 3, 0]);
  const e = [...E.edgesOf(cube).values()][0];
  const r = E.loopCut(cube, e.a, e.b);
  assert.equal(r.shape.faces.length, 10);
  assert.equal(r.ring.length, 4);
  solid(r.shape, 'cube after a loop cut');
  const cyl = partToShape([5, 0, 0, 0, 0, 3, 0]);
  const vertical = [...E.edgesOf(cyl).values()].find((x) => Math.abs(cyl.pos[x.a][1] - cyl.pos[x.b][1]) > 0.5);
  const rc = E.loopCut(cyl, vertical.a, vertical.b);
  solid(rc.shape, 'cylinder after a loop cut round it');
  // and the new ring can be grabbed out: a waist
  solid(E.scalePoints(rc.shape, rc.ring, E.centroid(rc.shape, rc.ring), 0.6), 'a cylinder with a waist');
});

test('a free shape survives storing: pack, check on the server, open again', () => {
  const w = E.movePoints(partToShape([2, 1, 2, 3, 1, 12, 2]), [0, 1], [0.123456, 0, 0]);
  const back = openShape(cleanShape(JSON.parse(JSON.stringify(packShape(w)))));
  assert.equal(back.faces.length, w.faces.length);
  assert.ok(Math.abs(back.pos[0][0] - w.pos[0][0]) < 1e-3);
  assert.equal(cleanShape({ p: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], f: [[0, 0, 0, 1, 1]] }), null, 'a face with a point twice');
  assert.equal(cleanShape({ p: [0, 0, 0, 1, 0, 0, 0, 1, 0, 999, 0, 1], f: [[0, 0, 0, 1, 2]] }), null, 'a point far off');
  const ok = cleanBuild({ v: 3, parts: [], shapes: [packShape(w)] });
  assert.equal(ok.build.shapes.length, 1);
});
