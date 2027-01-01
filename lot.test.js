import test from 'node:test';
import assert from 'node:assert';
import { layLawn } from './lot.js';
import { SCENARIOS } from './scenarios.js';
import { N, C } from './sim.js';

const W = (N - 1) * C, lots = SCENARIOS.filter(m => m.lot);
const border = s => Array.from({ length: N }, (_, i) => [[i * C, 0, i], [i * C, W, (N - 1) * N + i], [0, i * C, i * N], [W, i * C, i * N + N - 1]]).flat().map(([x, z, k]) => ({ x, z, h: s.ground[k], wet: s.water.depth[k] > 0.01 ? s.ground[k] + s.water.depth[k] : null }));

test('park: every map is a sandbox or a dirt lot in it, and only one is the sandbox', () => {
  assert.strictEqual(SCENARIOS.filter(m => m.box).length, 1);
  for (const m of SCENARIOS) assert.ok(!!m.box !== !!m.lot, m.id);
});
for (const m of lots) test(`lot ${m.id}: the lawn meets the land, holds its water in, and is level further out`, () => {
  const s = m.build(), lawn = layLawn(s, m.lot.lawn), { height } = lawn; let level = 0;
  for (const p of border(s)) {
    const h = height(p.x, p.z);
    assert.ok(h > p.h - 1e-3, `lawn ${h} is under the land ${p.h} at ${p.x}, ${p.z}`);
    if (p.wet) assert.ok(h > p.wet + 1, 'water would stand above the lawn'); else if (p.h > m.lot.lawn - 0.5) { assert.ok(Math.abs(h - p.h) < 1e-3, `a step of ${h - p.h} at ${p.x}, ${p.z}`); level++; }
  }
  assert.ok(level > N * 2, 'most of it joins with no step');
  for (let a = 0; a < 200; a++) { // walk outward from all round
    const ux = Math.cos(a / 200 * Math.PI * 2), uz = Math.sin(a / 200 * Math.PI * 2); let last = null;
    for (let r = 32; r < 120; r += 0.5) {
      const x = W / 2 + ux * r, z = W / 2 + uz * r, d = Math.hypot(Math.max(0, -x, x - W), Math.max(0, -z, z - W)), h = height(x, z);
      if (d > 4 && last !== null) assert.ok(Math.abs(h - last) < 0.5, `${m.id} too steep ${d.toFixed(1)} m out: ${Math.abs(h - last) * 2}`);
      last = d > 4 ? h : null;
      if (d > 34) assert.strictEqual(h, m.lot.lawn);
    }
  }
});
