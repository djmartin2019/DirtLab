import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C, AREA } from './sim.js';
import { FEEL } from './feel.js';
import { SCENARIOS } from './scenarios.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';
import { clearPitch, abovePitch } from './camera.js';

await loadPhysics();
const none = { drive: 0, turn: 0, blade: 0 };
const map = SCENARIOS.find(m => m.id === 'bigdig');
const cell = (x, z) => Math.round(z / C) * N + Math.round(x / C);
const books = (s, i) => {
  assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: soil drift ${s.soilDrift()}`);
  assert.ok(Math.abs(s.waterDrift()) < 1e-6, `tick ${i}: water drift ${s.waterDrift()}`);
};
// Take everything down to `depth` metres below x, z out of a square, straight down, into the bucket.
const shaft = (s, x, z, half, to = 0) => {
  for (let k = 0; k < N * N; k++) if (Math.abs(k % N * C - x) <= half && Math.abs(Math.floor(k / N) * C - z) <= half) {
    const want = Math.max(0, s.ground[k] - to), l = Math.min(want, s.loose[k]), p = Math.min(want - l, s.packed[k]);
    s.loose[k] -= l; s.packed[k] -= p; s.clay[k] = Math.min(s.clay[k], s.packed[k]); s.bucket += (l + p) * AREA; s.bare(k);
  }
  s.refresh(); s.awake = true;
};

test('clay: digs slower than dirt, and the books balance', () => {
  const dug = clay => { const s = flat(10); if (clay) s.clay.set(s.packed); for (let i = 0; i < 20; i++) { s.dig(32, 32, 2, 0.05); s.step(); books(s, i); } return s.bucket; };
  assert.ok(Math.abs(dug(true) / dug(false) - FEEL.clay.dig) < 0.02, `${dug(true)} against ${dug(false)}`);
});

test('clay: is never more than the firm soil it is part of, whatever takes that soil', () => {
  const s = flat(6), whole = () => s.clay.every((c, k) => c >= 0 && c <= s.packed[k]);
  s.clay.fill(4); // under 1 m of dirt
  s.dig(20, 20, 3, 2); assert.ok(whole(), 'dig');
  s.blade.lower(35, 40, 0, 4.2); for (let i = 1; i < 60; i++) { s.blade.moveTo(35 + i * 0.05, 40, 0, 4.2); s.step(); books(s, i); }
  assert.ok(whole(), 'blade');
  for (let i = 0; i < 300; i++) s.step(); // the steep bank crumbles
  assert.ok(whole(), 'crumbling'); books(s, 'end');
});

test('standing ground: a cut wall stays up, and loose soil on its rim still falls in', () => {
  const s = flat(20); s.standing = true; shaft(s, 32, 32, 4, 2);
  const wall = cell(37, 32), before = s.ground.slice();
  for (let i = 0; i < 300; i++) s.step();
  assert.deepStrictEqual(s.ground, before);
  assert.strictEqual(s.awake, false, 'and nothing keeps the soil pass running');
  s.dump(36.5, 32, 1, 8); for (let i = 0; i < 300; i++) { s.step(); books(s, i); }
  assert.strictEqual(s.packed[wall], before[wall] - s.rock[wall]);
  assert.ok(s.loose[cell(35, 32)] > 0.1, 'nothing fell in');
});

test('big dig: about 20 m of dirt over clay in the middle, over a bowl of rock', () => {
  const s = map.build(), k = cell(32, 30), far = cell(4, 30);
  assert.ok(s.ground[cell(12, 30)] - s.rock[k] > 19, 'not deep enough');
  assert.ok(s.rock[far] > s.rock[k] + 4, 'the rock should lead down to the middle');
  for (const c of [k, far]) assert.ok(s.clay[c] > 4 && s.packed[c] - s.clay[c] > 1, `dirt ${s.packed[c] - s.clay[c]} over clay ${s.clay[c]}`);
});

test('big dig: the diamonds are buried, sit on rock, and digging down uncovers them', () => {
  const s = map.build();
  assert.ok(s.gems.length >= 10); assert.strictEqual(s.uncovered(), 0);
  for (const g of s.gems) assert.ok(Math.abs(g.y - s.rock[cell(g.x, g.z)]) < 0.05 && s.heightAt(g.x, g.z) > g.y + 12, JSON.stringify(g));
  // with the page's own dig tool, held in one place
  const g = s.gems[0]; let ticks = 0;
  while (!s.uncovered()) { s.dig(g.x, g.z, 1.8, FEEL.brush.dig); s.step(); books(s, ticks); assert.ok(++ticks < 60 * 60, 'took over a minute'); }
  console.log('  seconds of digging to the first diamond', (ticks / 60).toFixed(0));
});

test('big dig: undo brings back the layers and diamonds, and leaving the map leaves them behind', () => {
  const s = map.build(), saved = s.save();
  const go = () => { for (let i = 0; i < 60; i++) { s.dig(32, 30, 2, 0.2); s.step(); } return s.save(); };
  const first = go(); s.load(saved); assert.deepStrictEqual(go(), first);
  s.load(SCENARIOS.find(m => m.id === 'yard').build().save());
  assert.ok(!s.standing && !s.gems.length && !s.seam && s.clay.every(c => c === 0));
});

test('big dig: the ramp leads down into the starter pit and back out', () => {
  const s = map.build(), d = new Dozer(s, map.start), top = d.trackHeight();
  const go = (drive, until) => { for (let i = 0; !until(); i++) { d.step({ ...none, drive }); s.step(); assert.ok(i < 1500, 'stuck'); assert.ok(d.up().y > 0.85, 'tipping'); } };
  go(1, () => d.pose().z < 32); assert.ok(d.trackHeight() < top - 2.5, `only ${top - d.trackHeight()} m down`);
  go(-1, () => d.pose().z > map.start.z - 1); assert.ok(d.trackHeight() > top - 0.3);
});

test('dozer: survives driving off a 20 m wall, and cannot climb one', () => {
  const s = map.build(); shaft(s, 32, 30, 9);
  const d = new Dozer(s, { x: 14, z: 30, heading: 0 }), rim = d.trackHeight();
  const go = (seconds, drive) => { for (let i = 0; i < seconds * 60; i++) { d.step({ ...none, drive }); s.step(); const p = d.pose(); assert.ok(p.x > 0 && p.x < 64 && p.z > 0 && p.z < 64 && p.y > 3 && p.y < rim + 3, `at ${p.x}, ${p.y}, ${p.z}`); } books(s, 'end'); };
  go(8, 1); assert.ok(d.trackHeight() < rim - 15, `still at ${d.trackHeight()}`);
  go(4, 0); d.flip(); go(1, 0); assert.ok(d.up().y > 0.8, 'flip did not right it');
  go(12, 1); assert.ok(d.trackHeight() < rim - 10, `climbed to ${d.trackHeight()}`);
});

test('dozer: a lowered blade stops at a tall wall instead of taking a slice off it', () => {
  const s = map.build(); shaft(s, 32, 30, 9, 8); const before = s.packed[cell(42, 30)];
  const d = new Dozer(s, { x: 30, z: 30, heading: 0 });
  for (let i = 0; i < 60 * 10; i++) { d.step({ ...none, blade: i < 100 ? -1 : 0, drive: i < 100 ? 0 : 1 }); s.step(); books(s, i); }
  assert.strictEqual(s.packed[cell(42, 30)], before);
  assert.ok(d.pose().x > 36 && s.blade.x < 41.8, `dozer at ${d.pose().x}, blade at ${s.blade.x}`);
});

test('camera: looks over the wall when a pit hides the dozer, and is left alone on open ground', () => {
  const s = flat(20); s.standing = true;
  assert.strictEqual(clearPitch(s, { x: 32, y: 21, z: 32, yaw: 0, pitch: 0.5, dist: 24 }), 0.5);
  shaft(s, 32, 32, 6, 2);
  const cam = { x: 32, y: 3, z: 32, yaw: 0, pitch: 0.5, dist: 24 }, pitch = clearPitch(s, cam);
  assert.ok(pitch > 0.9 && pitch <= FEEL.camera.pitch[1], `pitch ${pitch}`);
  for (let t = 1; t < cam.dist; t += 0.25) {
    const x = cam.x + Math.sin(cam.yaw) * Math.cos(pitch) * t, z = cam.z + Math.cos(cam.yaw) * Math.cos(pitch) * t;
    assert.ok(cam.y + Math.sin(pitch) * t > s.heightAt(x, z), `blocked ${t} m from the dozer`);
  }
});

test('camera: zoomed in low by hand, it stays above ground', () => {
  const s = map.build(), cam = { x: 32, y: 21, z: 34, yaw: 1.5, pitch: 0.2, dist: 14 }, p = abovePitch(s, cam);
  assert.ok(cam.y + Math.sin(p) * cam.dist > s.surfaceAt(cam.x + Math.sin(cam.yaw) * Math.cos(p) * cam.dist, cam.z + Math.cos(cam.yaw) * Math.cos(p) * cam.dist) + 1, `pitch ${p}`);
  assert.strictEqual(abovePitch(s, { ...cam, ...FEEL.camera.start, y: 21 }), FEEL.camera.start.pitch);
});

test('big dig: a tick fits the frame budget in a deep, wet, busy pit', () => {
  const s = map.build(); shaft(s, 32, 28, 12); s.water.pour(32, 28, 9, 2);
  for (let k = 0; k < 40; k++) s.dump(12 + k * 0.2, 20, 2, 10);
  const d = new Dozer(s, map.start), times = [];
  for (let i = 0; i < 240; i++) {
    s.dig(45, 45, 2, 0.05); s.dump(21, 28, 2, 0.3); s.awake = true; // loose soil pouring over the rim
    const t = performance.now(); d.step({ ...none, drive: 1, blade: -1 }); s.step(); times.push(performance.now() - t);
  }
  books(s, 'end'); const ms = times.reduce((a, b) => a + b) / times.length, slow = times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)];
  console.log('  ms per tick', ms.toFixed(2), '95th percentile', slow.toFixed(2)); assert.ok(ms < 8);
});
