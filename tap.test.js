// Hoses and drains: water that runs by itself, and the only way out for it.
import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C, AREA } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { plan, nearestBuilt } from './kit.js';
import { FEEL } from './feel.js';

const books = s => { assert.ok(Math.abs(s.waterDrift()) < 1e-6, `water drift ${s.waterDrift()}`); assert.ok(Math.abs(s.soilDrift()) < 1e-6, `soil drift ${s.soilDrift()}`); };
const run = (s, seconds, each = () => {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) { s.step(); each(s); } };
const put = (s, id, x, z) => { const p = plan(s, id, x, z, 0, []); assert.ok(!p.error, `${id}: ${p.error}`); return s.build(p.pieces); };
// Flat ground with a round hollow, so that water stays round the middle.
const bowl = () => { const s = flat(); for (let k = 0; k < N * N; k++) s.packed[k] -= 1.5 * Math.max(0, 1 - Math.hypot(k % N * C - 32, Math.floor(k / N) * C - 32) / 12); return s.open(); };

test('hose: placed, it runs at its rate and the water balances on every tick', () => {
  const s = bowl(); put(s, 'hose', 32, 32); run(s, 10, books);
  const v = s.water.volume(); assert.ok(Math.abs(v - 10 * FEEL.sim.hoseRate) < 0.05 * v, `${v} m3 in 10 s`);
});
test('hose: turned off it adds nothing, and on again it runs', () => {
  const s = bowl(); put(s, 'hose', 32, 32); const [h] = s.water.springs;
  s.tap(h); run(s, 2, books); assert.strictEqual(s.water.volume(), 0);
  s.tap(h); run(s, 2, books); assert.ok(s.water.volume() > 1);
});
test('hose: the rate can be tuned while it runs', () => {
  const s = bowl(); put(s, 'hose', 32, 32); s.setTune('hoseRate', 3); run(s, 2); assert.ok(Math.abs(s.water.volume() - 6) < 0.4, `${s.water.volume()}`);
});

test('drain: empties a pond no faster than its rate, and the water balances on every tick', () => {
  const s = bowl(); s.water.pour(32, 32, 5, 0.6); run(s, 1); put(s, 'drain', 32, 32);
  const before = s.water.volume(); run(s, 2, books); const gone = before - s.water.volume();
  assert.ok(gone > 1 && gone <= 2 * FEEL.sim.drainRate + 1e-6, `${gone} m3 in 2 s`);
  run(s, 40, books); assert.ok(s.water.volume() < before * 0.05, `${s.water.volume()} of ${before} left`);
});
test('drain: a hose and a drain in the same hollow settle, and do not flood it', () => {
  const s = bowl(); put(s, 'drain', 32, 32); put(s, 'hose', 36, 32); run(s, 40, books); const v = s.water.volume();
  run(s, 20, books); assert.ok(s.water.volume() < v + 1, `${v} then ${s.water.volume()}`);
});
test('drain: soil plugs it, and digging it out opens it again', () => {
  const s = bowl(); put(s, 'drain', 32, 32); while (s.bucket < 8) s.dig(8, 8, 3, 0.1);
  s.bucket -= 8; for (let n = 0; n < 9; n++) s.place(32 + (n % 3 - 1), 32 + (Math.floor(n / 3) - 1), 8 / 9); run(s, 4);
  s.water.pour(32, 32, 6, 0.3); const v = s.water.volume(); run(s, 3, books); assert.ok(Math.abs(s.water.volume() - v) < 1e-6, 'buried');
  for (let n = 0; n < 60; n++) s.dig(32, 32, 3, 0.05); run(s, 5, books); assert.ok(s.water.volume() < v - 1, 'dug out');
});
test('drain: it sinks when the ground under it is dug away', () => {
  const s = bowl(); put(s, 'drain', 32, 32); const [d] = s.water.drains, y = d.y;
  for (let n = 0; n < 20; n++) s.dig(32, 32, 3, 0.05); run(s, 1); assert.ok(s.water.drains[0].y < y - 0.5);
});

test('hose and drain: undo and replay give the same world', () => {
  const s = bowl(); put(s, 'hose', 36, 32); put(s, 'drain', 30, 32); run(s, 3); s.tap(s.water.springs[0]); const saved = s.save();
  const go = () => { s.tap(s.water.springs[0]); s.dig(33, 32, 2, 0.3); run(s, 4); return s.save(); };
  const first = go(); s.load(saved); assert.strictEqual(s.water.springs[0].off, true); assert.deepStrictEqual(go(), first);
});
test('hose and drain: taking one away stops it, and leaves the other', () => {
  const s = bowl(), h = put(s, 'hose', 36, 32), d = put(s, 'drain', 24, 32);
  assert.strictEqual(nearestBuilt(s.structures, 36, 33), h); s.demolish(h);
  assert.deepStrictEqual([s.water.springs.length, s.water.drains.length, s.structures.length], [0, 1, 1]);
  s.demolish(d); assert.deepStrictEqual([s.water.drains.length, s.structures.length], [0, 0]); run(s, 1, books); assert.strictEqual(s.water.volume(), 0);
});
test('a world saved before there were drains or taps still opens, with its springs running', () => {
  const s = SCENARIOS.find(m => m.id === 'ravine').build(), c = s.save(); delete c.water.drains; for (const p of c.water.springs) delete p.off;
  s.load(c); assert.deepStrictEqual(s.water.drains, []); const v = s.water.volume(); run(s, 1, books); assert.ok(s.water.volume() > v);
});

test('map sandbox: a hose lies ready, turned off, and can be taken away', () => {
  const s = SCENARIOS.find(m => m.id === 'sandbox').build(), [h] = s.water.springs;
  assert.ok(h?.off); run(s, 1, books); assert.strictEqual(s.water.volume(), 0);
  s.tap(h); run(s, 5, books); assert.ok(s.water.volume() > 2); s.demolish(h.group); assert.strictEqual(s.water.springs.length, 0);
});
test('any hose can be turned off, also the ones that belong to a map', () => {
  for (const id of ['ravine', 'flood']) {
    const s = SCENARIOS.find(m => m.id === id).build(), v = s.water.volume(); s.tap(s.water.springs[0]); run(s, 1, books); assert.ok(Math.abs(s.water.volume() - v) < 1e-6, id);
  }
});

test('hoses and drains fit the frame budget', () => {
  const s = SCENARIOS.find(m => m.id === 'sandbox').build(); s.water.pour(32, 32, 28, 0.2);
  for (const x of [10, 18, 26, 34]) { put(s, 'hose', x, 50); put(s, 'drain', x, 12); }
  run(s, 1); const t = performance.now(); run(s, 3); const ms = (performance.now() - t) / 180;
  console.log('  ms per tick, 5 hoses and 4 drains', ms.toFixed(2)); assert.ok(ms < 8);
});
