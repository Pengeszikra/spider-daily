// The town builder without a page (src/town/): plans, what a click changes, every style, saved towns.
import assert from 'node:assert/strict';
import { KITS, TOOLS, demoPlan, emptyPlan, paintPlan, townOf, kitParts, readTown, ownersOf } from '../src/town/town.mjs';

const click = (p, tool, n = 1) => { for (let i = 0; i < n; i++) p = paintPlan(p, tool, 5, 5); return p; };
const cell = (p) => p.ground[5][5] + p.build[5][5];
const plot = emptyPlan();
assert.equal(cell(click(plot, 'house', 9)), '.6', 'six floors at most');
assert.equal(cell(click(plot, 'tower', 2)), '.B');
assert.equal(cell(click(click(plot, 'house', 3), 'less')), '.2');
assert.equal(cell(click(click(plot, 'house'), 'less')), '.-');
assert.equal(cell(click(click(plot, 'water'), 'trees')), '.t', 'trees make land');
assert.equal(cell(click(click(plot, 'house'), 'road')), '=-', 'a road clears the cell');
assert.equal(cell(plot), '.-', 'the plan before is untouched');
assert.equal(click(plot, 'less'), plot, 'nothing to do: the same plan');
assert.equal(paintPlan(plot, 'house', 99, 0), plot);
assert.equal(new Set(TOOLS.map(([id]) => id)).size, 9);

for (const kit of KITS) {
  const plan = demoPlan(), a = townOf(plan, kit), parts = kitParts(kit), b = townOf(paintPlan(plan, 'house', 6, 2), kit);
  const changed = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k)?.sign !== b.get(k)?.sign);
  assert.ok(changed.includes('6,2') && changed.length < 12, `${kit.id}: a click changes only its surroundings (${changed.length})`);
  for (const o of [...a.values()].flatMap((e) => e.list)) {
    if (o.part) assert.ok(parts[o.part], `${kit.id}: ${o.part}`);
    else for (const f of o.mesh.faces) assert.ok(/^town-/.test(f.mat) && /^#[0-9a-f]{6}$/i.test(f.color), `${kit.id}: ${o.name}`);
  }
  assert.equal(ownersOf(plan, kit).length, [...a.values()].flatMap((e) => e.list).length);
  assert.deepEqual([...townOf(plan, kit)].map(([k, e]) => [k, e.sign]), [...a].map(([k, e]) => [k, e.sign]), 'the same plan, the same town');
}
assert.equal(readTown({ version: 1, plan: demoPlan(), style: 'falu' }).at.join(), '0,0,0');
for (const bad of [null, {}, { plan: demoPlan(), style: 'x' }, { version: 9, plan: demoPlan(), style: 'falu' }, { plan: { ...demoPlan(), ground: ['?'] }, style: 'falu' }]) assert.equal(readTown(bad), null);
console.log('town: ok');
