import test from 'node:test';
import assert from 'node:assert';
import { flat, yard, N, C } from './sim.js';
import { FEEL } from './feel.js';
import { loadPhysics, Dozer } from './vehicle.js';

await loadPhysics();
const none = { drive: 0, turn: 0, blade: 0 };
const run = (s, d, seconds, keys = {}, each = () => {}) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) { d.step({ ...none, ...keys }); s.step(); each(i); }
};
const balanced = s => i => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`);
const start = (s, x = 20, z = 32, heading = 0) => { const d = new Dozer(s, { x, z, heading }); run(s, d, 1.5); return d; };

test('dozer: settles level on flat ground and stays put', () => {
  const s = flat(), d = start(s), a = d.pose(); run(s, d, 3); const b = d.pose();
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 0.01, 'crept');
  assert.ok(d.up().y > 0.999);
  assert.ok(Math.abs(d.trackHeight() - 4) < 0.06, `tracks at ${d.trackHeight()}`);
});

test('dozer: drives forward and back, and turns left and right', () => {
  const s = flat(), d = start(s, 32);
  run(s, d, 3, { drive: 1 }); assert.ok(d.pose().x > 32 + FEEL.dozer.speed * 2, `x ${d.pose().x}`);
  assert.ok(Math.abs(d.speed() - FEEL.dozer.speed) < 0.1, `speed ${d.speed()}`);
  const h = d.pose().heading; run(s, d, 1, { turn: 1 }); assert.ok(d.pose().heading < h - 0.3, 'left turns toward -z');
  run(s, d, 2, { turn: -1 }); assert.ok(d.pose().heading > h + 0.3);
  run(s, d, 2, { drive: -1 }); assert.ok(d.speed() < -1);
});

test('dozer: slows in proportion to the load on the blade', () => {
  const at = share => {
    const s = flat(), d = start(s, 10); s.blade.load = s.blade.capacity * share; // only the number matters here
    run(s, d, 4, { drive: 1 }); return d.speed();
  };
  const empty = at(0), half = at(0.5), full = at(1);
  assert.ok(full < empty * 0.7, `empty ${empty}, full ${full}`);
  assert.ok(Math.abs((empty - half) / (empty - full) - 0.5) < 0.05, `${empty} ${half} ${full}`);
  assert.ok(full > 0.3, `stalled at ${full}`);
});

test('dozer: cuts an even lane, slows down, and drops the load in front', () => {
  const s = flat(), d = start(s, 12), each = balanced(s);
  while (!s.blade.down) run(s, d, 1 / 60, { blade: -1 }, each);
  while (s.blade.edge > 3.85) run(s, d, 1 / 60, { blade: -1 }, each);
  run(s, d, 9, { drive: 1 }, each);
  assert.ok(s.blade.load > 1.5, `load ${s.blade.load}`);
  assert.ok(d.speed() < FEEL.dozer.speed * 0.8, `speed ${d.speed()}`);
  // the lane it has driven through should be flat, not a washboard
  let lo = 9, hi = 0; for (let x = 16; x < s.blade.x - 1; x += C) { const h = s.heightAt(x, 32); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  assert.ok(hi - lo < 0.06 && Math.abs(lo - s.blade.edge) < 0.06, `lane from ${lo} to ${hi}, edge ${s.blade.edge}`);
  const before = s.soil().ground, load = s.blade.load;
  run(s, d, 1.5, { blade: 1 }, each);
  assert.strictEqual(s.blade.load, 0); assert.ok(!s.blade.down);
  assert.ok(Math.abs(s.soil().ground - before - load) < 1e-6);
});

test('dozer: holds still on a slope and can climb it', () => {
  const s = flat();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) s.packed[j * N + i] = 3 + Math.max(0, i * C - 15) * 0.3;
  s.open();
  const d = start(s, 25), x = d.pose().x;
  run(s, d, 4); assert.ok(Math.abs(d.pose().x - x) < 0.15, `slid ${d.pose().x - x}`);
  run(s, d, 4, { drive: 1 }); assert.ok(d.pose().x > x + 2, `climbed ${d.pose().x - x}`);
});

test('dozer: rough driving stays upright, on the map, and balanced', () => {
  const s = yard(), d = start(s, FEEL.dozer.start.x, FEEL.dozer.start.z, FEEL.dozer.start.heading), each = balanced(s);
  const W = (N - 1) * C;
  for (let leg = 0; leg < 24; leg++) {
    run(s, d, 2, { drive: leg % 5 === 4 ? -1 : 1, turn: [0, 0.4, 0, -1, 0.7, 0][leg % 6], blade: [-1, 0, 0, 1][leg % 4] }, i => {
      each(i); const p = d.pose();
      assert.ok(p.x > 0 && p.z > 0 && p.x < W && p.z < W && Number.isFinite(p.y), `leg ${leg}: ${JSON.stringify(p)}`);
      assert.ok(d.up().y > 0.3, `leg ${leg}: tipped over, ${d.up().y}`);
    });
  }
});

test('dozer: upside down it rests on its roof, and flip puts it back on its tracks', () => {
  for (const x of [32, 1.5]) { // in the open, and against the map edge
    const s = flat(), d = start(s, x), each = balanced(s);
    d.tune.antiTip = 0;
    d.body.setTranslation({ x: d.pose().x, y: 7, z: 32 }, true); d.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true);
    run(s, d, 3, {}, each);
    assert.ok(d.up().y < -0.8, 'still upside down'); // roof and hood corners make a 30 degree lean
    assert.ok(d.pose().y > 5.3, `sank to ${d.pose().y}`);
    assert.ok(d.tipped());
    const a = d.pose(); d.flip(); run(s, d, 1.5, {}, each); const b = d.pose();
    assert.ok(d.up().y > 0.99 && !d.tipped(), `up ${d.up().y}`);
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1.5, 'moved away');
    assert.ok(Math.cos(a.heading - b.heading) > 0.95, 'turned round');
  }
});

test('dozer: stopping keeps the load, reversing leaves it', () => {
  const s = flat(), d = start(s, 12), each = balanced(s);
  run(s, d, 2, { blade: -1 }, each); run(s, d, 4, { drive: 1 }, each);
  run(s, d, 0.5, {}, each); const load = s.blade.load; assert.ok(load > 1);
  run(s, d, 3, {}, each); assert.ok(s.blade.load > load * 0.98, `kept ${s.blade.load} of ${load}`);
  run(s, d, 1, { drive: -1 }, each); assert.strictEqual(s.blade.load, 0); assert.ok(d.speed() < -1.5);
});

test('dozer: flip drops the load and keeps the books', () => {
  const s = flat(), d = start(s, 12), each = balanced(s);
  run(s, d, 2, { blade: -1 }, each); run(s, d, 4, { drive: 1 }, each); assert.ok(s.blade.load > 1);
  d.flip(); each('flip'); assert.strictEqual(s.blade.load, 0); assert.ok(!s.blade.down);
});

test('dozer: undo restores it exactly', () => {
  const s = yard(), d = start(s, 16, 46); run(s, d, 2, { drive: 1, blade: -1 });
  const saved = [s.save(), d.save()];
  const go = () => { run(s, d, 3, { drive: 1, turn: 0.3 }); return [s.save(), d.pose(), d.speed()]; };
  const first = go(); s.load(saved[0]); d.load(saved[1]);
  assert.deepStrictEqual(go(), first);
});

test('dozer: a tick while pushing fits the frame budget', () => {
  const s = yard(), d = start(s, 16, 46); run(s, d, 1, { blade: -1 }); run(s, d, 1, { drive: 1 });
  const t = performance.now(); run(s, d, 2, { drive: 1 }); const ms = (performance.now() - t) / 120;
  console.log('  ms per tick with dozer', ms.toFixed(2)); assert.ok(ms < 8);
});
