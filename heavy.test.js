import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { FEEL } from './feel.js';
import { loadPhysics } from './tracked.js';
import { Truck } from './truck.js';
import { Ears } from './mix.js';
import { plan } from './kit.js';
import { SCENARIOS } from './scenarios.js';

await loadPhysics();
const B = FEEL.truck.bed, top = FEEL.truck.speed;
const make = (load, s = flat(), x = 8) => { const t = new Truck(s, { x, z: 32, heading: 0 }), go = (n, keys = {}, each = () => {}) => { for (let i = 0; i < n; i++) { t.step(keys); s.step(); assert.ok(Math.abs(s.soilDrift()) < 1e-6); if (each(i) === false) return i; } return n; };
  go(60); s.bed.load = load; s.soilStart += load; return { s, t, go }; };
const slope = rise => { const s = flat(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) s.packed[j * N + i] = 3 + Math.max(0, i * C - 14) * rise; return s.open(); };

test('heavy: a full truck pulls away slower, and half a load is in between', () => {
  const [empty, half, full] = [0, B.capacity / 2, B.capacity].map(load => { const { t, go } = make(load); return go(600, { drive: 1 }, () => t.speed() < top * 0.8); });
  assert.ok(half > empty * 1.2 && full > half * 1.1, `${empty}, ${half}, ${full} ticks`); assert.ok(full < 240, `${full} ticks`);
});
test('heavy: it still reaches its top speed on the level', () => { const { t, go } = make(B.capacity); go(480, { drive: 1 }); assert.ok(t.speed() > top - 0.2, `${t.speed()}`); });
test('heavy: a full truck takes further to stop', () => {
  const [empty, full] = [0, B.capacity].map(load => { const { t, go } = make(load); go(480, { drive: 1 }); const a = t.pose().x; go(240); assert.ok(Math.abs(t.speed()) < 0.02, 'rolls on'); return t.pose().x - a; });
  assert.ok(full > empty * 1.3, `${empty} m empty, ${full} m full`); assert.ok(full < 5, `${full} m`);
});
test('heavy: full, it climbs a steep ramp, but slower than empty', () => {
  const [empty, full] = [0, B.capacity].map(load => { const { t, go } = make(load, slope(0.36)); go(900, { drive: 1 }, () => t.pose().x < 26); return t.speed(); });
  assert.ok(full > 1, `only ${full} m/s`); assert.ok(full < empty * 0.85, `${full} and ${empty} m/s`);
});
test('heavy: full, it stays parked on that ramp', () => { const { t, go } = make(B.capacity, slope(0.36), 24), x = t.pose().x; go(360); assert.ok(Math.abs(t.pose().x - x) < 0.15, `rolled ${t.pose().x - x}`); });
test('heavy: full, its tyres pack loose soil more', () => {
  const [empty, full] = [0, B.capacity].map(load => { const s = flat(); s.loose.fill(0.3); s.open(); const { go } = make(load, s), before = s.packed.reduce((a, b) => a + b); go(240, { drive: 1 }); return s.packed.reduce((a, b) => a + b) - before; });
  assert.ok(full > empty * 1.1, `${empty}, ${full}`);
});
test('heavy: its engine works harder with a load', () => {
  const [empty, full] = [0, B.capacity].map(load => { const { s, t, go } = make(load), ears = new Ears(s, { truck: t }); let e; go(360, { drive: 1 }, () => { e = ears.listen(1 / 60).truck.effort; }); return e; });
  assert.ok(full > empty + 0.2, `${empty}, ${full}`);
});
test('heavy: a full truck backs out of the pit on Big Dig, and drives out forward', () => {
  const map = SCENARIOS.find(m => m.id === 'bigdig');
  for (const drive of [-1, 1]) { // the ramp runs down toward -z, in front of where the dozer starts
    const s = map.build(), down = drive < 0 ? map.start.heading : map.start.heading + Math.PI, t = new Truck(s, { x: map.start.x, z: 31, heading: down }); let i = 0;
    for (; i < 60; i++) { t.step({}); s.step(); } const low = t.trackHeight(); s.bed.load = B.capacity; s.soilStart += B.capacity;
    for (i = 0; t.pose().z < map.start.z - 1; i++) { t.step({ drive }); s.step(); assert.ok(i < 1500, `stuck at ${t.pose().z}, height ${t.trackHeight()} from ${low}`); assert.ok(t.up().y > 0.85, 'tipping'); }
    assert.ok(t.trackHeight() > low + 2, `only ${t.trackHeight() - low} m up`); assert.ok(Math.abs(s.soilDrift()) < 1e-6);
  }
});
test('heavy: a full truck climbs a ramp a player has placed', () => {
  const { length: run, rise } = FEEL.kit, s = flat(), x = 30, y = s.heightAt(30, 32);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (i * C > x + run) s.packed[j * N + i] += rise; s.open();
  const made = plan(s, 'ramp', x + run / 2, 32, 0, []); assert.strictEqual(made.error, ''); s.build(made.pieces);
  const { t, go } = make(B.capacity, s, 20); go(1200, { drive: 1 }, () => t.pose().x < x + run + 4); assert.ok(t.pose().x > x + run + 3.9, `stopped at ${t.pose().x}`); assert.ok(t.trackHeight() > y + rise - 0.3, `height ${t.trackHeight()}`);
});
