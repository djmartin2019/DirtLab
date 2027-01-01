// Where the garden hose lies that feeds a spring. Only drawn: the water itself comes from sim.water. No DOM.
import { N, C } from './ground.js';

export const HOSE = 0.26; // metres, half its thickness: a fat garden hose, at 1:25
const W = (N - 1) * C, POINTS = 48, SHORT = 2.2; // SHORT: how far before the spring it ends
const inside = v => Math.min(W, Math.max(0, v));

// Where the hose of a spring comes onto the map.
export function hoseStart({ x, z }) {
  const sides = [[x, 1, 0], [W - x, -1, 0], [z, 0, 1], [W - z, 0, -1]].sort((a, b) => a[0] - b[0]); // distance in from each edge, and the way in
  const [gap, ix, iz] = sides[0], along = Math.sign(W / 2 - (ix ? z : x)) || 1, run = 13;              // it comes in some way along the nearest edge
  return { x: inside(x - ix * gap + (iz ? along * run : 0)), z: inside(z - iz * gap + (ix ? along * run : 0)) };
}
// Points { x, y, z } along it, from the edge of the map to just short of the spring, resting on the ground as it is now.
// from: where it comes in, for one that has been moved. It is still plugged in at the same place, unless the spring is almost there.
export function hosePath(sim, { x, z, from }) {
  if (!from || Math.hypot(x - from.x, z - from.z) < 5) from = hoseStart({ x, z });
  const dx = x - from.x, dz = z - from.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, far = l - SHORT;
  return Array.from({ length: POINTS }, (_, i) => {
    const t = i / (POINTS - 1), snake = Math.sin(t * Math.PI * 3) * Math.sin(t * Math.PI) * Math.min(1.8, l * 0.12) * (1 - t); // loose curves, straight by the end
    const px = inside(from.x + ux * far * t - uz * snake), pz = inside(from.z + uz * far * t + ux * snake);
    let y = -Infinity; for (const [a, b] of [[0, 0], [HOSE, 0], [-HOSE, 0], [0, HOSE], [0, -HOSE]]) y = Math.max(y, sim.surfaceAt(px + a, pz + b));
    return { x: px, y: y + HOSE, z: pz };
  });
}
