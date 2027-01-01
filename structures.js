// Things built on the land. Plain data and geometry: no DOM, no rendering, no Rapier.
// deck: a flat or sloping strip you can drive on. It is steel grating, so soil never rests on it.
// post: a solid square column. Give `long` to stretch it along x into a beam.
// belt: a conveyor. Soil on its grate falls into a hopper, rides the path and drops off the far end.
//   plant.js moves the soil and holds what is inside. The piece itself never changes.
// hose: where a garden hose wets the ground. drain: a round grating that water leaves by. sim.water does the work of both.
const STEP = 0.5; // a track this far under a deck climbs onto it. Any lower and it is passing beneath

// from and to are [x, height, z] at the middle of each end. A solid deck is closed in down to the ground.
export function deck(from, to, width, solid = false) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], run = Math.hypot(dx, dz), l = Math.hypot(run, dy);
  return { kind: 'deck', from, to, width, solid, run, cos: dx / run, sin: dz / run, normal: { x: -dx * dy / (run * l), y: run / l, z: -dz * dy / (run * l) } };
}
export const post = (x, z, bottom, top, size = 0.35, long = size) => ({ kind: 'post', x, z, bottom, top, size, long });

// grate: { x, z, y, l, w } on level ground at height y, l metres along x and w along z. It takes only soil above y. path: [x, height, z] corners of the belt.
export function belt(grate, path, width = 1.1) {
  const spans = path.slice(1).map((p, n) => deck(path[n], p, width)), lengths = spans.map(d => Math.hypot(d.run, d.to[1] - d.from[1]));
  return { kind: 'belt', grate, path, width, spans, lengths, length: lengths.reduce((a, b) => a + b, 0) };
}
// silo: a bin on legs. Belts that end over it fill it, and its gate, at height `bottom`, drops the soil on the ground.
// l, w: size along x and z. floor: height the bin's straight part starts at.
export const silo = (x, z, l, w, bottom, floor, top, capacity) => ({ kind: 'silo', x, z, l, w, bottom, floor, top, capacity, spans: [deck([x - l / 2, bottom + 0.5, z], [x + l / 2, bottom + 0.5, z], w)] });
export const inSilo = (s, x, z) => Math.abs(x - s.x) <= s.l / 2 && Math.abs(z - s.z) <= s.w / 2;
// The silo whose bin a view ray meets first, of a list: { silo, t: metres along the ray }, or null. dir: one metre long.
export function siloOnRay(silos, eye, dir) {
  let best = null;
  for (const s of silos) {
    let t = 0, out = Infinity;
    for (const [e, d, lo, hi] of [[eye.x, dir.x, s.x - s.l / 2, s.x + s.l / 2], [eye.y, dir.y, s.bottom, s.top], [eye.z, dir.z, s.z - s.w / 2, s.z + s.w / 2]]) {
      if (d === 0) { if (e < lo || e > hi) out = -1; continue; }
      const a = (lo - e) / d, b = (hi - e) / d;
      t = Math.max(t, Math.min(a, b)); out = Math.min(out, Math.max(a, b));
    }
    if (t <= out && (!best || t < best.t)) best = { silo: s, t };
  }
  return best;
}
export const hose = (x, z, r, off = false) => ({ kind: 'hose', x, z, r, off }); // off: how it starts
export const drain = (x, y, z, r) => ({ kind: 'drain', x, y, z, r });
export const onGrate = (g, x, z) => Math.abs(x - g.x) <= g.l / 2 && Math.abs(z - g.z) <= g.w / 2;
// The point some metres along a belt, and which span it is on.
export function beltPoint(b, along) {
  let n = 0;
  while (n < b.spans.length - 1 && along > b.lengths[n]) along -= b.lengths[n++];
  const t = Math.min(1, along / b.lengths[n]), { from, to } = b.spans[n];
  return { n, x: from[0] + (to[0] - from[0]) * t, y: from[1] + (to[1] - from[1]) * t, z: from[2] + (to[2] - from[2]) * t };
}
// The straight strips of a deck or belt, or the underside of a silo, for collisions and shadows.
export const strips = s => s.kind === 'deck' ? [s] : s.spans ?? [];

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
