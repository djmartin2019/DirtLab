import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C, AREA } from './sim.js';
import { FEEL } from './feel.js';
import { SCENARIOS } from './scenarios.js';
import { belt as conveyor, onGrate } from './structures.js';
import { loadPhysics } from './tracked.js';
import { Dozer } from './dozer.js';

await loadPhysics();
const map = SCENARIOS.find(m => m.id === 'works');
// Flat ground with one belt that drops its soil in the open.
const plain = () => {
  const s = flat(), g = { x: 30, z: 50, y: 4, l: 3, w: 4 };
  for (let k = 0; k < N * N; k++) if (onGrate(g, k % N * C, Math.floor(k / N) * C)) { s.rock[k] = 4; s.packed[k] = 0; }
  s.open(); s.install([conveyor(g, [[30, 4.1, 48.2], [30, 8, 34]])]); return s;
};
const check = s => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `drift ${s.soilDrift()}`);
const run = (s, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { s.step(); check(s); } };
const belt = s => s.structures.find(p => p.kind === 'belt');
const end = s => belt(s).path.at(-1);
// Soil standing within r metres of a point.
const near = (s, x, z, r) => { let v = 0; for (let k = 0; k < N * N; k++) if (Math.hypot(k % N * C - x, Math.floor(k / N) * C - z) < r) v += (s.packed[k] + s.loose[k]) * AREA; return v; };
// Move soil from a far corner straight to a point.
const bring = (s, x, z, volume) => { while (s.bucket < volume) s.dig(56, 8, 4, 0.2); s.bucket -= volume; for (let n = 0; n < 9; n++) s.place(x + (n % 3 - 1) * 0.6, z + (Math.floor(n / 3) - 1) * 0.6, volume / 9); check(s); };

test('conveyor: soil on the grate comes out of the far end', () => {
  const s = plain(), [x, , z] = end(s), before = near(s, x, z, 5); bring(s, 30, 50, 3); run(s, 25);
  assert.strictEqual(s.soil().machines, 0); assert.ok(Math.abs(near(s, x, z, 5) - before - 3) < 0.01, `gained ${near(s, x, z, 5) - before}`);
});

test('conveyor: with nothing on the grate, nothing comes out', () => {
  const s = map.build(); run(s, 30);
  assert.strictEqual(s.soil().machines, 0); assert.strictEqual(s.parcels.length, 0);
});

test('conveyor: a pile up to the belt end stops it, soil backs up onto the grate, and clearing it restarts', () => {
  const s = plain(), [x, y, z] = end(s), g = belt(s).grate;
  bring(s, g.x, g.z, 3); run(s, 5);
  const k = Math.round(z / C) * N + Math.round(x / C), saved = s.save();
  // Hold the pile at the end up by hand: it would slump away.
  const block = y - s.ground[k]; s.rock[k] += block; s.refresh();
  run(s, 3); const inside = s.soil().machines; run(s, 3);
  assert.strictEqual(s.soil().machines, inside); assert.ok(s.machines[0].stuck);
  bring(s, g.x, g.z, 9); run(s, 3);
  assert.ok(near(s, g.x, g.z, 4) - near(plain(), g.x, g.z, 4) > 2, 'the rest should lie on the grate');
  s.rock[k] -= block; s.refresh(); run(s, 2);
  assert.ok(!s.machines[0].stuck && s.soil().machines > 0); assert.ok(saved);
});

test('conveyor: undo brings back what was inside, and replays the same', () => {
  const s = plain(), g = belt(s).grate; bring(s, g.x, g.z, 4); run(s, 6);
  const c = s.save(), inside = s.soil().machines; assert.ok(inside > 1);
  run(s, 20); const a = s.save();
  s.load(c); assert.strictEqual(s.soil().machines, inside); run(s, 20); assert.deepStrictEqual(s.save(), a);
});

test('conveyor: other maps have no machines', () => { for (const m of SCENARIOS) if (m.id !== 'works') assert.strictEqual(m.build().soil().machines, 0, m.id); });

// ---------- silo, on the works map
const silo = s => s.silos[0];
const fill = s => { const g = belt(s).grate; while (silo(s).held < silo(s).silo.capacity - 0.2) { if (s.soil().machines < silo(s).silo.capacity) bring(s, g.x, g.z, 3); run(s, 4); } };
const drive = (s, d, seconds, keys = {}) => { for (let i = 0; i < seconds * 60; i++) { d.step({ drive: 0, turn: 0, blade: 0, ...keys }); s.step(); check(s); assert.ok(Number.isFinite(d.pose().y)); } };

test('silo: a load driven onto the grate from the start ends up in the silo', () => {
  const s = map.build(), d = new Dozer(s, map.start); drive(s, d, 1); drive(s, d, 1.5, { blade: -1 });
  for (let i = 0; i < 60 * 14 && d.pose().x > belt(s).grate.x; i++) drive(s, d, 1 / 60, { drive: 1 });
  assert.ok(d.pose().x <= belt(s).grate.x + 0.1 && d.up().y > 0.97, `stopped at ${d.pose().x}`);
  run(s, 30); assert.ok(silo(s).held > 1.5, `${silo(s).held} in the silo`); near0(s.soil().machines - silo(s).held);
});
const near0 = v => assert.ok(Math.abs(v) < 0.05, `${v} left on the way`);

test('silo: when full it stops the belt, and overfills never', () => {
  const s = map.build(); fill(s); const g = belt(s).grate; bring(s, g.x, g.z, 4); run(s, 15);
  assert.ok(silo(s).held <= silo(s).silo.capacity + 1e-9); assert.ok(s.machines[0].stuck); assert.strictEqual(s.parcels.length, 0);
});

test('silo: the gap stops the dozer, and one silo of soil, levelled, carries it across', () => {
  const cross = (s, blade) => {
    const d = new Dozer(s, { x: 38, z: 32.5, heading: Math.PI }); drive(s, d, 1);
    if (blade) for (let i = 0; i < 200 && !(s.blade.down && s.blade.edge < 4.12); i++) drive(s, d, 1 / 60, { blade: -1 });
    drive(s, d, 16, { drive: 1 }); return d;
  };
  for (const [x, heading] of [[38, Math.PI], [22, 0]]) {
    const s = map.build(), d = new Dozer(s, { x, z: 32.5, heading }); drive(s, d, 14, { drive: 1 });
    assert.ok(Math.abs(d.pose().x - 30) < 3, `the gap should stop it, but it got from ${x} to ${d.pose().x}`);
  }
  const s = map.build(); fill(s); const held = silo(s).held; s.gate(s.silos[0]);
  let ticks = 0; while (silo(s).open && ticks++ < 360) run(s, 1 / 60);
  assert.strictEqual(silo(s).held, 0, 'shuts itself once empty'); assert.ok(!silo(s).open); run(s, 3); // what was still on the belt starts the next load
  assert.ok(held > 10);
  const d = cross(s, true); assert.ok(d.pose().x < 24, `got to ${d.pose().x}`); assert.ok(d.up().y > 0.9);
});

test('silo: the gate can be shut half way, and undo replays the same', () => {
  const s = map.build(); fill(s); s.gate(s.silos[0]); run(s, 0.5); const c = s.save();
  run(s, 1); const a = s.save(); s.load(c); run(s, 1); assert.deepStrictEqual(s.save(), a);
  s.load(c); s.gate(s.silos[0]); const left = silo(s).held; run(s, 2); assert.ok(left > 1 && silo(s).held >= left);
});

test('silo: a dozer parked underneath is buried but not thrown', () => {
  const s = map.build(); fill(s); const d = new Dozer(s, { x: 34, z: 32.5, heading: Math.PI }); drive(s, d, 1); drive(s, d, 2, { drive: 1 });
  s.gate(s.silos[0]); let top = 0; for (let i = 0; i < 300; i++) { drive(s, d, 1 / 60); top = Math.max(top, d.pose().y); }
  assert.ok(top < 7.5, `rose to ${top}`); assert.ok(d.up().y > 0.5, `up ${d.up().y}`);
});
