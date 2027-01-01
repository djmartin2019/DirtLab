import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { FEEL } from './feel.js';
import { loadPhysics } from './vehicle.js';
import { Excavator } from './excavator.js';
import { Truck } from './truck.js';
import { Ears } from './mix.js';

await loadPhysics();
const B = FEEL.truck.bed;
const loaded = (load = B.capacity, s = flat(), at = { x: 32, z: 32, heading: 0 }) => {
  const t = new Truck(s, at), go = (n, keys = {}, each = () => {}) => { for (let i = 0; i < n; i++) { t.step(keys); s.step(); assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`); each(i); } };
  go(60); s.bed.load = load; s.soilStart += load; return { s, t, go };
};
// m3 of loose soil ahead of and behind a place along x.
const spread = (s, x) => { let ahead = 0, behind = 0; for (let k = 0; k < N * N; k++) if (k % N * C > x) ahead += s.loose[k] * C * C; else behind += s.loose[k] * C * C; return { ahead, behind }; };

test('tip: holding it raises the bed, and letting go brings it back down', () => {
  const { s, go } = loaded(0); go(40, { tip: true }); const part = s.bed.tilt; assert.ok(part > 0.1 && part < B.tilt); go(200, { tip: true }); assert.strictEqual(s.bed.tilt, B.tilt); go(300); assert.strictEqual(s.bed.tilt, 0);
});
test('tip: the load slides out behind, and the truck can drive away from it', () => {
  const { s, t, go } = loaded(), from = t.pose(); go(20, { tip: true }); assert.strictEqual(s.bed.load, B.capacity, 'it went before the bed was steep');
  go(300, { tip: true }); const p = t.pose(); assert.ok(t.up().y > 0.97, `leaning ${t.up().y}`); assert.ok(Math.hypot(p.x - from.x, p.z - from.z) < 0.5, `pushed ${p.x - from.x}`);
  go(240, { tip: true, drive: 1 }); assert.strictEqual(s.bed.load, 0); const { ahead, behind } = spread(s, p.x - 1.5);
  assert.ok(behind > 5.5 && ahead < 2, `${behind} behind, ${ahead} ahead`); assert.ok(t.pose().x > p.x + 8, 'stuck');
});
test('tip: letting go part way keeps the rest', () => {
  const { s, go } = loaded(); let i = 0; while (s.bed.load > 4) { assert.ok(i++ < 200); go(1, { tip: true }); } go(200); assert.ok(s.bed.load > 0.5 && s.bed.load < 4, `${s.bed.load} left`); const kept = s.bed.load; go(60); assert.strictEqual(s.bed.load, kept);
});
test('tip: driving while it tips lays the soil in a strip', () => {
  const s = flat(), { t, go } = loaded(B.capacity, s, { x: 14, z: 32, heading: 0 }); go(420, { tip: true, drive: 1 }); let near = 99, far = 0;
  for (let k = 0; k < N * N; k++) if (s.loose[k] > 0.1) { near = Math.min(near, k % N * C); far = Math.max(far, k % N * C); } assert.ok(far - near > 6, `${far - near} m long`); assert.ok(t.up().y > 0.97);
});
test('tip: soil waits in the bed while the heap behind is as high as the tail', () => {
  const { s, t, go } = loaded(), x = t.pose().x; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (i * C < x - 3) s.packed[j * N + i] += 2.5; s.open();
  go(200, { tip: true }); assert.ok(s.bed.load > B.capacity - 1e-9, `${s.bed.load}`); go(200, { tip: true, drive: 1 }); assert.ok(s.bed.load < 1, `${s.bed.load} left after driving off`);
});
test('tip: a raised bed cannot be loaded, and a bucket over it rises out of the way', () => {
  const s = flat(), e = new Excavator(s, { x: 25, z: 32, heading: 0 }), t = new Truck(s, { x: 31.5, z: 32, heading: Math.PI / 2 }); e.others = [t]; t.others = [e];
  const go = (n, tip) => { for (let i = 0; i < n; i++) { e.step({ aim: { x: 31.5, z: 32 } }); t.step({ tip }); s.step(); } };
  go(200, false); assert.ok(s.bed.mouth(31.5, 32)); const low = s.bed.top(31.5, 32); go(200, true); assert.strictEqual(s.bed.mouth(31.5, 32), null); assert.ok(s.bed.top(31.5, 32) > low + 2);
  const p = e.tip(), over = s.bed.top(p.x, p.z); assert.ok(p.y > over - 0.05, `bucket at ${p.y}, bed up to ${over}`);
});
test('tip: undo and saves keep a half raised bed, and older saves have it down', () => {
  const { s, t, go } = loaded(); go(70, { tip: true }); const world = s.save(), truck = t.save(); go(90, { tip: true, drive: 1 }); const after = [s.save(), t.save()];
  s.load(world); t.load(truck); go(90, { tip: true, drive: 1 }); assert.deepStrictEqual([s.save(), t.save()], after); delete world.bed.tilt; s.load(world); assert.strictEqual(s.bed.tilt, 0);
});
test('tip: flipping puts the bed down', () => { const { s, t, go } = loaded(); go(100, { tip: true }); t.flip(); assert.strictEqual(s.bed.tilt, 0); go(60); });
test('tip: driving up a steep ramp with the bed down spills nothing', () => {
  const s = flat(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) s.packed[j * N + i] = 3 + Math.max(0, i * C - 30) * 0.36; s.open(); const { go } = loaded(6, s, { x: 24, z: 32, heading: 0 }); go(360, { drive: 1 }); assert.strictEqual(s.bed.load, 6);
});
test('tip: the rams and the sliding soil can be heard', () => {
  const { s, t, go } = loaded(), ears = new Ears(s, { truck: t }); let rams = 0, soil = 0; go(150, { tip: true }, () => { const h = ears.listen(1 / 60); rams = Math.max(rams, h.truck.rams); soil = Math.max(soil, h.soil); }); assert.ok(rams > 0.5, `${rams}`); assert.ok(soil > 0.3, `${soil}`);
});
