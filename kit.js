// The pieces a player can place, and the rules for where they fit. No DOM, no rendering.
// plan() works out the parts for a spot, snapping to what is already there. Pieces turn in quarter turns:
// turn 0 points along +x, 1 along +z, 2 along -x and 3 along -z.
import { FEEL } from './feel.js';
import { N, C } from './sim.js';
import { deck, post, belt, silo, hose, drain, inSilo, deckAt } from './structures.js';

// round: turning it makes no difference.
export const KIT = {
  ramp: { name: 'Ramp', hint: 'Ramp: climbs the way it points. Its top end snaps to a bridge.' },
  bridge: { name: 'Bridge', hint: 'Bridge: rests on both banks of a gap, or stands on posts. Snaps to ramps and bridges.' },
  belt: { name: 'Conveyor', hint: 'Conveyor: put the grate on level ground. The far end snaps to a silo or another grate.' },
  silo: { name: 'Silo', hint: 'Silo: put it by the high end of a conveyor. You can drive under it.' },
  hose: { name: 'Hose', round: true, hint: 'Hose: water runs until you turn it off. Point at its end for the tap.' },
  drain: { name: 'Drain', round: true, hint: 'Drain: takes the water that reaches it. Heap dirt on it to plug it.' },
};
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], EDGE = 0.75, W = (N - 1) * C;

// Ends of decks that another deck can join: both ends of a bridge, the top of a ramp. `out` points away from the deck.
function joints(structures) {
  const all = [];
  for (const d of structures) if (d.kind === 'deck') {
    if (!d.solid || d.to[1] > d.from[1]) all.push({ at: d.to, out: [d.cos, d.sin] });
    if (!d.solid || d.from[1] > d.to[1]) all.push({ at: d.from, out: [-d.cos, -d.sin] });
  }
  const gap = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]);
  return all.filter(a => !all.some(b => a !== b && gap(a, b) < 0.5)); // one that is taken is no longer free
}
// The nearest free joint to a point that faces it.
function joint(free, x, z, [ox, oz], reach) {
  let best = null, near = reach;
  for (const j of free) {
    const d = Math.hypot(j.at[0] - x, j.at[2] - z);
    if (d < near && j.out[0] * ox + j.out[1] * oz < -0.99) { best = j.at; near = d; }
  }
  return best;
}
// Two legs, one each side of a point on a line that runs in direction (cx, cz).
const legs = (x, z, [cx, cz], side, bottom, top) => [-1, 1].map(s => post(x - cz * s * side, z + cx * s * side, bottom, top));

function planRamp(sim, x, z, dir, free) {
  const { length, rise, width, steep } = FEEL.kit, [cx, cz] = dir, g = (a, b) => sim.surfaceAt(a, b);
  const snap = joint(free, x + cx * length / 2, z + cz * length / 2, dir, FEEL.kit.snap);
  const top = snap ?? [x + cx * length / 2, 0, z + cz * length / 2], foot = [top[0] - cx * length, 0, top[2] - cz * length];
  foot[1] = g(foot[0], foot[2]);
  const end = [top[0], snap ? snap[1] : foot[1] + rise, top[2]], climb = end[1] - foot[1];
  return { pieces: [deck(foot, end, width, true)], error: climb < 0.5 ? 'The ground is too high here for a ramp.' : climb / length > steep ? 'Too steep here. Start the ramp from higher ground.' : '' };
}

function planBridge(sim, x, z, dir, free) {
  const { span, rise, width, steep, snap } = FEEL.kit, [cx, cz] = dir, back = [-cx, -cz], g = (a, b) => sim.surfaceAt(a, b);
  let a = joint(free, x - cx * span / 2, z - cz * span / 2, back, snap), b = joint(free, x + cx * span / 2, z + cz * span / 2, dir, snap);
  // Joined at one end, the other follows. Joined at both, it stretches, as long as they line up.
  if (a && b && Math.abs((b[0] - a[0]) * cz - (b[2] - a[2]) * cx) > 0.6) b = null;
  const A = a ?? (b ? [b[0] - cx * span, 0, b[2] - cz * span] : [x - cx * span / 2, 0, z - cz * span / 2]);
  const B = b ?? [A[0] + cx * span, 0, A[2] + cz * span], ga = g(A[0], A[2]), gb = g(B[0], B[2]);
  let ya = a?.[1], yb = b?.[1], error = '';
  if (!a && !b) {
    let drop = 0; // is there a gap under it?
    for (let t = 0.2; t < 0.85; t += 0.1) drop = Math.max(drop, Math.min(ga, gb) - g(A[0] + (B[0] - A[0]) * t, A[2] + (B[2] - A[2]) * t));
    if (drop > 1) { ya = ga; yb = gb; } else {
      ya = yb = Math.max(ga, gb) + rise;
      if (Math.abs(ga - gb) > 2) error = 'The two ends are at very different heights. Turn it or move it.';
    }
  } else {
    // A free end comes down, or up, to ground that is close to its height.
    const meet = (y, ground) => { if (ground > y + 1) error = 'The far end runs into the ground.'; return Math.abs(ground - y) <= 1 ? ground : y; };
    ya ??= meet(yb, ga); yb ??= meet(ya, gb);
  }
  const from = [A[0], ya, A[2]], to = [B[0], yb, B[2]], run = Math.hypot(B[0] - A[0], B[2] - A[2]);
  if (Math.abs(yb - ya) / run > steep) error = 'Too steep here. The two banks are at different heights.';
  const pieces = [deck(from, to, width)];
  for (const [end, s] of [[from, 1], [to, -1]]) {
    const px = end[0] + cx * s * 0.6, pz = end[2] + cz * s * 0.6, ground = g(px, pz);
    if (end[1] - ground > 1) pieces.push(...legs(px, pz, dir, width / 2 - 0.2, ground - 1, end[1] - 0.3));
  }
  return { pieces, error };
}

function planBelt(sim, x, z, dir, structures) {
  const { beltLength, beltRise, beltSteep } = FEEL.kit, [cx, cz] = dir;
  // Something to drop into, near the far end: move sideways to line up with it, and reach out or stop short.
  let end = beltLength, into = null, near = 4;
  for (const p of structures) {
    const t = p.kind === 'silo' ? p : p.kind === 'belt' ? p.grate : null;
    if (!t) continue;
    const ahead = (t.x - x) * cx + (t.z - z) * cz, side = (t.z - z) * cx - (t.x - x) * cz, off = Math.hypot(ahead - beltLength, side);
    if (off < near) { near = off; into = { p, ahead, side }; }
  }
  if (into) { x -= cz * into.side; z += cx * into.side; end = into.ahead - 0.5; }
  const grate = { x, z, l: cx ? 4 : 3, w: cx ? 3 : 4 };
  let low = Infinity, high = -Infinity;
  for (let a = -grate.l / 2; a <= grate.l / 2; a += C) for (let b = -grate.w / 2; b <= grate.w / 2; b += C) { const h = sim.heightAt(x + a, z + b); low = Math.min(low, h); high = Math.max(high, h); }
  grate.y = low;
  const start = [x + cx * 1.8, low + 0.1, z + cz * 1.8], top = into?.p.kind === 'silo' ? into.p.top + 1.3 : low + beltRise, tip = [x + cx * end, top, z + cz * end];
  const line = belt(grate, [start, tip]), on = t => [start[0] + (tip[0] - start[0]) * t, start[1] + (tip[1] - start[1]) * t, start[2] + (tip[2] - start[2]) * t];
  let error = high - low > 0.5 ? 'The grate needs level ground. Flatten a patch first.' : (top - low) / (end - 1.8) > beltSteep || top < low + 1 ? 'The conveyor cannot reach that height from here.' : '';
  for (let t = 0.3; t <= 1; t += 0.1) { const [px, py, pz] = on(t); if (sim.surfaceAt(px, pz) > py - 0.3) error ||= 'The conveyor runs into the ground.'; }
  const [lx, ly, lz] = on(0.55);
  return { pieces: [line, ...legs(lx, lz, dir, 0.4, sim.surfaceAt(lx, lz) - 1, ly - 0.3)], error };
}

function planSilo(sim, x, z, dir, structures) {
  const { clearance, capacity, snap } = FEEL.kit, l = dir[0] ? 6 : 3, w = dir[0] ? 3 : 6;
  let error = '', near = snap + 1, fed = null;
  for (const p of structures) if (p.kind === 'belt') {
    const e = p.path[p.path.length - 1], off = Math.hypot(e[0] - x, e[2] - z);
    if (off < near && !structures.some(o => o.kind === 'silo' && inSilo(o, e[0], e[2]))) { near = off; fed = e; }
  }
  if (fed) { x = fed[0]; z = fed[2]; }
  let ground = -Infinity;
  for (let a = -l / 2; a <= l / 2; a += 0.5) for (let b = -w / 2; b <= w / 2; b += 0.5) ground = Math.max(ground, sim.heightAt(x + a, z + b));
  const bottom = ground + clearance, floor = bottom + 1, top = floor + 1.3;
  if (fed && fed[1] < top + 0.2) error = 'The conveyor ends too low to fill a silo here.';
  const feet = [-1, 1].flatMap(a => [-1, 1].map(b => { const px = x + a * l / 2, pz = z + b * w / 2; return post(px, pz, Math.min(ground, sim.surfaceAt(px, pz)) - 1, floor + 0.2); }));
  return { pieces: [silo(x, z, l, w, bottom, floor, top, capacity), ...feet], error };
}

const planHose = (sim, x, z) => ({ pieces: [hose(x, z, FEEL.hose.wide)], error: '' });
const planDrain = (sim, x, z) => ({ pieces: [drain(x, sim.heightAt(x, z), z, FEEL.drain.wide)], error: '' });

// The parts for a piece at a spot, as { pieces, error }. error says why it does not fit, or is ''.
// machines: the pose of one, or a list, so that nothing solid is built on top of them.
// group: the piece that is being moved, if it is not a new one. It does not get in its own way.
export function plan(sim, id, x, z, turn, machines, group = null) {
  const dir = DIRS[turn], fine = KIT[id].round ? 4 : 2, grid = v => Math.round(v * fine) / fine, all = group ? sim.structures.filter(p => p.group !== group) : sim.structures; x = grid(x); z = grid(z);
  const made = id === 'ramp' ? planRamp(sim, x, z, dir, joints(all)) : id === 'bridge' ? planBridge(sim, x, z, dir, joints(all))
    : id === 'belt' ? planBelt(sim, x, z, dir, all) : id === 'silo' ? planSilo(sim, x, z, dir, all) : id === 'hose' ? planHose(sim, x, z) : planDrain(sim, x, z);
  if (made.pieces.some(p => outline(p).some(([a, b]) => a < EDGE || b < EDGE || a > W - EDGE || b > W - EDGE))) made.error = 'That is off the edge of the map.';
  else if ([machines].flat().some(m => made.pieces.some(p => hits(p, m)))) made.error ||= 'A machine is in the way.';
  return made;
}
// What a placed piece is, from its parts: { id, x, z, turn }, which plan() would take to build it again there.
export function about(parts) {
  const main = parts.find(p => p.kind !== 'post'), { kind } = main, line = kind === 'belt' ? main.spans[0] : main;
  const turn = kind === 'silo' ? (main.l > main.w ? 0 : 1) : main.r ? 0 : DIRS.findIndex(([x, z]) => x * line.cos + z * line.sin > 0.9);
  const mid = kind === 'deck' ? { x: (main.from[0] + main.to[0]) / 2, z: (main.from[2] + main.to[2]) / 2 } : kind === 'belt' ? main.grate : main;
  return { id: kind === 'deck' ? (main.solid ? 'ramp' : 'bridge') : kind, x: mid.x, z: mid.z, turn };
}
// Corners of a piece seen from above.
function outline(p) {
  if (p.kind === 'post') return [[p.x, p.z]];
  if (p.r) return [-1, 1].flatMap(a => [-1, 1].map(b => [p.x + a * p.r, p.z + b * p.r])); // a hose or a drain
  if (p.kind === 'silo') return [-1, 1].flatMap(a => [-1, 1].map(b => [p.x + a * p.l / 2, p.z + b * p.w / 2]));
  if (p.kind === 'belt') return [...p.spans.flatMap(outline), ...[-1, 1].flatMap(a => [-1, 1].map(b => [p.grate.x + a * p.grate.l / 2, p.grate.z + b * p.grate.w / 2]))];
  return [p.from, p.to].flatMap(e => [-1, 1].map(s => [e[0] - p.sin * s * p.width / 2, e[2] + p.cos * s * p.width / 2]));
}
const REACH = 2; // metres round a machine's centre that must stay clear
function hits(p, d) {
  if (p.r) return false; // machines drive over hoses and drains
  if (p.kind === 'post') return Math.hypot(p.x - d.x, p.z - d.z) < REACH && p.bottom < d.y + 2 && p.top > d.y - 1;
  if (p.kind === 'silo') return false; // it drives under these. Their legs are posts
  if (p.kind === 'belt') return p.spans.some(s => hits(s, d));
  for (const a of [-REACH, 0, REACH]) for (const b of [-REACH, 0, REACH]) {
    const h = deckAt(p, d.x + a, d.z + b);
    if (h > -Infinity && (p.solid ? h > d.y - 0.9 : h > d.y - 0.6 && h < d.y + 2.2)) return true;
  }
  return false;
}

// The group number of the placed piece nearest to a spot, or null. Pieces that came with the map have no group.
export function nearestBuilt(structures, x, z, reach = 2) {
  let best = null, near = reach;
  for (const p of structures) if (p.group) {
    const c = outline(p), xs = c.map(q => q[0]), zs = c.map(q => q[1]);
    const off = Math.hypot(Math.max(Math.min(...xs) - x, 0, x - Math.max(...xs)), Math.max(Math.min(...zs) - z, 0, z - Math.max(...zs)));
    if (off < near) { near = off; best = p.group; }
  }
  return best;
}
