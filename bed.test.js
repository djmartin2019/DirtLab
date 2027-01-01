import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { FEEL } from './feel.js';
import { loadPhysics } from './tracked.js';
import { rotate, undo } from './vector.js';
import { Dozer } from './dozer.js';
import { Excavator } from './excavator.js';
import { Truck } from './truck.js';
import { plan } from './kit.js';

await loadPhysics();
const B = FEEL.truck.bed, NEAR = Math.PI / 2;
const books = (s, i = '') => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`);
// An excavator at 25, 32 with a truck beside it.
const yard = ({ x = 31.5, z = 32, heading = NEAR, s = flat() } = {}) => {
  const e = new Excavator(s, { x: 25, z: 32, heading: 0 }), t = new Truck(s, { x, z, heading }); e.others = [t]; t.others = [e];
  const go = (ticks, keys = {}, drive = {}, each = () => {}) => { for (let i = 0; i < ticks; i++) { e.step(keys); t.step(drive); s.step(); books(s, i); each(i); } };
  go(60); return { s, e, t, go };
};
const local = (t, p) => { const at = t.body.translation(); return rotate(undo(t.body.rotation()), { x: p.x - at.x, y: p.y - at.y, z: p.z - at.z }); };
// Whether any corner of the bucket's bottom is in the truck, below the sides of its bed.
const inside = (e, t) => { const p = e.tip(), a = e.facing(e.arm.swing), { length, width } = FEEL.excavator.bucket;
  return [-1, 0, 1].some(i => [-1, 0, 1].some(j => { const u = i * length / 2, v = j * width / 2, q = local(t, { x: p.x + Math.cos(a) * u - Math.sin(a) * v, y: p.y, z: p.z + Math.sin(a) * u + Math.cos(a) * v }); return q.x > B.tail && q.x < B.lip && Math.abs(q.z) < B.half + 0.1 && q.y < B.side; })); };
const fill = (e, go, aim) => { let i = 0; for (; !e.full; i++) { assert.ok(i < 900, `only ${e.sim.scoop.load}`); go(1, { aim, dig: true }); } };

test('bed: three scoops fill it, and none of them lands on the ground', () => {
  const { s, e, t, go } = yard(); let n = 0;
  while (s.bed.load < B.capacity - 0.05) {
    assert.ok(n < 3, `${n} scoops left it at ${s.bed.load}`); fill(e, go, { x: 25, z: 38.5 - n }); const ground = s.soil().ground, before = s.bed.load;
    go(150, { aim: t.pose() }); assert.ok(s.scoop.load > 2.4, 'dropped it on the way'); e.empty(); go(150, { aim: t.pose() });
    assert.strictEqual(s.scoop.load, 0); assert.ok(Math.abs(s.bed.load - before - 2.5) < 0.05, `went from ${before} to ${s.bed.load}`); assert.ok(Math.abs(s.soil().ground - ground) < 0.05, 'missed'); n++;
  }
  assert.strictEqual(n, 3);
});
for (const heading of [0, 0.7, NEAR, 2.5, Math.PI, -1]) test(`bed: the bucket goes over a truck facing ${heading.toFixed(1)} and never through it`, () => {
  for (const z of [29, 32, 35]) {
    const { e, t, go } = yard({ heading, z }), clear = i => assert.ok(!inside(e, t), `in the truck, heading ${heading}, z ${z}, tick ${i}, ${JSON.stringify(local(t, e.tip()))}`);
    for (const aim of [{ x: 25, z: 25 }, { x: 25, z: 39 }, t.pose(), { x: 25, z: 25 }, t.pose(), { x: 33.5, z: 27 }, { x: 33.5, z: 38 }]) {
      go(200, { aim }, {}, clear); const p = e.tip(), q = e.nearest(aim), past = e.arm.r > 8.3 && p.y > 7.5; // or at full stretch over the truck, which hides what is behind it
      assert.ok(past || Math.hypot(p.x - q.x, p.z - q.z) < 0.4, `stopped ${Math.hypot(p.x - q.x, p.z - q.z)} m short, heading ${heading}, z ${z}`);
    }
  }
});
test('bed: and not on a slope either', () => {
  const s = flat(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) s.packed[j * N + i] = 3 + Math.max(0, i * C - 15) * 0.2; s.open();
  const { e, t, go } = yard({ s }); for (const aim of [{ x: 25, z: 25 }, t.pose(), { x: 25, z: 39 }]) go(130, { aim }, {}, i => assert.ok(!inside(e, t), `tick ${i}`));
});
test('bed: holding the button over the truck does not dig, and pointing near its edge aims inside', () => {
  const { s, e, t, go } = yard(), p = t.pose(), ground = s.ground.slice();
  go(200, { aim: { x: p.x, z: p.z - 2.4 }, dig: true }); assert.strictEqual(s.scoop.load, 0); assert.deepStrictEqual(s.ground, ground);
  const q = local(t, { ...e.tip() }); assert.ok(q.x > B.back + 0.5 && q.x < B.front - 0.5 && Math.abs(q.z) < 0.7, JSON.stringify(q));
});
test('bed: soil past the brim runs off the sides and is not lost', () => {
  const s = flat(), t = new Truck(s, { x: 32, z: 32, heading: 0 }), go = n => { for (let i = 0; i < n; i++) { t.step({}); s.step(); books(s, i); } }; go(60);
  s.bucket += 12; s.soilStart += 12; for (let i = 0; i < 24; i++) { s.dump(t.pose().x - 1, 32, 1, 0.5); go(4); } go(120);
  assert.ok(s.bed.load <= B.capacity + 1e-9 && s.bed.load > B.capacity - 0.2, `holds ${s.bed.load}`); let beside = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) beside += s.loose[j * N + i] * C * C; assert.ok(beside > 4, `${beside} m3 beside it`);
});
test('bed: soil that falls on the lip over the cab runs back into it, and soil beside the truck does not get in', () => {
  const s = flat(), t = new Truck(s, { x: 32, z: 32, heading: 0 }), go = n => { for (let i = 0; i < n; i++) { t.step({}); s.step(); books(s, i); } }; go(60);
  const pour = (x, z) => { s.soilStart += 0.2; s.drop(x, 9, z, 0.2); go(90); return s.bed.load; };
  assert.ok(Math.abs(pour(33.6, 32) - 0.2) < 1e-9); assert.ok(Math.abs(pour(32, 34) - 0.2) < 1e-9); assert.ok(Math.abs(pour(28.5, 32) - 0.2) < 1e-9);
});
test('bed: it keeps its load while the truck drives, and saves it', () => {
  const { s, t, go } = yard(); s.bed.load = 5; s.soilStart += 5;
  go(240, {}, { drive: 1, turn: 0.5 }); assert.strictEqual(s.bed.load, 5);
  const world = s.save(), kept = t.save(); go(60, {}, { drive: 1 }); s.bed.load = 0; s.load(world); t.load(kept); assert.strictEqual(s.bed.load, 5); books(s);
  const old = s.save(); delete old.bed; s.load(old); assert.strictEqual(s.bed.load, 0, 'a save from before it had one');
});
test('bed: flipping the truck empties it behind, and lying on its side does too', () => {
  const { s, t, go } = yard(); s.bed.load = 6; s.soilStart += 6; t.flip(); go(180); assert.ok(s.bed.load < 0.3, `kept ${s.bed.load}`);
  s.bed.load = 6; s.soilStart += 6; t.tune.antiTip = 0; const p = t.pose(); t.body.setTranslation({ x: p.x, y: 7, z: p.z }, true); t.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true); go(240); assert.strictEqual(s.bed.load, 0);
});
test('bed: a silo fills a truck parked under it', () => {
  const s = flat(), { pieces, error } = plan(s, 'silo', 32, 32, 0, []); assert.ok(!error, error); s.build(pieces);
  const o = s.silos[0], { silo } = o, long = silo.l > silo.w, t = new Truck(s, { x: silo.x + (long ? 0 : 1), z: silo.z + (long ? 1 : 0), heading: long ? -NEAR : 0 }), go = n => { for (let i = 0; i < n; i++) { t.step({}); s.step(); books(s, i); } };
  go(90); const p = t.pose(); assert.ok(Math.hypot(p.x - silo.x, p.z - silo.z) < 1.4, `pushed out to ${p.x}, ${p.z}`); assert.ok(t.up().y > 0.99);
  o.held = 6; s.soilStart += 6; s.gate(o); go(300); assert.ok(s.bed.load > 5, `caught ${s.bed.load}`);
});
test('bed: a ray from the camera finds the truck in front of the ground', () => {
  const s = flat(), t = new Truck(s, { x: 32, z: 32, heading: 0.6 }), p = t.pose(), eye = { x: p.x, y: p.y + 20, z: p.z + 20 };
  const l = Math.hypot(20, 18), hit = s.bed.hit(eye, { x: 0, y: -18 / l, z: -20 / l }); assert.ok(hit && hit.t < 27 && Math.hypot(hit.x - p.x, hit.z - p.z) < 3); assert.strictEqual(s.bed.hit(eye, { x: 1, y: 0, z: 0 }), null); assert.strictEqual(flat().bed.hit(eye, { x: 0, y: -1, z: 0 }), null);
});
