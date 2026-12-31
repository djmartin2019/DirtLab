import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C, AREA, LOOSE_TAN } from './sim.js';
import { yard, POND, PIT } from './scenarios.js';
import { RANGES } from './feel.js';
import './reference/sim.js'; // the original physics, a plain script that sets globalThis.DirtSim

const run = (s, seconds) => { for (let i = 0; i < seconds * 60; i++) s.step(); return s; };
const waterNear = (s, p, r) => {
  let v = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
    if (Math.hypot(i * C - p.x, j * C - p.z) < r) v += s.water.depth[j * N + i] * AREA;
  return v;
};
const cutBank = s => {
  const L = Math.hypot(PIT.x - POND.x, PIT.z - POND.z);
  for (let t = 5; t < 13; t += 0.25)
    s.dig(POND.x + (PIT.x - POND.x) * t / L, POND.z + (PIT.z - POND.z) * t / L, 1.6, 0.8);
};

test('soil reconciles on every tick while digging and dumping', () => {
  const s = yard();
  for (let i = 0; i < 600; i++) {
    if (i < 200) s.dig(30 + i * 0.05, 30, 1.5, 0.06);
    else if (i < 400) s.dump(40, 15, 1.5, 0.3);
    s.step();
    assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`);
  }
  assert.ok(s.soil().bucket >= 0);
});

test('water reconciles, including poured water', () => {
  const s = yard(); cutBank(s);
  for (let i = 0; i < 1200; i++) { if (i < 100) s.water.pour(50, 10, 2, 0.02); s.step(); }
  assert.ok(Math.abs(s.waterDrift()) < 1e-6, `drift ${s.waterDrift()}`);
});

test('a dumped pile settles at or below the angle of repose', () => {
  const s = flat(); s.dig(10, 10, 6, 1.5);
  while (s.bucket > 1e-9) { s.dump(40, 40, 1, 0.5); s.step(); }
  run(s, 30);
  let steepest = 0, peak = 0;
  for (let j = 100; j < 220; j++) for (let i = 100; i < 220; i++) {
    const k = j * N + i; peak = Math.max(peak, s.ground[k] - 4);
    steepest = Math.max(steepest, Math.abs(s.ground[k] - s.ground[k + 1]) / C, Math.abs(s.ground[k] - s.ground[k + N]) / C);
  }
  assert.ok(peak > 1, `pile should have height, got ${peak}`);
  assert.ok(steepest <= LOOSE_TAN + 0.03, `steepest slope ${steepest}`);
  console.log('  peak', peak.toFixed(2), 'steepest', Math.atan(steepest) * 180 / Math.PI);
});

test('the bank holds the pond until it is cut, then the pit floods', () => {
  const held = run(yard(), 15);
  assert.ok(waterNear(held, PIT, 9) < 0.01, `leak ${waterNear(held, PIT, 9)}`);
  const s = yard(); cutBank(s); run(s, 40);
  console.log('  pit water m3', waterNear(s, PIT, 9).toFixed(1), 'of', s.water.volume().toFixed(1));
  assert.ok(waterNear(s, PIT, 9) > 20);
});

test('the same inputs give the same world', () => {
  const go = () => { const s = yard(); for (let i = 0; i < 120; i++) { s.dig(30, 30, 1.5, 0.05); if (i > 60) s.dump(35, 20, 1, 0.2); s.step(); } return s; };
  assert.deepStrictEqual(go().ground, go().ground);
});

test('undo restores everything, so replaying gives the same world', () => {
  const s = yard(); s.dig(30, 30, 2, 1); run(s, 0.25); // 15 ticks: odd, so the slump direction matters
  const saved = s.save();
  const replay = () => {
    for (let i = 0; i < 90; i++) { if (i < 60) s.dump(40, 15, 1.5, 0.1); s.step(); }
    return s.save();
  };
  const first = replay(); s.load(saved);
  assert.deepStrictEqual(replay(), first);
});

test('default settings match the original physics exactly', () => {
  const go = s => {
    cutBank(s);
    for (let i = 0; i < 300; i++) {
      if (i < 100) s.dig(30 + i * 0.05, 30, 1.5, 0.06); else if (i < 200) s.dump(40, 15, 1.5, 0.3);
      if (i < 60) (s.water.pour ? s.water : s).pour(50, 10, 2, 0.02);
      s.step();
    }
    return s;
  };
  const now = go(yard()), then = go(globalThis.DirtSim.yard());
  for (const k of ['ground', 'packed', 'loose', 'turf']) assert.deepStrictEqual(now[k], then[k], k);
  for (const [k, old] of [['depth', 'water'], ['fx', 'fx'], ['fy', 'fy']]) assert.deepStrictEqual(now.water[k], then[old], old);
  assert.strictEqual(now.bucket, then.bucket);
});

test('lowering the angle of repose makes a resting pile slide', () => {
  const s = flat(); s.dig(10, 10, 6, 1.5);
  while (s.bucket > 1e-9) { s.dump(40, 40, 1, 0.5); s.step(); }
  run(s, 10);
  const top = () => { let m = 0; for (const h of s.ground) m = Math.max(m, h); return m; };
  const before = top();
  s.awake = false; s.setTune('reposeDeg', 20);
  for (let i = 0; i < 600; i++) { s.step(); assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`); }
  assert.ok(top() < before - 0.2, `peak ${before} then ${top()}`);
});

test('an unknown setting is refused', () => {
  const s = flat();
  assert.throws(() => s.setTune('gravity', 1));
  assert.throws(() => s.setTune('slumpRate', NaN));
});

for (const name of ['reposeDeg', 'slumpRate', 'waterDamp']) for (const value of RANGES[name].slice(0, 2))
  test(`the books balance with ${name} at ${value}`, () => {
    const s = yard(); s.setTune(name, value); cutBank(s);
    for (let i = 0; i < 300; i++) {
      if (i < 100) s.dig(47, 21, 1.5, 0.06); else if (i < 200) s.dump(40, 15, 1.5, 0.3);
      if (i < 60) s.water.pour(50, 10, 2, 0.02);
      s.step();
      assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: soil drift ${s.soilDrift()}`);
      assert.ok(Math.abs(s.waterDrift()) < 1e-6, `tick ${i}: water drift ${s.waterDrift()}`);
    }
    for (const [k, layer] of Object.entries({ packed: s.packed, loose: s.loose, water: s.water.depth })) assert.ok(layer.every(v => v >= 0), `${k} went negative`);
  });

// ---------- blade. Heading 0 points along +x. flat() ground is at 4 m.
const push = (s, metres, { speed = 2, turn = 0, each = () => {} } = {}) => {
  const b = s.blade, step = speed / 60;
  for (let i = 0, n = Math.round(metres / step); i < n; i++) {
    const h = b.heading + turn / 60;
    s.blade.moveTo(b.x + Math.cos(h) * step, b.z + Math.sin(h) * step, h, b.edge);
    s.step(); each(i);
  }
};
const balanced = s => i => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`);

test('blade: a pass at zero depth moves nothing', () => {
  const s = flat(), before = s.ground.slice();
  s.blade.lower(20, 32, 0, 4); push(s, 10); s.blade.lift();
  assert.strictEqual(s.blade.load, 0);
  assert.deepStrictEqual(s.ground, before);
});

test('blade: 10 cm deep over 10 m removes the expected volume', () => {
  for (const [heading, slack] of [[0, 0.001], [0.6, 0.05]]) for (const speed of [0.5, 5]) {
    // start between columns, so 10 m covers exactly 40 rows
    const s = flat(); s.blade.lower(20.1, 32, heading, 3.9); s.blade.capacity = 100;
    push(s, 10, { speed, each: balanced(s) });
    const want = 10 * s.blade.width * 0.1;
    assert.ok(Math.abs(s.blade.load - want) <= want * slack, `heading ${heading}, ${speed} m/s: ${s.blade.load} of ${want}`);
  }
});

test('blade: one long move cuts the same as many short ones', () => {
  const s = flat(); s.blade.lower(20, 32, 0, 3.9); s.blade.capacity = 100;
  s.blade.moveTo(30, 32, 0, 3.9);
  assert.ok(Math.abs(s.blade.load - s.blade.width) < 1e-6, `${s.blade.load}`);
});

test('blade: a full blade spills off both sides', () => {
  const mid = 32.125; // centred on the columns it cuts: see the half-cell note in CLAUDE.md
  const s = flat(); s.blade.lower(15.1, mid, 0, 3.8); push(s, 20, { each: balanced(s) });
  assert.ok(Math.abs(s.blade.load - s.blade.capacity) < 1e-9, `load ${s.blade.load}`);
  const side = sign => {
    let v = 0;
    for (let j = 0; j < N; j++) if ((j * C - mid) * sign > s.blade.width / 2) for (let i = 0; i < N; i++) v += Math.max(0, s.ground[j * N + i] - 4) * AREA;
    return v;
  };
  const left = side(-1), right = side(1);
  assert.ok(left > 1 && right > 1, `left ${left}, right ${right}`);
  assert.ok(Math.abs(left - right) < 0.1 * left, `left ${left}, right ${right}`);
});

test('blade: the books balance on every tick through turns, slopes, reverse and lifts', () => {
  const s = yard(), each = balanced(s);
  for (const [x, z, heading, turn] of [[40, 21, 0, 0.3], [30, 50, -1, 0], [60, 60, 0.7, 0], [3, 3, 3.5, -0.5]]) {
    s.blade.lower(x, z, heading, s.heightAt(x, z) - 0.3);
    push(s, 9, { turn, each }); push(s, -2, { speed: -2, each });
    s.blade.lift(); each('lift'); assert.strictEqual(s.blade.load, 0);
    run(s, 0.5); each('after');
  }
  for (const k of ['packed', 'loose']) assert.ok(s[k].every(v => v >= 0), `${k} went negative`);
});

test('blade: lifting drops the load in front', () => {
  const s = flat(); s.blade.lower(20, 32, 0, 3.9); push(s, 5);
  const { load, x } = s.blade, before = s.ground.slice();
  s.blade.lift();
  let front = 0;
  for (let k = 0; k < N * N; k++) { const d = s.ground[k] - before[k]; if (d) assert.ok(k % N * C >= x - C / 2, 'soil landed behind'); front += d * AREA; }
  assert.ok(load > 1 && Math.abs(front - load) < 1e-9, `${front} of ${load}`);
  assert.strictEqual(s.blade.load, 0);
});

test('blade: reversing, or moving while lifted, takes nothing', () => {
  const s = flat(), before = s.ground.slice();
  s.blade.lower(30, 32, 0, 3.7); push(s, -5, { speed: -2 }); s.blade.lift();
  s.blade.moveTo(40, 32, 0, 3.7);
  assert.deepStrictEqual(s.ground, before);
});

test('blade: backing up leaves the pile where it was, ready to push again', () => {
  const s = flat(), each = balanced(s); s.blade.lower(20, 32, 0, 3.9); push(s, 6, { each });
  const { load, x } = s.blade; assert.ok(load > 1.5);
  push(s, -0.02, { speed: -0.6, each }); assert.strictEqual(s.blade.load, load, 'settling back a little keeps the load');
  push(s, -2, { speed: -2, each }); assert.strictEqual(s.blade.load, 0); assert.ok(s.blade.down, 'the blade stays down');
  let front = 0, behind = 0;
  for (let k = 0; k < N * N; k++) { if (k % N * C > x - C) front += s.loose[k] * AREA; else behind += s.loose[k] * AREA; }
  assert.ok(front > load * 0.85, `${front} of ${load} in front, ${behind} behind`);
  push(s, 3, { each }); assert.ok(s.blade.load > load * 0.6, `picked up ${s.blade.load} of ${load}`);
});

test('blade: loose soil does not slide back under a slow blade', () => {
  const s = flat(); s.loose.fill(0.5); s.open();
  s.blade.lower(20, 32, 0, 4); s.blade.capacity = 100; push(s, 5, { speed: 0.5 });
  const left = s.heightAt(s.blade.x - 0.5, 32) - 4;
  assert.ok(left < 0.05, `${left} m left behind the blade`);
});

// Lower the ground by `depth` for x between two values.
const sink = (s, x0, x1, depth) => {
  for (let k = 0; k < N * N; k++) { const x = k % N * C; if (x > x0 && x < x1) s.packed[k] -= depth; }
  return s.open();
};
test('blade: soil pushed over an edge falls off, even if the blade then stops', () => {
  const s = sink(flat(), 30, 50, 2.5), each = balanced(s);
  s.blade.lower(20, 32, 0, 3.8); push(s, 7, { each }); // the load reaches 1.5 m ahead, so it is still all on solid ground
  assert.ok(s.blade.load > 2, `arrived with ${s.blade.load}`);
  push(s, 3.1, { each });
  let sawAir = 0; for (let i = 0; i < 120; i++) { s.step(); each(i); sawAir = Math.max(sawAir, s.soil().air); }
  assert.ok(s.blade.load < 0.1, `${s.blade.load} still on the blade`);
  assert.ok(sawAir > 0, 'a deep drop should fall through the air');
  let pit = 0; for (let k = 0; k < N * N; k++) if (k % N * C > 30.2) pit += s.loose[k] * AREA;
  assert.ok(pit > 1.5, `only ${pit} reached the pit`);
});

test('blade: a loaded blade fills a hollow level with its edge', () => {
  const s = sink(flat(), 30, 32, 0.35), each = balanced(s); // 15 cm below the edge
  s.blade.lower(20, 32, 0, 3.8); push(s, 15, { speed: 2.5, each });
  for (let x = 30.25; x < 32; x += C) assert.ok(Math.abs(s.heightAt(x, 32) - 3.8) < 0.04, `x ${x}: ${s.heightAt(x, 32)}`);
  assert.ok(s.blade.load > 1, 'the rest stays on the blade');
});

test('blade: undo in the middle of a push restores the load', () => {
  const s = flat(); s.blade.lower(20, 32, 0, 3.8); push(s, 3);
  const saved = s.save(), load = s.blade.load;
  push(s, 3); const first = s.save();
  s.load(saved); assert.strictEqual(s.blade.load, load); balanced(s)('load');
  push(s, 3); assert.deepStrictEqual(s.save(), first);
});

test('a tick fits the frame budget', () => {
  const s = yard(); cutBank(s); run(s, 2);
  const t = performance.now();
  for (let i = 0; i < 120; i++) { s.awake = true; s.step(); }
  const ms = (performance.now() - t) / 120;
  console.log('  ms per tick', ms.toFixed(2));
  assert.ok(ms < 8);
});
