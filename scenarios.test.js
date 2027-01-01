import test from 'node:test';
import assert from 'node:assert';
import { N, C, AREA } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';

await loadPhysics();
const none = { drive: 0, turn: 0, blade: 0 };
const run = (s, d, seconds, keys = {}, each = () => {}) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) { d?.step({ ...none, ...keys }); s.step(); each(i); }
};
const books = s => i => {
  assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: soil drift ${s.soilDrift()}`);
  assert.ok(Math.abs(s.waterDrift()) < 1e-6, `tick ${i}: water drift ${s.waterDrift()}`);
};
const at = (s, layer, x, z) => s[layer][Math.round(z / C) * N + Math.round(x / C)];
const map = id => SCENARIOS.find(m => m.id === id);

test('maps: eight, with unique ids and everything the page needs', () => {
  assert.strictEqual(SCENARIOS.length, 8);
  assert.strictEqual(new Set(SCENARIOS.map(m => m.id)).size, 8);
  for (const m of SCENARIOS) assert.ok(m.name && m.hint && Number.isFinite(m.start.x + m.start.z + m.start.heading), m.id);
});

for (const m of SCENARIOS) test(`map ${m.id}: balances, stays put, and the dozer can drive off and push`, () => {
  const s = m.build(), each = books(s), before = s.ground.slice();
  for (const [k, layer] of Object.entries({ rock: s.rock, packed: s.packed, loose: s.loose, water: s.water.depth })) assert.ok(layer.every(v => v >= 0 && v < 25), `${k} out of range`);
  const d = new Dozer(s, m.start);
  run(s, d, 1, {}, each);
  assert.ok(d.up().y > 0.95, `starts on a slope: ${d.up().y}`);
  assert.ok(at(s.water, 'depth', m.start.x, m.start.z) < 0.01, 'starts in water');
  run(s, d, 1.6, { blade: -1 }, each); run(s, d, 4, { drive: 1 }, each);
  assert.ok(d.up().y > 0.7 && Math.hypot(d.pose().x - m.start.x, d.pose().z - m.start.z) > 3, 'should get going');
  run(s, d, 3, { drive: -1, turn: 0.5 }, each);
  // Loose slopes may settle when the map opens, but the land itself should not fall down.
  let moved = 0; const p = m.start;
  for (let k = 0; k < N * N; k++) if (Math.hypot(k % N * C - p.x, Math.floor(k / N) * C - p.z) > 16) moved += Math.abs(s.ground[k] - before[k]) * AREA / 2;
  assert.ok(moved < 60, `${moved.toFixed(0)} m3 slid on its own`);
});

test('map ravine: the stream runs the length of the gully to the pool', () => {
  const s = map('ravine').build(); const pool = () => { let v = 0; for (let j = 220; j < N; j++) for (let i = 0; i < N; i++) v += s.water.depth[j * N + i]; return v * AREA; };
  const a = pool(); run(s, null, 60, {}, i => { if (i % 60 === 0) books(s)(i); });
  assert.ok(pool() > a + 1, `pool went from ${a} to ${pool()}`);
});

test('map landslide: the road is under loose soil in the middle and bare rock at the ends', () => {
  const s = map('landslide').build();
  assert.ok(at(s, 'loose', 32, 32) > 1); assert.ok(at(s, 'packed', 32, 32) < 1e-9);
  for (const x of [3, 61]) assert.ok(at(s, 'loose', x, 33) + at(s, 'packed', x, 33) < 1e-9, `x ${x}`);
});

test('map flood: water comes through the gap, unless it is filled', () => {
  const site = plug => {
    const s = map('flood').build(); s.water.springs[0].rate *= 6; // hurry it along
    if (plug) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.abs(j * C - 22) < 1.5 && Math.abs(i * C - 34) < 8) {
      const k = j * N + i, h = Math.max(0, 5 - s.ground[k]); s.packed[k] += h; s.ground[k] += h; s.soilStart += h * AREA;
    }
    run(s, null, 75);
    let v = 0; for (let j = Math.round(28 / C); j < N; j++) for (let i = 0; i < N; i++) v += s.water.depth[j * N + i]; books(s)('end');
    return v * AREA;
  };
  const open = site(false), shut = site(true);
  assert.ok(open > 50, `only ${open} m3 came through`); assert.ok(shut < 1, `${shut} m3 leaked`);
});

// Steer through a list of points, as a player would. Returns the dozer.
const drive = (s, start, points) => {
  const d = new Dozer(s, start);
  for (const [x, z] of points) {
    let ticks = 0;
    while (Math.hypot(x - d.pose().x, z - d.pose().z) > 1.5) {
      const p = d.pose(), e = Math.atan2(z - p.z, x - p.x) - p.heading, off = Math.atan2(Math.sin(e), Math.cos(e));
      d.step({ ...none, drive: Math.abs(off) < 0.6 ? 1 : 0, turn: Math.max(-1, Math.min(1, -off * 3)) }); s.step();
      assert.ok(++ticks < 40 * 60, `stuck at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} on the way to ${x}, ${z}`);
      assert.ok(d.up().y > 0.6, `tipping at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    }
  }
  return d;
};
test('map landslide: the ramp leads from the road to the top', () => {
  const m = map('landslide'), d = drive(m.build(), m.start, [[58, 40], [58, 33], [58, 18], [58, 6], [48, 5]]);
  assert.ok(d.trackHeight() > 12, `only got to ${d.trackHeight()}`);
});
test('map hillside: the track leads up to the bench', () => {
  const m = map('hillside'), d = drive(m.build(), m.start, [[14, 54], [12, 42], [24, 33], [42, 29]]);
  assert.ok(Math.abs(d.trackHeight() - 7.4) < 0.3, `at ${d.trackHeight()}`);
});
test('map ravine: the ford can be crossed both ways', () => {
  const m = map('ravine'); drive(m.build(), m.start, [[17, 44], [29, 44], [42, 44], [29, 44], [17, 44]]);
});
test('maps: rock on the surface is bare', () => {
  for (const m of SCENARIOS) { const s = m.build(); for (let k = 0; k < N * N; k++) if (s.packed[k] + s.loose[k] < 1e-9) assert.strictEqual(s.turf[k], 0, m.id); }
});

test('springs: run dry at their limit, and undo restores them', () => {
  const s = map('ravine').build(); s.water.springs[0].left = 1; const w = s.water.volume();
  const saved = s.save(); run(s, null, 3); const first = s.save();
  s.load(saved); run(s, null, 3); assert.deepStrictEqual(s.save(), first);
  run(s, null, 20); assert.ok(Math.abs(s.water.volume() - w - 1) < 0.02, `added ${s.water.volume() - w}`);
  assert.strictEqual(s.water.springs[0].left, 0);
});

test('maps: every tick fits the frame budget', () => {
  for (const m of SCENARIOS) {
    const s = m.build(), d = new Dozer(s, m.start); run(s, d, 1.6, { blade: -1 }); run(s, d, 0.5, { drive: 1 });
    const t = performance.now(); run(s, d, 1.5, { drive: 1 }); const ms = (performance.now() - t) / 90;
    console.log('  ms per tick', m.id, ms.toFixed(2)); assert.ok(ms < 8, m.id);
  }
});

test('map sandbox: level sand that stays below the timber and above the lawn, deep enough to dig in', () => {
  const map = SCENARIOS.find(m => m.id === 'sandbox'), s = map.build(), { lawn, top } = map.box;
  assert.equal(SCENARIOS[0], map, 'the first map anyone sees');
  for (let i = 0; i < N; i++) for (const k of [i, (N - 1) * N + i, i * N, i * N + N - 1]) {
    assert.ok(s.ground[k] < top - 1.5 && s.ground[k] > lawn + 1, `edge at ${s.ground[k]}`);
  }
  for (let k = 0; k < N * N; k++) assert.ok(s.packed[k] > 2 && !s.water.depth[k]);
});
