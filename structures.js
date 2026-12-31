// Things built on the land. Plain data and geometry: no DOM, no rendering, no Rapier.
// deck: a flat or sloping strip you can drive on. It is steel grating, so soil never rests on it.
// post: a solid square column.
const STEP = 0.5; // a track this far under a deck climbs onto it. Any lower and it is passing beneath

// from and to are [x, height, z] at the middle of each end. A solid deck is closed in down to the ground.
export function deck(from, to, width, solid = false) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], run = Math.hypot(dx, dz), l = Math.hypot(run, dy);
  return { kind: 'deck', from, to, width, solid, run, cos: dx / run, sin: dz / run, normal: { x: -dx * dy / (run * l), y: run / l, z: -dz * dy / (run * l) } };
}
export const post = (x, z, bottom, top, size = 0.35) => ({ kind: 'post', x, z, bottom, top, size });

// Height of a deck's surface at a point, or -Infinity if the point is not over it.
export function deckAt(d, x, z) {
  const dx = x - d.from[0], dz = z - d.from[2], along = dx * d.cos + dz * d.sin, side = dz * d.cos - dx * d.sin;
  if (along < 0 || along > d.run || Math.abs(side) > d.width / 2) return -Infinity;
  return d.from[1] + (d.to[1] - d.from[1]) * along / d.run;
}
// What holds up something at height y: the highest deck within reach, or null for the ground.
export function deckUnder(structures, x, z, y) {
  let best = null, top = -Infinity;
  for (const d of structures) if (d.kind === 'deck') {
    const h = deckAt(d, x, z);
    if (h > top && h <= y + STEP) { best = d; top = h; }
  }
  return best && { deck: best, top };
}
// Corner points of a deck's solid part, for collisions: starts `below` metres under the surface.
export function deckCorners(d, below = 0.3, thick = 0.3) {
  const out = [];
  for (const end of [d.from, d.to]) for (const side of [-1, 1]) {
    const x = end[0] - d.sin * side * d.width / 2, z = end[2] + d.cos * side * d.width / 2;
    out.push([x, end[1] - below, z], [x, d.solid ? Math.min(d.from[1], d.to[1]) - 2 : end[1] - below - thick, z]);
  }
  return out;
}
