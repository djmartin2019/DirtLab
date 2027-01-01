import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { yard } from './scenarios.js';
import { FEEL } from './feel.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';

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

// Average of a layer in a strip of columns alongside x from 20 to 26.
const strip = (s, layer, z0, z1) => {
  let v = 0, n = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (i * C >= 20 && i * C <= 26 && j * C >= z0 && j * C <= z1) { v += s[layer][j * N + i]; n++; }
  return v / n;
};
const fluffy = depth => { const s = flat(); s.loose.fill(depth); s.turf.fill(0); return s.open(); };

test('dozer: tracks pack loose soil and leave ruts', () => {
  const s = fluffy(0.3), d = start(s, 12, 32.125); run(s, d, 8, { drive: 1 }, balanced(s));
  const z = 32.125 + FEEL.dozer.gauge / 2; // the right track's centre line
  assert.ok(strip(s, 'loose', z - 0.2, z + 0.2) < 0.05, `loose under the track ${strip(s, 'loose', z - 0.2, z + 0.2)}`);
  assert.ok(strip(s, 'packed', z - 0.2, z + 0.2) > 3.2);
  const rut = 4.3 - strip(s, 'ground', z - 0.2, z + 0.2); assert.ok(rut > 0.02 && rut < 0.12, `rut ${rut}`);
  assert.ok(strip(s, 'ground', z + 0.3, z + 0.7) > 4.3, 'squeezed soil should stand beside the rut');
  assert.ok(Math.abs(strip(s, 'loose', 40, 42) - 0.3) < 1e-9, 'soil off to the side is untouched');
});

test('dozer: deep loose soil takes several passes, and speed does not matter', () => {
  const packed = (speed, passes) => {
    const s = fluffy(1.5), d = start(s, 12, 32.125); d.tune.speed = speed;
    for (let p = 0; p < passes; p++) while (p % 2 ? d.pose().x > 12 : d.pose().x < 32) run(s, d, 1 / 60, { drive: p % 2 ? -1 : 1 });
    return strip(s, 'packed', 32.925, 33.325) - 3;
  };
  const slow = packed(1.5, 1), fast = packed(3, 1), three = packed(3, 3);
  assert.ok(slow > 0.2 && slow < 0.8, `one pass packs ${slow}`);
  assert.ok(Math.abs(slow - fast) < 0.1 * slow, `slow ${slow}, fast ${fast}`);
  assert.ok(three > 2 * fast, `one ${fast}, three ${three}`);
});

test('dozer: leaves track marks on loose soil, and digging clears them', () => {
  const s = fluffy(1.5), d = start(s, 12, 32.125); run(s, d, 6, { drive: 1 });
  const right = 32.125 + FEEL.dozer.gauge / 2;
  assert.ok(strip(s, 'tread', right - 0.2, right + 0.2) > 150, `mark ${strip(s, 'tread', right - 0.2, right + 0.2)}`);
  assert.strictEqual(strip(s, 'tread', 40, 42), 0);
  s.dig(22, right, 1, 0.05);
  assert.strictEqual(s.tread[Math.round(right / C) * N + Math.round(22 / C)], 0);
});

test('dozer: track marks survive on a steep loose pile', () => {
  const s = yard(), d = start(s, 39, 21), each = balanced(s);
  while (d.pose().x < 54) run(s, d, 1 / 60, { drive: 1 }, each);
  run(s, d, 2, {}, each);
  let marked = 0; for (let k = 0; k < N * N; k++) if (s.tread[k] > 64 && s.loose[k] > 0.3) marked++;
  assert.ok(marked > 40, `${marked} columns still marked`); // two tracks, two columns wide, over about 8 m: 128 at most
});

test('dozer: parked, or on firm ground, it changes nothing', () => {
  const a = fluffy(0.3), da = start(a, 20), soft = a.packed.slice(); run(a, da, 3);
  let worst = 0; a.packed.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - soft[k])); });
  assert.ok(worst < 0.002, `parked, it packed ${worst}`);
  const b = flat(), db = start(b, 20), firm = b.ground.slice(); run(b, db, 3, { drive: 1, turn: 0.5 });
  assert.deepStrictEqual(b.ground, firm);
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
