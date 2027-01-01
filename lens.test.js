// The camera's lens: how a longer one changes distance and size, and what it leaves out of focus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEEL, RANGES } from './feel.js';
import { standBack, depthOf, blurAt, stance } from './lens.js';
import { clearPitch, between } from './camera.js';
import { silo } from './structures.js';
import { Sim } from './sim.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const { photo, camera, excavator } = FEEL, reach = excavator.boom + excavator.stick;

test('lens: the usual one stands where it always did', () => near(standBack(camera.halfFov * 2 * 180 / Math.PI), 1));

test('lens: a longer one stands farther back, and what it looks at stays the same size', () => {
  for (const degrees of [15, 22, 35]) {
    const k = standBack(degrees), size = (dist, half) => 1 / (dist * Math.tan(half));
    assert.ok(k > 1);
    near(size(k * 24, degrees * Math.PI / 360), size(24, camera.halfFov));
  }
});

test('lens: depth is measured along the view, not in a straight line', () => {
  const eye = { x: 0, y: 0, z: 0 }, ahead = { x: 0, y: 0, z: 1 };
  near(depthOf({ x: 5, y: -3, z: 12 }, eye, ahead), 12);
});

test('blur: everything the excavator can reach is sharp, near and far, at any zoom', () => {
  for (const dist of [camera.dist[0], camera.follow.dist, camera.start.dist, camera.dist[1]])
    for (let d = -reach; d <= reach; d += 0.5) assert.equal(blurAt(100 + d, 100, dist, RANGES.blur[1]), 0);
});

test('blur: grows away from the focus, and never past its limit', () => {
  let last = 0;
  for (let d = photo.sharp; d < 300; d += 1) { const b = blurAt(100 + d, 100, 62, 1); assert.ok(b >= last && b <= photo.most); last = b; }
  assert.ok(last > photo.most * 0.9);
  assert.ok(blurAt(70, 100, 62, 1) > 0, 'also in front');
});

test('blur: lighter at work than from the overview, and none when turned off', () => {
  const far = 100 + photo.sharp + 200;
  assert.ok(blurAt(far, 100, camera.follow.dist, 1) < blurAt(far, 100, camera.start.dist, 1));
  assert.equal(blurAt(far, 100, 62, 0), 0);
});

// ---------- the zoom, from one machine out to the bench
const zooms = Array.from({ length: 400 }, (_, i) => camera.dist[0] * (camera.bench.dist / camera.dist[0]) ** (i / 399));

test('zoom: one smooth move from the job to the bench, with no jumps', () => {
  let last = null;
  for (const dist of zooms) {
    const s = stance(dist, camera.start.pitch, photo.lens, true), high = Math.sin(s.pitch) * s.dist, size = 1 / (s.dist * Math.tan(s.lens * Math.PI / 360));
    if (last) {
      assert.ok(size < last.size, 'everything gets smaller all the way out');
      assert.ok(Math.abs(s.pitch - last.pitch) < 0.02 && Math.abs(s.lens - last.lens) < 1 && Math.abs(s.dist / last.dist - 1) < 0.03 && Math.abs(high / last.high - 1) < 0.05, `jump at ${dist}`);
    }
    last = { ...s, high, size };
  }
  assert.ok(Math.abs(last.pitch - camera.bench.pitch) < 1e-9 && Math.abs(last.lens - camera.bench.lens) < 1e-9);
});
test('zoom: at the bench the camera is as high as a person, and sees the horizon', () => {
  const s = stance(camera.bench.dist, camera.start.pitch, photo.lens, true), metres = Math.sin(s.pitch) * s.dist / 25;
  assert.ok(metres > 1 && metres < 2.2, `${metres} m`);
  assert.ok(s.pitch < s.lens * Math.PI / 360);
});
test('zoom: close in, and on maps with no park, nothing about the view changes', () => {
  for (const [dist, park] of [[24, true], [camera.dist[1], true], [camera.dist[1], false]]) {
    const s = stance(dist, 0.6, 22, park); near(s.pitch, 0.6); near(s.lens, 22); near(s.dist, dist * standBack(22)); assert.equal(s.out, 0);
  }
});
test('zoom: the whole sandbox stays sharp from the bench', () => assert.equal(blurAt(200 + 30, 200, camera.bench.dist, 1), 0));

test('glide: starts and ends exactly where it should, and turns the short way', () => {
  const a = { x: 0, y: 1, z: 2, yaw: 3, pitch: 0.2, dist: 200 }, b = { x: 9, y: 2, z: 4, yaw: -3, pitch: 0.8, dist: 50 };
  assert.deepEqual(between(a, b, 0), a);
  const end = between(a, b, 1); for (const k of ['x', 'y', 'z', 'pitch', 'dist']) near(end[k], b[k]); near(Math.cos(end.yaw - b.yaw), 1);
  assert.ok(Math.abs(between(a, b, 0.5).yaw - 3) < 0.3); near(between(a, b, 0.5).dist, 100);
});

test('camera: rises to see over a silo that hides the machine', () => {
  const s = new Sim(); s.install([silo(30, 40, 3, 6, 8, 9, 10.3, 16)]); s.open();
  const at = { x: 30, y: 1, z: 30, yaw: 0, pitch: 0.5, dist: 50 };
  const p = clearPitch(s, at);
  assert.ok(p > 0.5 && 1 + Math.tan(p) * 7 > 10.3, `pitch ${p}`);
  assert.equal(clearPitch(s, { ...at, yaw: Math.PI }), 0.5, 'not when looking from the other side');
});
