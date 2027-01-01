// The camera's lens: how a longer one changes distance and size, and what it leaves out of focus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEEL, RANGES } from './feel.js';
import { standBack, depthOf, blurAt } from './lens.js';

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
