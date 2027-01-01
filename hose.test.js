import test from 'node:test';
import assert from 'node:assert';
import { hosePath, hoseStart, HOSE } from './hose.js';
import { SCENARIOS } from './scenarios.js';
import { N, C } from './sim.js';

const W = (N - 1) * C;
const lies = (s, path, why) => { for (const p of path) { const up = p.y - s.surfaceAt(p.x, p.z); assert.ok(up >= HOSE * 0.5 && up < 1.5, `${why}: ${up.toFixed(2)} m above the ground at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); } };

test('hose: on every map with a spring it comes in from the edge, lies on the ground and points at the spring', () => {
  let springs = 0;
  for (const m of SCENARIOS) {
    const s = m.build();
    for (const spring of s.water.springs) {
      springs++; const path = hosePath(s, spring), a = path[0], b = path[path.length - 1], c = path[path.length - 2];
      assert.ok(Math.min(a.x, a.z, W - a.x, W - a.z) < 0.01, `${m.id} starts inside the map`);
      for (const p of path) assert.ok(p.x >= 0 && p.z >= 0 && p.x <= W && p.z <= W, 'leaves the map');
      lies(s, path, m.id);
      const off = Math.hypot(spring.x - b.x, spring.z - b.z); assert.ok(off > 0.5 && off < 4, `${m.id} ends ${off} m away`);
      assert.ok((b.x - c.x) * (spring.x - b.x) + (b.z - c.z) * (spring.z - b.z) > 0, 'points the wrong way');
      assert.deepStrictEqual(path, hosePath(s, spring), 'the same every time');
    }
  }
  assert.ok(springs >= 2);
});
test('hose: it settles into a hole dug under it', () => {
  const s = SCENARIOS.find(m => m.id === 'ravine').build(), [spring] = s.water.springs, mid = hosePath(s, spring)[20];
  for (let i = 0; i < 20; i++) s.dig(mid.x, mid.z, 3, 0.05);
  const now = hosePath(s, spring); assert.ok(now[20].y < mid.y - 0.3, `${mid.y} to ${now[20].y}`); lies(s, now, 'dug');
});
test('hose: dragged across the map it stays plugged in where it was, and never leaves the map', () => {
  const s = SCENARIOS[0].build(), [spring] = s.water.springs, start = hoseStart(spring);
  for (let x = 48; x > 2; x -= 1.25) {
    s.water.move(spring, x, 26 + x % 7); const path = hosePath(s, spring), a = path[0], b = path[path.length - 1];
    assert.ok(Math.hypot(a.x - start.x, a.z - start.z) < 0.01, `jumped at x ${x}`); lies(s, path, 'dragged'); assert.ok(Math.hypot(b.x - spring.x, b.z - spring.z) < 4);
  }
  s.water.move(spring, start.x - 1, start.z); for (const p of hosePath(s, spring)) assert.ok(Number.isFinite(p.x + p.y + p.z) && p.x >= 0 && p.x <= W);
});
