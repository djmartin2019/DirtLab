import test from 'node:test';
import assert from 'node:assert';
import { flat, C } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { loadPhysics } from './tracked.js';
import { Dozer } from './dozer.js';

await loadPhysics();
const works = SCENARIOS.find(m => m.id === 'works'), none = { drive: 0, turn: 0, blade: 0 };
const tick = (s, d, keys = {}) => { d.step({ ...none, ...keys }); s.step(); assert.ok(Math.abs(s.soilDrift()) < 1e-6, `drift ${s.soilDrift()}`); };
const run = (s, d, seconds, keys) => { for (let i = 0; i < Math.round(seconds * 60); i++) tick(s, d, keys); };
const put = (x, z, heading, y) => { const s = works.build(), d = new Dozer(s, { x, z, heading, y }); run(s, d, 1); return [s, d]; };
// Steer through points as a player would. Returns the track height at each one.
const go = (s, d, points) => points.map(([x, z]) => {
  for (let n = 0; Math.hypot(x - d.pose().x, z - d.pose().z) > 1; n++) {
    const p = d.pose(), e = Math.atan2(z - p.z, x - p.x) - p.heading, off = Math.atan2(Math.sin(e), Math.cos(e));
    tick(s, d, { drive: Math.abs(off) < 0.4 ? 1 : 0, turn: Math.max(-1, Math.min(1, -off * 3)) });
    assert.ok(n < 40 * 60, `stuck at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, height ${d.trackHeight().toFixed(1)}, on the way to ${x}, ${z}`);
    assert.ok(d.up().y > 0.8, `tipping at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
  }
  return d.trackHeight();
});
const near = (a, b, slack, what) => assert.ok(Math.abs(a - b) < slack, `${what}: ${a}, expected ${b}`);
const BACK = -Math.PI / 2;

test('works: up the ramp, over the bridge, round by the terrace and under the bridge again', () => {
  const [s, d] = put(46, 60, BACK);
  const [ramp, over, terrace, , road, , , under] = go(s, d, [[46, 48], [46, 32.5], [46, 12], [8, 10], [12, 32.5], [22, 26.5], [38, 26.5], [46, 32.5]]); // past the gap
  near(ramp, 5.8, 0.4, 'half way up the ramp'); near(over, 7.6, 0.1, 'on the bridge'); near(terrace, 7.6, 0.3, 'terrace');
  near(road, 4, 0.2, 'road'); near(under, 4, 0.1, 'under the bridge');
  go(s, d, [[58, 32.5]]);
});

test('works: parked on the ramp or the bridge, it stays put', () => {
  for (const [z, y] of [[48, 7], [33, 9]]) {
    const [s, d] = put(46, z, BACK, y), a = d.pose(); run(s, d, 3); const b = d.pose();
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.05 && d.trackHeight() > 5, `z ${z}: moved, now at ${d.trackHeight()}`);
  }
});

test('works: soil falls through the grating to the ground, and the blade stays above the deck', () => {
  const [s, d] = put(46, 62, BACK);
  for (let i = 0; i < 80; i++) tick(s, d, { blade: -1 });
  run(s, d, 1.2, { drive: 1 }); s.dig(20, 8, 3, 0.3); s.blade.load += s.bucket; s.bucket = 0; // top the blade up from elsewhere
  assert.ok(s.blade.load > 0.5); go(s, d, [[46, 36]]); run(s, d, 1);
  assert.ok(s.blade.load < 0.05, `${s.blade.load} still on the blade`);
  assert.ok(s.blade.edge > 7.55, `edge at ${s.blade.edge}`);
});

test('works: ramp sides and posts are solid', () => {
  const [s, d] = put(38, 46, 0); run(s, d, 6, { drive: 1 });
  assert.ok(d.pose().x < 42.8 && d.pose().x > 41, `went to ${d.pose().x}`);
  const post = s.structures.find(p => p.kind === 'post' && p.z < 30), [s2, d2] = put(post.x - 6, post.z, 0); run(s2, d2, 5, { drive: 1 });
  assert.ok(d2.pose().x < post.x - 1, `drove through a post to ${d2.pose().x}`);
});

test('works: driving off the edge lands on the ground below', () => {
  const [s, d] = put(46, 33, 0, 9); run(s, d, 5, { drive: 1 });
  assert.ok(Number.isFinite(d.pose().y) && d.pose().y < 6.5 && d.pose().y > 4, `y ${d.pose().y}`);
});

test('works: flip and undo keep you on the bridge', () => {
  const [s, d] = put(46, 33, BACK, 9); d.flip(); run(s, d, 1); near(d.trackHeight(), 7.6, 0.1, 'after a flip');
  const saved = [s.save(), d.save()], play = () => { run(s, d, 2, { drive: 1 }); return [s.save(), d.pose()]; };
  const first = play(); s.load(saved[0]); d.load(saved[1]); assert.deepStrictEqual(play(), first);
});

test('works: changing map takes the structures away, and undo brings them back', () => {
  const [s, d] = put(38, 46, 0), saved = [s.save(), d.save()];
  s.load(flat().save()); d.place({ x: 38, z: 46, heading: 0 }); run(s, d, 5, { drive: 1 });
  assert.ok(d.pose().x > 47, `blocked by nothing at ${d.pose().x}`);
  s.load(saved[0]); d.load(saved[1]); run(s, d, 6, { drive: 1 }); assert.ok(d.pose().x < 42.8, 'should be solid again');
});
