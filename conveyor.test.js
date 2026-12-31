import test from 'node:test';
import assert from 'node:assert';
import { N, C, AREA } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { loadPhysics, Dozer } from './vehicle.js';

await loadPhysics();
const map = SCENARIOS.find(m => m.id === 'works');
const check = s => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `drift ${s.soilDrift()}`);
const run = (s, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { s.step(); check(s); } };
const belt = s => s.structures.find(p => p.kind === 'belt');
const end = s => belt(s).path.at(-1);
// Soil standing within r metres of a point.
const near = (s, x, z, r) => { let v = 0; for (let k = 0; k < N * N; k++) if (Math.hypot(k % N * C - x, Math.floor(k / N) * C - z) < r) v += (s.packed[k] + s.loose[k]) * AREA; return v; };
// Move soil from a far corner straight to a point.
const bring = (s, x, z, volume) => { while (s.bucket < volume) s.dig(56, 8, 4, 0.2); s.bucket -= volume; for (let n = 0; n < 9; n++) s.place(x + (n % 3 - 1) * 0.6, z + (Math.floor(n / 3) - 1) * 0.6, volume / 9); check(s); };

test('conveyor: a load driven onto the grate ends up on the terrace', () => {
  const s = map.build(), d = new Dozer(s, map.start), [x, , z] = end(s), before = near(s, x, z, 5);
  const tick = keys => { d.step({ drive: 0, turn: 0, blade: 0, ...keys }); s.step(); check(s); };
  for (let i = 0; i < 60; i++) tick();
  for (let i = 0; i < 90; i++) tick({ blade: -1 });
  let most = 0;
  for (let i = 0; i < 60 * 14 && d.pose().x > belt(s).grate.x; i++) { tick({ drive: 1 }); most = Math.max(most, s.soil().machines); }
  assert.ok(d.pose().x <= belt(s).grate.x + 0.1, `stopped at ${d.pose().x}`); assert.ok(d.up().y > 0.97);
  assert.ok(most > 1, `only ${most} m3 went in`);
  run(s, 45);
  assert.ok(s.soil().machines < 0.01, `${s.soil().machines} left inside`);
  assert.ok(near(s, x, z, 5) - before > 1, `terrace gained ${near(s, x, z, 5) - before}`);
});

test('conveyor: with nothing on the grate, nothing comes out', () => {
  const s = map.build(); run(s, 30);
  assert.strictEqual(s.soil().machines, 0); assert.strictEqual(s.parcels.length, 0);
});

test('conveyor: a pile up to the belt end stops it, soil backs up onto the grate, and clearing it restarts', () => {
  const s = map.build(), [x, y, z] = end(s), g = belt(s).grate;
  bring(s, g.x, g.z, 3); run(s, 5);
  const k = Math.round(z / C) * N + Math.round(x / C), saved = s.save();
  // Hold the pile at the end up by hand: it would slump away.
  const block = y - s.ground[k]; s.rock[k] += block; s.refresh();
  run(s, 3); const inside = s.soil().machines; run(s, 3);
  assert.strictEqual(s.soil().machines, inside); assert.ok(s.machines[0].stuck);
  bring(s, g.x, g.z, 9); run(s, 3);
  assert.ok(near(s, g.x, g.z, 4) - near(map.build(), g.x, g.z, 4) > 2, 'the rest should lie on the grate');
  s.rock[k] -= block; s.refresh(); run(s, 2);
  assert.ok(!s.machines[0].stuck && s.soil().machines > 0); assert.ok(saved);
});

test('conveyor: undo brings back what was inside, and replays the same', () => {
  const s = map.build(), g = belt(s).grate; bring(s, g.x, g.z, 4); run(s, 6);
  const c = s.save(), inside = s.soil().machines; assert.ok(inside > 1);
  run(s, 20); const a = s.save();
  s.load(c); assert.strictEqual(s.soil().machines, inside); run(s, 20); assert.deepStrictEqual(s.save(), a);
});

test('conveyor: other maps have no machines', () => { for (const m of SCENARIOS) if (m.id !== 'works') assert.strictEqual(m.build().soil().machines, 0, m.id); });
