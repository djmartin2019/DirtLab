// The lie of the lawn around a dirt lot: it meets the land at the edge of the map, and levels out further off. Only drawn. No DOM.
import { N, C } from './sim.js';

const W = (N - 1) * C, SIDE = N - 1, ROUND = SIDE * 4; // columns round the edge
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const clamp = v => Math.min(W, Math.max(0, v));

// sim: the map as it was built, before anybody dug it. level: height of the lawn.
// Returns { level, height(x, z), worn(x, z) }, both for places outside the map. worn: 0 for grass, up to 1 for bare earth.
export function layLawn(sim, level) {
  const column = i => { const s = Math.floor(i / SIDE), t = i % SIDE; return [t, t * N + SIDE, SIDE * N + SIDE - t, (SIDE - t) * N][s]; };
  const rim = new Float64Array(ROUND), bare = new Float64Array(ROUND);
  for (let i = 0; i < ROUND; i++) {
    const k = column(i), h = sim.ground[k], drop = level - h, wet = sim.water.depth[k];
    rim[i] = drop > 0 ? h + drop * ease((drop - 0.6) / 1) : h;        // follow small dips. Deeper ones end in a cut bank
    if (wet > 0.01) rim[i] = Math.max(rim[i], h + wet + 1.4);         // room for the water to rise
    bare[i] = sim.turf[k] || wet > 0.01 || drop > 1 ? 0 : 1;
  }
  // Running totals, so that the average of any stretch of the edge is quick.
  const totals = list => { const t = new Float64Array(ROUND * 3 + 1); for (let i = 0; i < ROUND * 3; i++) t[i + 1] = t[i] + list[i % ROUND]; return t; };
  const rims = totals(rim), bares = totals(bare);
  const upTo = (t, at) => { const i = Math.floor(at), f = at - i; return t[i] + (t[i + 1] - t[i]) * f; };
  const around = (list, t, at, half) => { // further out, more of the edge is averaged, which rounds cliffs off
    if (half < 1e-6) { const i = Math.floor(at), f = at - i; return list[i % ROUND] * (1 - f) + list[(i + 1) % ROUND] * f; }
    return (upTo(t, at + ROUND + 0.5 + half) - upTo(t, at + ROUND + 0.5 - half)) / (2 * half);
  };
  function nearest(x, z) { // how far off the edge is, and where along it
    const a = clamp(x), b = clamp(z), d = Math.hypot(x - a, z - b);
    const gaps = [b, W - a, W - b, a], s = gaps.indexOf(Math.min(...gaps));
    return { d, at: (s * SIDE + [a, b, W - a, W - b][s] / C) % ROUND };
  }
  function height(x, z) {
    const { d, at } = nearest(x, z);
    if (d > 34) return level;
    const own = around(rim, rims, at, d * 1.3 / C), off = own - level, wide = Math.min(30, Math.max(5, Math.abs(off) * 2.5));
    return level + off * (1 - ease(d / wide));
  }
  function worn(x, z) { const { d, at } = nearest(x, z); return d > 18 ? 0 : around(bare, bares, at, d * 0.5 / C) * (1 - ease(d / 18)); }
  return { level, height, worn };
}
// The level lawn around the Sandbox, whose boards hide where it meets the sand.
export const levelLawn = level => ({ level, height: () => level, worn: () => 0 });
