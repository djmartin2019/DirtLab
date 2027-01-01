import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { KIT, plan, nearestBuilt } from './kit.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';

await loadPhysics();
const far = { x: 3, y: 5, z: 3 }; // a dozer out of the way
const check = s => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `drift ${s.soilDrift()}`);
const run = (s, seconds, d, keys = {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) { d?.step({ drive: 0, turn: 0, blade: 0, ...keys }); s.step(); check(s); } };
const put = (s, id, x, z, turn = 0) => { const p = plan(s, id, x, z, turn, far); assert.ok(!p.error, `${id}: ${p.error}`); s.build(p.pieces); return p.pieces; };
// Change the shape of flat ground. shape(x, z) gives the height.
const land = shape => { const s = flat(); for (let k = 0; k < N * N; k++) s.packed[k] = shape(k % N * C, Math.floor(k / N) * C) - 1; return s.open(); };
const load = (s, x, z, v) => { while (s.bucket < v) s.dig(56, 56, 4, 0.2); s.bucket -= v; for (let n = 0; n < 4; n++) s.place(x + (n % 2 - 0.5), z + ((n >> 1) - 0.5), v / 4); };
const dir = turn => [[1, 0], [0, 1], [-1, 0], [0, -1]][turn];

test('kit: every piece has a name and a hint, and goes down on flat ground at every turn', () => {
  assert.deepStrictEqual(Object.keys(KIT), ['ramp', 'bridge', 'belt', 'silo', 'hose', 'drain']);
  for (const id in KIT) for (let turn = 0; turn < 4; turn++) {
    assert.ok(KIT[id].name && KIT[id].hint);
    const s = flat(); put(s, id, 32, 32, turn); assert.ok(s.structures.length); run(s, 1);
  }
});

for (let turn = 0; turn < 4; turn++) test(`kit: ramp, bridge and ramp snap into a crossing you can drive over and under, turn ${turn}`, () => {
  const s = flat(), [cx, cz] = dir(turn), at = a => [32 + cx * a, 32 + cz * a];
  put(s, 'bridge', ...at(0), turn);                                            // stands on posts on flat ground
  put(s, 'ramp', ...at(-13), turn); put(s, 'ramp', ...at(13), (turn + 2) % 4); // about a metre off: they should close the gap
  const heading = Math.atan2(cz, cx), [x, z] = at(-24), d = new Dozer(s, { x, z, heading }); let top = 0;
  for (let i = 0; i < 60 * 24; i++) { run(s, 1 / 60, d, { drive: 1 }); top = Math.max(top, d.trackHeight()); }
  const p = d.pose(); assert.ok((p.x - 32) * cx + (p.z - 32) * cz > 20, `got to ${p.x}, ${p.z}`);
  assert.ok(top > 7 && Math.abs(d.trackHeight() - 4) < 0.1, `top ${top}, end ${d.trackHeight()}`);
  const e = new Dozer(s, { x: 32 - cz * 10, z: 32 + cx * 10, heading: Math.atan2(-cx, cz) }); run(s, 9, e, { drive: 1 });
  const q = e.pose(); assert.ok((q.x - 32) * cz + (q.z - 32) * -cx > 8, `under: ${q.x}, ${q.z}`); assert.ok(e.trackHeight() < 4.1);
});

test('kit: a bridge over a gap rests on both banks', () => {
  const s = land(x => Math.abs(x - 32) < 3.5 ? 1.5 : x < 32 ? 4 : 4.4); put(s, 'bridge', 32, 32, 0);
  const d = new Dozer(s, { x: 22, z: 32, heading: 0 }); run(s, 10, d, { drive: 1 });
  assert.ok(d.pose().x > 40, `got to ${d.pose().x}`); assert.ok(d.up().y > 0.99);
});

for (let turn = 0; turn < 4; turn++) test(`kit: a conveyor and a silo find each other, turn ${turn}`, () => {
  for (const first of ['belt', 'silo']) {
    const s = flat(), [cx, cz] = dir(turn), at = a => [32 + cx * a, 32 + cz * a];
    if (first === 'belt') { put(s, 'belt', ...at(-9), turn); put(s, 'silo', ...at(9), turn); } else { put(s, 'silo', ...at(9), turn); put(s, 'belt', ...at(-9), turn); }
    const g = s.structures.find(p => p.kind === 'belt').grate; load(s, g.x, g.z, 3); run(s, 22);
    assert.ok(Math.abs(s.silos[0].held - s.soil().machines) < 1e-6 && s.silos[0].held > 2.9, `${first} first: ${s.silos[0].held} of ${s.soil().machines}`);
    s.gate(s.silos[0]); run(s, 4); assert.strictEqual(s.soil().machines, 0);
  }
});

test('kit: a bridge spans the neck of the ravine map, and the dozer crosses it', () => {
  const s = SCENARIOS.find(m => m.id === 'ravine').build(); let low = 0;
  for (let x = 20; x < 45; x += C) if (s.heightAt(x, 24) < s.heightAt(low, 24)) low = x; // the bottom of the gully
  put(s, 'bridge', low, 24, 0); const d = new Dozer(s, { x: low - 9, z: 24, heading: 0 }); let least = 99;
  for (let i = 0; i < 60 * 12; i++) { run(s, 1 / 60, d, { drive: 1 }); least = Math.min(least, d.trackHeight()); }
  assert.ok(d.pose().x > low + 8 && least > s.heightAt(low, 24) + 1, `x ${d.pose().x}, lowest ${least}`);
});

test('kit: a grate does not eat the ground it stands on', () => {
  const s = flat(), g = put(s, 'belt', 32, 40, 3).find(p => p.kind === 'belt').grate; run(s, 15);
  assert.strictEqual(s.soil().machines, 0); assert.strictEqual(s.heightAt(g.x, g.z), 4);
});

test('kit: bad spots are refused with a reason', () => {
  const bad = (s, id, x, z, turn, who = far) => { const p = plan(s, id, x, z, turn, who); assert.ok(p.error && p.pieces.length, `${id} at ${x}, ${z}`); };
  for (const id in KIT) bad(flat(), id, 1, 32, 0);
  bad(land(x => 4 + Math.max(0, x - 20) * 0.4), 'belt', 32, 32, 1);   // grate on a slope
  bad(land(x => x > 34 ? 14 : 4), 'belt', 28, 32, 0);                 // belt into a cliff
  bad(land(x => x > 34 ? 14 : 4), 'bridge', 32, 32, 0);
  for (const id of ['ramp', 'silo']) bad(flat(), id, 32, 32, 0, id === 'silo' ? { x: 29.5, y: 4.7, z: 30 } : { x: 33, y: 4.7, z: 32 }); // on the dozer
});

test('kit: pieces can be removed, their soil drops out, and the map keeps its own', () => {
  const s = SCENARIOS.find(m => m.id === 'works').build(), own = s.structures.length;
  s.machines[0].held = 1; s.bucket -= 1; // both machines hold something. The bucket goes below zero to balance the books
  const g = put(s, 'belt', 20, 24, 0).find(p => p.kind === 'belt').grate; load(s, g.x, g.z, 2); run(s, 6);
  assert.strictEqual(s.machines.length, 2);
  assert.strictEqual(nearestBuilt(s.structures, 46, 50), null, 'the ramp belongs to the map');
  const group = nearestBuilt(s.structures, g.x + 5, g.z + 1); assert.ok(group);
  s.demolish(group); check(s); run(s, 2);
  assert.strictEqual(s.structures.length, own); assert.strictEqual(s.machines.length, 1); assert.ok(s.soil().machines > 0.9 && s.soil().machines <= 1.001);
});

test('kit: undo takes a piece away again, and the dozer notices both ways', () => {
  const s = flat(), d = new Dozer(s, { x: 20, z: 32, heading: 0 }); run(s, 1, d); const saved = [s.save(), d.save()];
  put(s, 'ramp', 34, 32, 2); run(s, 6, d, { drive: 1 }); assert.ok(d.pose().x < 27, `the back of the ramp is solid, but it got to ${d.pose().x}`);
  s.load(saved[0]); d.load(saved[1]); assert.strictEqual(s.structures.length, 0); run(s, 6, d, { drive: 1 }); assert.ok(d.pose().x > 32);
});
