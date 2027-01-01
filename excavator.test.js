import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C, AREA } from './sim.js';
import { FEEL } from './feel.js';
import { SCENARIOS } from './scenarios.js';
import { loadPhysics } from './tracked.js';
import { Dozer } from './dozer.js';
import { Excavator, solveArm } from './excavator.js';

await loadPhysics();
const T = FEEL.excavator;
const books = (s, i = 'end') => {
  assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: soil drift ${s.soilDrift()}`);
  assert.ok(Math.abs(s.waterDrift()) < 1e-6, `tick ${i}: water drift ${s.waterDrift()}`);
};
const run = (s, e, seconds, input = {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) { e.step(input); s.step(); books(s, i); } };
const start = (s = flat(8), at = { x: 32, z: 32, heading: 0 }) => { const e = new Excavator(s, at); run(s, e, 0.5); return [s, e]; };
// Hold until the bucket is full. Returns how long it took.
const fill = (s, e, aim, most = 15) => { let i = 0; for (; s.scoop.load < T.capacity - 1e-3; i++) { assert.ok(i < most * 60, `only ${s.scoop.load} m3 after ${most} s`); e.step({ aim, dig: true }); s.step(); books(s, i); } return i / 60; };
const heap = (s, x, z, r, level = 8) => { let v = 0; for (let k = 0; k < N * N; k++) if (Math.hypot(k % N * C - x, Math.floor(k / N) * C - z) < r) v += Math.max(0, s.ground[k] - level) * AREA; return v; };

test('excavator: hold to dig, swing, and empty the bucket when told to', () => {
  const [s, e] = start(), from = { x: 38, z: 32 }, to = { x: 32, z: 38 };
  console.log('  seconds to fill', fill(s, e, from).toFixed(1));
  assert.ok(s.heightAt(38, 32) < 7.6, 'no hole');
  run(s, e, 3, { aim: to });
  const tip = e.tip(); assert.ok(Math.hypot(tip.x - to.x, tip.z - to.z) < 0.5 && tip.y > 8.5, `bucket at ${tip.x}, ${tip.y}, ${tip.z}`);
  e.empty(); run(s, e, 2, { aim: to }); assert.strictEqual(s.scoop.load, 0);
  assert.ok(heap(s, 32, 38, 4) > T.capacity * 0.95, `${heap(s, 32, 38, 4)} m3 in the heap`);
});

test('excavator: nothing but emptying it drops the load, however the pointer is swiped, held or let go', () => {
  const [s, e] = start(); fill(s, e, { x: 38, z: 32 }); const load = s.scoop.load;
  for (let i = 0; i < 1200; i++) { // presses of every length, all over the place, and a pointer that comes and goes
    const a = i / 25; e.step({ aim: i % 90 < 80 ? { x: 32 + Math.cos(a) * 12, z: 32 + Math.sin(a * 1.3) * 12 } : null, dig: i % 37 < 15 }); s.step(); books(s, i);
    assert.ok(s.scoop.load >= load, `tick ${i}: dropped ${load - s.scoop.load} m3`);
  }
});

test('excavator: emptied in mid swing, the load lands where the player pointed', () => {
  const [s, e] = start(), to = { x: 26, z: 32 }; fill(s, e, { x: 38, z: 32 });
  run(s, e, 0.1, { aim: to }); e.empty(); run(s, e, 5, { aim: { x: 32, z: 38 } }); // pointing on elsewhere does not move the heap
  assert.strictEqual(s.scoop.load, 0); assert.ok(heap(s, 26, 32, 4) > T.capacity * 0.95, `${heap(s, 26, 32, 4)} m3`);
});

test('excavator: emptied while still holding, it does not dig the heap straight back up', () => {
  const [s, e] = start(), to = { x: 32, z: 38 }; fill(s, e, { x: 38, z: 32 });
  run(s, e, 3, { aim: to, dig: true }); e.empty(); run(s, e, 3, { aim: to, dig: true }); assert.strictEqual(s.scoop.load, 0);
  run(s, e, 0.1, { aim: to }); run(s, e, 2, { aim: to, dig: true }); assert.ok(s.scoop.load > 1, 'a new press digs again');
});

test('excavator: emptying an empty bucket does nothing', () => {
  const [s, e] = start(), before = s.ground.slice(); assert.strictEqual(e.empty(), false); run(s, e, 1); assert.deepStrictEqual(s.ground, before);
});

test('excavator: pointing without holding moves the bucket and leaves the ground alone', () => {
  const [s, e] = start(), before = s.ground.slice();
  for (const aim of [{ x: 38, z: 32 }, { x: 32, z: 38 }, { x: 25, z: 32 }, { x: 60, z: 60 }, { x: 32, z: 32 }]) run(s, e, 3, { aim });
  assert.deepStrictEqual(s.ground, before);
});

test('excavator: reaches only as far as its arm, and digs at the nearest spot it can', () => {
  const [s, e] = start(), far = { x: 60, z: 32 }, spot = e.nearest(far);
  assert.ok(spot.x > 38 && spot.x < 42 && Math.abs(spot.z - 32) < 0.1, `${spot.x}, ${spot.z}`);
  fill(s, e, far); assert.ok(Math.hypot(e.tip().x - 32, e.tip().z - 32) < T.boom + T.stick + 1);
  assert.ok(e.nearest({ x: 32.1, z: 32 }).x > 34, 'never digs under its own tracks');
});

test('excavator: the arm joins up at every place the bucket can be', () => {
  for (let r = T.near; r < 9; r += 0.5) for (let y = -6; y < 5; y += 0.5) {
    const a = solveArm(r, y); if (!a) continue;
    const x = T.foot.x + Math.cos(a.boom) * T.boom + Math.cos(a.stick) * T.stick, h = T.foot.y + Math.sin(a.boom) * T.boom + Math.sin(a.stick) * T.stick;
    assert.ok(Math.hypot(x - r, h - (y + T.wrist)) < 1e-6, `r ${r}, y ${y}`);
    assert.ok(a.boom > a.stick, 'the elbow points up');
  }
  assert.ok(solveArm(6, -4), 'should reach well below its tracks');
});

test('excavator: digs a hole deeper than itself without moving, and clay takes longer', () => {
  const [s, e] = start(flat(12)), from = { x: 38, z: 32 }, to = { x: 28, z: 38 };
  for (let n = 0; n < 14; n++) { fill(s, e, from); run(s, e, 2.5, { aim: to }); e.empty(); run(s, e, 1, { aim: to }); }
  assert.ok(s.heightAt(38, 32) < 9, `only down to ${s.heightAt(38, 32)}`);
  const time = clay => { const s = flat(8); if (clay) s.clay.set(s.packed); const [, e] = start(s); return fill(s, e, { x: 38, z: 32 }, 30); };
  assert.ok(time(true) > time(false) * 1.2);
});

test('excavator: rock stops the bucket', () => {
  const s = flat(8); s.rock.fill(7.8); s.packed.fill(0.2); s.open(); const [, e] = start(s);
  run(s, e, 4, { aim: { x: 38, z: 32 }, dig: true });
  assert.ok(e.tip().y > 7.7, `bucket at ${e.tip().y}`); assert.ok(s.scoop.load > 0.2 && s.scoop.load < 1.2, `${s.scoop.load} m3`);
});

test('excavator: a tall wall is dug from the top, never through the middle', () => {
  const s = flat(12); s.standing = true; for (let k = 0; k < N * N; k++) if (k % N * C < 37) s.packed[k] -= 4; s.open();
  const [, e] = start(s); run(s, e, 6, { aim: { x: 39, z: 32 }, dig: true });
  assert.ok(s.scoop.load > 1); const tip = e.tip(); assert.ok(tip.y > s.heightAt(tip.x, tip.z) - 0.3, 'bucket inside the wall');
  const lost = 12 - Math.min(...Array.from({ length: 12 }, (_, i) => s.heightAt(38 + i * C, 32))); assert.ok(lost < 1.6, `took ${lost} m off the top at once`);
});

test('excavator: dumps into a conveyor hopper', () => {
  const m = SCENARIOS.find(o => o.id === 'works'), s = m.build(), e = new Excavator(s, { x: 35, z: 47, heading: Math.PI });
  run(s, e, 1); s.scoop.load = 2; s.soilStart += 2;
  run(s, e, 3, { aim: { x: 30, z: 50 } }); e.empty(); run(s, e, 4, { aim: { x: 30, z: 50 } });
  assert.ok(s.soil().machines > 1.5, `${s.soil().machines} m3 reached the hopper`);
});

test('excavator: undo in the middle of a dig replays exactly', () => {
  const [s, e] = start(); run(s, e, 1.5, { aim: { x: 38, z: 33 }, dig: true, drive: 0.3 });
  const saved = [s.save(), e.save()], go = () => { run(s, e, 1, { aim: { x: 37, z: 35 }, dig: true }); e.empty(); run(s, e, 2, { aim: { x: 30, z: 38 }, turn: 1 }); return [s.save(), e.save().arm, e.pose()]; };
  const first = go(); s.load(saved[0]); e.load(saved[1]); assert.deepStrictEqual(go(), first);
});

test('excavator: rough use stays upright, on the map and balanced, and flip keeps the books', () => {
  const s = SCENARIOS.find(m => m.id === 'yard').build(), e = new Excavator(s, { x: 38, z: 30, heading: 0 });
  for (let i = 0; i < 1800; i++) {
    const a = i / 40; e.step({ drive: Math.sign(Math.sin(i / 170)), turn: Math.sign(Math.sin(i / 90)), aim: { x: 32 + Math.cos(a) * 20, z: 32 + Math.sin(a * 0.7) * 20 }, dig: i % 200 < 130 });
    if (i % 200 === 190) e.empty();
    s.step(); books(s, i); const p = e.pose(), t = e.tip();
    assert.ok([p.x, p.y, p.z, t.x, t.y, t.z].every(Number.isFinite) && p.x > 0 && p.x < 64 && p.z > 0 && p.z < 64 && e.up().y > 0.5, `tick ${i}`);
  }
  fill(s, e, e.nearest({ x: e.pose().x + 6, z: e.pose().z }), 30); e.flip(); assert.strictEqual(s.scoop.load, 0); run(s, e, 2);
  for (const k of ['packed', 'loose', 'clay']) assert.ok(s[k].every(v => v >= 0), k);
});

test('excavator and dozer: bump into each other instead of driving through', () => {
  const s = flat(8), e = new Excavator(s, { x: 32, z: 32, heading: 0 }), d = new Dozer(s, { x: 22, z: 32.3, heading: 0 });
  e.others = [d]; d.others = [e]; let near = 99;
  for (let i = 0; i < 600; i++) { d.step({ drive: 1, turn: 0, blade: 0 }); e.step({}); s.step(); near = Math.min(near, Math.hypot(d.pose().x - e.pose().x, d.pose().z - e.pose().z)); }
  assert.ok(near > 2.5, `came within ${near} m`); books(s);
});

for (const m of SCENARIOS) test(`map ${m.id}: the excavator starts level, dry and clear of the dozer, and can dig`, () => {
  const s = m.build(), e = new Excavator(s, m.digger), p = m.digger;
  assert.ok(Math.hypot(p.x - m.start.x, p.z - m.start.z) > 5);
  run(s, e, 1); assert.ok(e.up().y > 0.97, `leaning: ${e.up().y}`); assert.ok(s.water.depth[Math.round(p.z / C) * N + Math.round(p.x / C)] < 0.01);
  fill(s, e, e.nearest({ x: p.x + Math.cos(p.heading) * 6, z: p.z + Math.sin(p.heading) * 6 }), 20);
});

test('excavator: a tick with both machines working fits the frame budget', () => {
  const m = SCENARIOS.find(o => o.id === 'bigdig'), s = m.build(), e = new Excavator(s, m.digger), d = new Dozer(s, m.start), times = [];
  e.others = [d]; d.others = [e];
  for (let i = 0; i < 300; i++) {
    const t = performance.now(); d.step({ drive: 1, turn: 0, blade: -1 }); e.step({ aim: e.nearest({ x: 32, z: 40 }), dig: i % 120 < 80 }); s.awake = true; s.step(); times.push(performance.now() - t);
  }
  const ms = times.reduce((a, b) => a + b) / times.length; console.log('  ms per tick', ms.toFixed(2)); assert.ok(ms < 8);
});
