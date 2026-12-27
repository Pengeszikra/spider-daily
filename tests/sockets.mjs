// Sockets and kits (src/sockets/sockets.mjs): what fits where, standing on a socket, reading, writing and joining kits.
import assert from 'node:assert/strict';
import { carrySocket, fits, fitting, joinKits, meshOn, readKit, socketOk, socketOut, writeKit, yawOf } from '../src/sockets/sockets.mjs';
import { packScene, unpackScene } from '../src/scene-pack.js';
import { chunksOf, joiner } from '../src/load/chunks.js';

const tri = (h) => ({ positions: [[0, 0, 0], [1, 0, 0], [0, h, 0], [0, 0, 1]], faces: [{ v: [0, 2, 1], color: '#aa8855' }, { v: [0, 1, 3], color: '#aa8855' }, { v: [0, 3, 2], color: '#aa8855' }, { v: [1, 2, 3], color: '#aa8855' }] });
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));
const file = (h = 1) => ({
  format: '3draft-scene', version: 2, name: 't', palette: [],
  prototypes: { chimney: { halo: false, lods: [tri(1)] }, nest: { halo: false, lods: [tri(h)] } },
  kit: { version: 1, parts: { chimney: { proto: 'chimney', sockets: [{ at: [0, 1, 0], accepts: ['nest', '#roof'] }] }, nest: { proto: 'nest', label: 'a nest', tags: ['roof'] }, ghost: { proto: 'missing' } } },
  objects: [{ name: 'c', part: 'chimney', proto: 'chimney', at: [0, 0, 0], rot: [0, 0], scale: 1 }],
});

// a socket: cleaned, its front square to its up; a broken one is none
const s = socketOk({ at: [1, 2, 3], front: [1, 1, 0], size: -2 });
near(s.front, [1, 0, 0]);
assert.equal(s.size, 1);
assert.equal(socketOk({ at: [1, 2] }), null);
assert.equal(socketOk({ at: [1, 2, NaN] }), null);
near(socketOk({ at: [0, 0, 0], up: [0, 0, 1] }).front, socketOk({ at: [0, 0, 0], up: [0, 0, 1], front: [0, 0, 5] }).front);
assert.deepEqual(socketOut(socketOk({ at: [1, 2, 3] })), { at: [1, 2, 3] });

// what fits: a name, a tag, everything
const kit = readKit(file());
assert.deepEqual(Object.keys(kit), ['chimney', 'nest']); // (no shape: no part)
assert.deepEqual(fitting(kit.chimney.sockets[0], kit), ['nest']);
assert.ok(fits(socketOk({ at: [0, 0, 0], accepts: ['#roof'] }), 'nest', kit.nest));
assert.ok(!fits(socketOk({ at: [0, 0, 0], accepts: ['door'] }), 'nest', kit.nest));
assert.equal(fitting(socketOk({ at: [0, 0, 0] }), kit).length, 2);

// standing there: the foot on the socket, the part's front (+z) the socket's
const on = socketOk({ at: [5, 1, 0], front: [1, 0, 0], size: 2 });
near(meshOn(tri(1), on).positions[0], [5, 1, 0]);
near(meshOn(tri(1), on).positions[3], [7, 1, 0]);
near(meshOn(tri(1), on).positions[2], [5, 3, 0]);
assert.ok(Math.abs(yawOf(on) - Math.PI / 2) < 1e-9);
assert.equal(yawOf(socketOk({ at: [0, 0, 0], up: [0, 0, 1] })), null);
const bigger = carrySocket(on, { point: (p) => p.map((c) => c * 3), vec: (v) => v.map((c) => c * 3) });
near(bigger.at, [15, 3, 0]);
assert.ok(Math.abs(bigger.size - 6) < 1e-9);

// the file and back; the compact file (v3) and the reader's pieces keep the kit, the parts and the sockets
const out = writeKit(kit);
assert.deepEqual(out.parts.nest, { proto: 'nest', label: 'a nest', tags: ['roof'] });
assert.deepEqual(readKit({ kit: out, prototypes: file().prototypes }), kit);
const doc = { ...file(), objects: [...file().objects, { name: 'm', mesh: tri(1), sockets: [{ at: [0, 1, 0] }] }] };
const back = unpackScene(JSON.parse(JSON.stringify(packScene(doc))));
assert.deepEqual([back.kit, back.objects[0].part, back.objects[1].sockets], [doc.kit, 'chimney', [{ at: [0, 1, 0] }]]);
const j = joiner();
for (const piece of chunksOf(doc, 2)) j.add(piece);
assert.deepEqual([j.scene.kit, j.scene.objects[1].sockets], [doc.kit, [{ at: [0, 1, 0] }]]);
assert.deepEqual(readKit({ kit: { version: 99, parts: out.parts }, prototypes: file().prototypes }), {}); // (a later version: not guessed at)

// two kits: the same part once; another shape under a taken name is renamed, and the sockets that ask for it follow
assert.deepEqual([...joinKits(kit, readKit(file())).names], [['chimney', 'chimney'], ['nest', 'nest']]);
const two = joinKits(kit, readKit(file(2)));
assert.equal(two.names.get('nest'), 'nest-2');
assert.deepEqual(Object.keys(two.kit), ['chimney', 'nest', 'nest-2']);
assert.deepEqual(two.accepts(['nest', '#roof']), ['nest-2', '#roof']);
console.log('sockets: ok');
