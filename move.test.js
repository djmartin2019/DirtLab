// Picking things up by hand: machines, and the pieces a player placed.
import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { plan, about } from './kit.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';
import { Excavator } from './excavator.js';
import { Truck } from './truck.js';

await loadPhysics();
const books = s => { assert.ok(Math.abs(s.soilDrift()) < 1e-6, `soil ${s.soilDrift()}`); assert.ok(Math.abs(s.waterDrift()) < 1e-6, `water ${s.waterDrift()}`); };
const run = (s, list, seconds, keys = () => ({})) => { for (let i = 0; i < Math.round(seconds * 60); i++) { for (const m of list) m.step(keys(m)); s.step(); books(s); } };
const put = (s, id, x, z, turn = 0) => { const p = plan(s, id, x, z, turn, []); assert.ok(!p.error, p.error); return s.build(p.pieces); };
const parts = (s, g) => s.structures.filter(p => p.group === g);
const KINDS = { dozer: Dozer, excavator: Excavator, truck: Truck };

for (const [id, Kind] of Object.entries(KINDS)) test(`hand: the ${id} is lifted clear, carried over, turned and set down standing`, () => {
  const s = flat(), m = new Kind(s, { x: 20, z: 20, heading: 0 }); run(s, [m], 1); const rest = m.trackHeight();
  const to = { x: 42, z: 35, heading: 1.2 };
  run(s, [m], 2.5, () => ({ carry: to })); const p = m.pose();
  assert.ok(Math.hypot(p.x - to.x, p.z - to.z) < 0.2, `at ${p.x}, ${p.z}`); assert.ok(m.trackHeight() > rest + 1.5, 'not in the air'); assert.ok(m.aloft);
  run(s, [m], 3); const q = m.pose();
  assert.ok(!m.aloft && Math.abs(m.trackHeight() - rest) < 0.05, `rests at ${m.trackHeight()}`); assert.ok(Math.hypot(q.x - to.x, q.z - to.z) < 0.5 && m.up().y > 0.99);
  assert.ok(Math.abs(q.heading - 1.2) < 0.05, `heading ${q.heading}`);
  run(s, [m], 2, () => ({ drive: 1 })); assert.ok(Math.hypot(m.pose().x - q.x, m.pose().z - q.z) > 1.5, 'drives on');
});
test('hand: one on its side comes up the right way', () => {
  const s = flat(), m = new Dozer(s, { x: 20, z: 20, heading: 0 }); m.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true); assert.ok(m.tipped());
  run(s, [m], 0.5, () => ({ carry: { x: 20, z: 20 } })); run(s, [m], 2); assert.ok(!m.tipped());
});
test('hand: one stuck at the bottom of a pit comes out', () => {
  const s = flat(8); for (let k = 0; k < N * N; k++) if (Math.hypot(k % N * C - 20, Math.floor(k / N) * C - 20) < 4) s.packed[k] -= 6; s.standing = true; s.open();
  const m = new Excavator(s, { x: 20, z: 20, heading: 0 }); run(s, [m], 1); assert.ok(m.trackHeight() < 3); let under = 0;
  run(s, [m], 2, () => { under = Math.max(under, s.heightAt(m.pose().x, m.pose().z) - m.trackHeight()); return { carry: { x: 36, z: 20 } }; }); run(s, [m], 2);
  assert.ok(under < 0.05, `${under} m inside the wall`); assert.ok(Math.abs(m.trackHeight() - 8) < 0.1);
});
test('hand: the truck and the excavator keep what they carry, the dozer leaves its pile', () => {
  const s = flat(), t = new Truck(s, { x: 20, z: 20, heading: 0 }), e = new Excavator(s, { x: 40, z: 20, heading: 0 }), d = new Dozer(s, { x: 20, z: 45, heading: 0 });
  s.dig(55, 55, 4, 0.5); s.bucket -= 7; s.bed.load = 5; s.scoop.load = 2; books(s);
  run(s, [t, e, d], 2.5, m => m === d ? { blade: -1 } : {}); run(s, [t, e, d], 3, m => m === d ? { drive: 1 } : {}); assert.ok(s.blade.load > 0.1);
  run(s, [t, e, d], 2, m => ({ carry: { x: m === e ? 45 : 30, z: m.pose().z } }));
  assert.ok(Math.abs(s.bed.load - 5) < 1e-9 && Math.abs(s.scoop.load - 2) < 1e-9 && s.blade.load === 0, `${s.bed.load} ${s.scoop.load} ${s.blade.load}`);
  run(s, [t, e, d], 3); assert.ok(Math.abs(s.bed.load - 5) < 1e-9 && Math.abs(s.scoop.load - 2) < 1e-9);
});
test('hand: let go on top of another machine, or a post, it is set down beside it', () => {
  const s = flat(), a = new Truck(s, { x: 20, z: 20, heading: 0 }), b = new Dozer(s, { x: 40, z: 40, heading: 0 }); a.others = [b]; b.others = [a];
  run(s, [a, b], 1.5, m => m === b ? { carry: { x: 20, z: 20 } } : {}); assert.ok(b.trackHeight() > a.trackHeight() + 3, 'held above it'); run(s, [a, b], 3);
  const p = a.pose(), q = b.pose(); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 4 && Math.hypot(p.x - 20, p.z - 20) < 0.3); assert.ok(a.up().y > 0.99 && b.up().y > 0.99);
  put(s, 'silo', 45, 20); const post = s.structures.find(o => o.kind === 'post');
  run(s, [a, b], 2, m => m === b ? { carry: { x: post.x, z: post.z } } : {}); run(s, [a, b], 3);
  assert.ok(Math.hypot(b.pose().x - post.x, b.pose().z - post.z) > 1.5 && b.up().y > 0.99 && !b.aloft);
});
test('hand: at the edge of the map it stays inside', () => {
  const s = flat(), m = new Truck(s, { x: 20, z: 20, heading: 0 }); run(s, [m], 3, () => ({ carry: { x: -30, z: 90 } })); run(s, [m], 3); const p = m.pose();
  assert.ok(p.x > 1 && p.z < 62.75 && m.up().y > 0.99, `${p.x}, ${p.z}`);
});
test('hand: undo in mid air, and replay', () => {
  const s = flat(), m = new Truck(s, { x: 20, z: 20, heading: 0 }); run(s, [m], 0.5, () => ({ carry: { x: 30, z: 30 } })); const c = [s.save(), m.save()];
  run(s, [m], 2); const first = m.pose(); s.load(c[0]); m.load(c[1]); assert.ok(m.aloft); run(s, [m], 2); assert.deepStrictEqual(m.pose(), first);
  const old = m.save(); delete old.aloft; m.load(old); assert.strictEqual(m.aloft, null, 'saved before there was a hand');
});
test('hand: a line of sight finds the machine it meets', () => {
  const s = flat(), m = new Truck(s, { x: 20, z: 20, heading: 0.5 }), down = { x: 0, y: -1, z: 0 };
  const t = m.hit({ x: 20, y: 30, z: 20 }, down); assert.ok(t > 20 && t < 26, `${t}`); assert.strictEqual(m.hit({ x: 30, y: 30, z: 20 }, down), null);
});

test('pieces: each is known again from its parts, and moves as one', () => {
  for (const id of ['ramp', 'bridge', 'belt', 'silo', 'hose', 'drain']) for (let turn = 0; turn < 4; turn++) {
    const s = flat(), g = put(s, id, 30, 30, turn), a = about(parts(s, g)); assert.strictEqual(a.id, id); assert.ok(Math.hypot(a.x - 30, a.z - 30) < 0.01, `${id} ${a.x}, ${a.z}`);
    const p = plan(s, a.id, 32, 33, a.turn, [], g); assert.ok(!p.error, p.error); s.move(g, p.pieces);
    const b = about(parts(s, g)); assert.ok(Math.hypot(b.x - 32, b.z - 33) < 0.01 && b.turn === a.turn, `${id}: ${b.x}, ${b.z}`); assert.ok(s.structures.every(o => o.group === g)); run(s, [], 0.5);
    if (!['silo', 'hose', 'drain'].includes(id)) assert.strictEqual(a.turn, turn);
  }
});
test('pieces: a silo and a conveyor keep their soil, and the order of the others does not matter', () => {
  const s = flat(), belt = put(s, 'belt', 20, 20), silo = put(s, 'silo', 40, 45), other = put(s, 'silo', 50, 20);
  s.dig(8, 55, 4, 0.8); s.bucket -= 9; s.silos[0].held = 5; s.silos[1].held = 1; s.machines[0].held = 2; s.machines[0].slots[3] = 1; books(s);
  s.move(silo, plan(s, 'silo', 42, 50, 0, [], silo).pieces); s.move(belt, plan(s, 'belt', 20, 30, 1, [], belt).pieces); books(s);
  assert.strictEqual(s.silos.find(o => o.piece.group === silo).held, 5); assert.strictEqual(s.silos.find(o => o.piece.group === other).held, 1); assert.strictEqual(s.machines[0].volume(), 3);
  for (const list of [['silo', s.silos], ['belt', s.machines]]) assert.deepStrictEqual(s.structures.filter(p => p.kind === list[0]), list[1].map(m => m.piece), 'drawn by index');
  run(s, [], 5);
});
test('pieces: a hose stays on or off as it moves, and wets where it is now', () => {
  const s = flat(), g = put(s, 'hose', 20, 20); s.move(g, plan(s, 'hose', 40, 40, 0, [], g).pieces); run(s, [], 1);
  assert.ok(s.water.depth[160 * N + 160] > 0); assert.strictEqual(s.water.depth[80 * N + 80], 0);
  s.tap(s.water.springs[0]); s.move(g, plan(s, 'hose', 20, 20, 0, [], g).pieces); assert.strictEqual(s.water.springs[0].off, true);
});
test('pieces: a hose that came with the map can be dragged too, and what is left in it stays', () => {
  const s = SCENARIOS.find(m => m.id === 'ravine').build(), [h] = s.water.springs, { left } = h; s.water.move(h, 20, 20);
  assert.deepStrictEqual([s.water.springs[0].x, s.water.springs[0].z, s.water.springs[0].left], [20, 20, left]); run(s, [], 1);
});
