import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C, AREA } from './sim.js';
import { FEEL } from './feel.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';

await loadPhysics();
const none = { drive: 0, turn: 0, blade: 0 }, Z = 32.125;
const run = (s, d, seconds, keys = {}) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    d.step({ ...none, ...keys }); s.step();
    assert.ok(Math.abs(s.soilDrift()) < 1e-6, `drift ${s.soilDrift()}`);
    assert.ok(s.blade.load <= s.blade.capacity + 1e-9, 'over capacity');
  }
};
const start = (id, s = flat()) => { const d = new Dozer(s, { x: 10, z: Z, heading: 0 }); d.fit(id); run(s, d, 1); return [s, d]; };
const lower = (s, d, depth) => { for (let i = 0; i < 300 && !(s.blade.down && s.blade.edge <= 4 - depth); i++) run(s, d, 1 / 60, { blade: -1 }); };
// Soil standing above the original ground, on one side of the lane (-1 left, 1 right).
const heaped = (s, side, x1 = 99) => {
  let v = 0;
  for (let k = 0; k < N * N; k++) if ((Math.floor(k / N) * C - Z) * side > 1.2 && k % N * C < x1) v += Math.max(0, s.ground[k] - 4) * AREA;
  return v;
};
const ids = Object.keys(FEEL.blades);

test('blades: four, each with a name and a purpose', () => {
  assert.deepStrictEqual(ids, ['straight', 'u', 'angled', 'trench']);
  for (const id of ids) assert.ok(FEEL.blades[id].name && FEEL.blades[id].hint, id);
});

for (const id of ids) test(`blades: ${id} cuts, fills up, and still moves when full`, () => {
  const [s, d] = start(id); lower(s, d, 0.12); run(s, d, 14, { drive: 1 });
  assert.ok(s.blade.load > s.blade.capacity * 0.8, `load ${s.blade.load} of ${s.blade.capacity}`);
  assert.ok(d.speed() > 0.5, `speed ${d.speed()}`); assert.ok(d.up().y > 0.97);
  assert.ok(Math.abs(d.pose().z - Z) < 0.5, 'should track straight');
});

test('blades: the U-blade carries far more but cannot dig deep', () => {
  const [a] = start('straight'), [b, d] = start('u');
  assert.ok(b.blade.capacity > a.blade.capacity * 1.7, `${b.blade.capacity} against ${a.blade.capacity}`);
  lower(b, d, 1); assert.ok(b.blade.edge > 3.8, `edge at ${b.blade.edge}`);
});

test('blades: the angled blade throws soil to one side, and swings to the other', () => {
  const [s, d] = start('angled'); lower(s, d, 0.15); run(s, d, 9, { drive: 1 });
  const x = d.pose().x - 2, right = heaped(s, 1, x), left = heaped(s, -1, x);
  assert.ok(right > 1.5 && left < right * 0.1, `left ${left}, right ${right}`);
  const [s2, d2] = start('angled'); d2.swing(); run(s2, d2, 2); lower(s2, d2, 0.15); run(s2, d2, 9, { drive: 1 });
  const right2 = heaped(s2, 1, x), left2 = heaped(s2, -1, x);
  assert.ok(left2 > 1.5 && right2 < left2 * 0.1, `after swinging: left ${left2}, right ${right2}`);
});

test('blades: the trencher cuts a narrow, deep ditch and drives along it', () => {
  const [s, d] = start('trench'); lower(s, d, 0.6); run(s, d, 9, { drive: 1 });
  assert.ok(d.up().y > 0.97 && d.pose().x > 20, `up ${d.up().y}, x ${d.pose().x}`);
  const depth = z => { let v = 0, n = 0; for (let x = 14; x < 18; x += C) { v += 4 - s.heightAt(x, z); n++; } return v / n; };
  assert.ok(depth(Z) > 0.5, `middle ${depth(Z)}`);
  for (const side of [-1, 1]) assert.ok(depth(Z + side) < 0.1, `under a track ${depth(Z + side)}`);
});

test('blades: changing blade drops the load, and undo brings both back', () => {
  const [s, d] = start('straight'); lower(s, d, 0.15); run(s, d, 4, { drive: 1 });
  const load = s.blade.load; assert.ok(load > 1);
  const saved = [s.save(), d.save()];
  d.fit('trench'); assert.strictEqual(s.blade.load, 0); assert.ok(!s.blade.down); assert.ok(Math.abs(s.soilDrift()) < 1e-6);
  run(s, d, 1, { drive: 1 });
  s.load(saved[0]); d.load(saved[1]);
  assert.strictEqual(d.bladeId, 'straight'); assert.strictEqual(s.blade.load, load); assert.strictEqual(s.blade.width, FEEL.blades.straight.width);
});

test('blades: the chosen blade survives a reset of the map', () => {
  const [s, d] = start('u'); s.load(flat().save()); d.place({ x: 12, z: 30, heading: 0 });
  assert.strictEqual(d.bladeId, 'u'); assert.strictEqual(s.blade.width, FEEL.blades.u.width);
});
