// The maps you can play. Each one builds a Sim. No DOM and no rendering.
// x runs left to right and z runs away to near, 0 to 64 m. Heights are metres.
// To add a map, add an entry here: the picker and the tests find it on their own.
import { Sim, N, C } from './sim.js';
import { FEEL } from './feel.js';
import { deck, post, belt, silo, hose, onGrate } from './structures.js';

const clamp01 = t => Math.min(1, Math.max(0, t));
const ease = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const bump = (d, r) => ease(1 - Math.abs(d) / r);               // 1 at d = 0, fading to 0 at r
const cone = (x, z, px, pz, top) => Math.max(0, top - Math.hypot(x - px, z - pz) * 0.6); // a heap of loose soil
const rolling = (x, z) => 0.18 * Math.sin(x * 0.29 + 1) * Math.cos(z * 0.23) + 0.1 * Math.sin(x * 0.6 + z * 0.5);

// Nearest point on a path of [x, z, height] corners: how far off it is, and the path's height there.
function along(path, x, z) {
  let best = { off: Infinity, h: 0 };
  for (let n = 0; n < path.length - 1; n++) {
    const [ax, az, ah] = path[n], [bx, bz, bh] = path[n + 1], dx = bx - ax, dz = bz - az;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), off = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (off < best.off) best = { off, h: mix(ah, bh, t) };
  }
  return best;
}

// shape(x, z) gives { h: firm ground height, rock: rock height, loose, level: water surface, bare: no grass,
// clay: height of the top of the clay, on maps that have it }. extra: { gems, standing }, see ground.js.
function build(shape, springs = [], structures = [], { gems = [], standing = false } = {}) {
  const s = Object.assign(new Sim(), { gems, standing });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, { h, rock = 1, loose = 0, level = 0, bare = false, clay } = shape(i * C, j * C);
    s.rock[k] = Math.min(rock, h); s.packed[k] = h - s.rock[k]; s.loose[k] = loose;
    if (clay !== undefined) { (s.seam ??= new Float64Array(N * N))[k] = clay; s.clay[k] = Math.max(0, Math.min(clay, h) - s.rock[k]); }
    s.water.depth[k] = Math.max(0, level - h - loose);
    s.turf[k] = bare || loose > 0 ? 0 : 1;
  }
  s.install(structures);
  s.water.springs.push(...springs.map(p => ({ ...p }))); // besides any hoses among the structures
  return s.open();
}

// A pond on a hill, a pit below, and a ditch between them that stops just short of the water.
export const POND = { x: 19, z: 20, r: 7.5, level: 6.5 }, PIT = { x: 44, z: 42, r: 9 };
export function yard() {
  const s = new Sim();
  const L = Math.hypot(PIT.x - POND.x, PIT.z - POND.z), ux = (PIT.x - POND.x) / L, uz = (PIT.z - POND.z) / L;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * C, z = j * C, k = j * N + i;
    const bumps = 0.22 * Math.sin(x * 0.31 + 1) * Math.cos(z * 0.27) + 0.12 * Math.sin(x * 0.7 + z * 0.55);
    let h = 4 + bumps;
    const rp = Math.hypot(x - POND.x, z - POND.z), rq = Math.hypot(x - PIT.x, z - PIT.z);
    h += (7.1 - h) * ease((17 - rp) / 6);
    h -= 3 * ease((POND.r + 1 - rp) / 4.5);
    h -= 2.7 * ease((PIT.r + 1 - rq) / 4);
    const t = (x - POND.x) * ux + (z - POND.z) * uz, off = Math.abs((x - POND.x) * uz - (z - POND.z) * ux);
    if (t > 11.2 && t < L - 4) h = Math.min(h, 4.3 - (t - 11.2) * 0.06 + Math.max(0, off - 0.9) * 1.3);
    s.rock[k] = 0.9 + 0.35 * Math.sin(x * 0.18) * Math.sin(z * 0.21 + 2);
    s.packed[k] = Math.max(0, h - s.rock[k]);
    s.turf[k] = t > 10.6 && t < L && off < 2.4 || rq < PIT.r - 0.5 ? 0 : 1;
    if (rp < POND.r + 2) s.water.depth[k] = Math.max(0, POND.level - h);
    const pile = 2.6 - Math.hypot(x - 47, z - 21) * 0.62;
    if (pile > 0) { s.loose[k] = pile; s.turf[k] = 0; }
  }
  return s.open();
}

// A long grassy slope with a track up to one level bench. Room to cut more.
function hillside() {
  const track = [[14, 54, 3], [12, 42, 4.6], [24, 33, 7], [38, 30, 7.4]];
  return build((x, z) => {
    let h = 3 + 9 * ease((50 - z) / 38) + rolling(x, z) + 0.8 * Math.sin(x * 0.12) * ease((50 - z) / 20);
    const bench = ease((8 - Math.abs(x - 42)) / 2) * ease((6 - Math.abs(z - 29)) / 2);
    h = mix(h, 7.4, bench);
    const t = along(track, x, z), on = ease((4 - t.off) / 2) * (1 - bench);
    h = mix(h, t.h, on);
    const crag = 2.2 * bump(Math.hypot(x - 14, (z - 14) * 1.3), 7); // bare rock showing through near the top
    return { h: h + crag, rock: crag > 0.4 ? h + crag : Math.max(1, h - 4), loose: cone(x, z, 50, 54, 2.4) + cone(x, z, 57, 51, 1.6), bare: t.off < 2 || bench > 0.6 || crag > 0.4 };
  });
}

// A winding gully with a stream in it. One easy ford, and one narrow neck that wants a crossing.
const gully = z => 32 + 5 * Math.sin(z * 0.12) + 1.5 * Math.sin(z * 0.31);
function ravine() {
  const NECK = 24, FORD = 44;
  return build((x, z) => {
    const neck = bump(z - NECK, 7), ford = bump(z - FORD, 8), off = Math.abs(x - gully(z));
    const top = 5 + rolling(x, z) - 1.5 * neck * bump(off, 14), floor = 2.2 - 0.02 * z;
    const half = mix(1.4, 0.7, neck), bank = mix(3, 1.5, neck) + 7 * ford;
    let h = mix(floor, top, ease((off - half) / bank));
    const pool = Math.hypot(x - gully(58), z - 58); h = Math.min(h, mix(0.6, top, ease((pool - 3) / 6)));
    return { h, rock: Math.min(1.2, h - 0.3), loose: off > 7 ? cone(x, z, 17, 22, 2.6) + cone(x, z, 53, 26, 2.2) + cone(x, z, 12, 50, 1.8) : 0, level: pool < 9 ? 1.1 : 0, bare: off < half + bank * 0.7 };
  }, [{ x: gully(2), z: 2, r: 1, rate: 0.25, left: 220 }]);
}

// A rock road at the foot of a mountain, buried by a slide. A ramp at the right-hand end leads to the top.
function landslide() {
  const ramp = [[58, 29.5, 3], [58, 5, 12.6], [50, 5, 12.6]];
  return build((x, z) => {
    let h = 3 + 0.6 * Math.min(16, Math.max(0, 28 - z)) + (z > 37 ? rolling(x, z) * ease((z - 37) / 6) : 0);
    const road = z >= 29.5 && z <= 36.5, r = along(ramp, x, z), on = z >= 29.5 ? 0 : ease((5 - r.off) / 2.5);
    h = mix(h, r.h, on);
    const across = ease((x - 6) / 14) * ease((52 - x) / 10); // the slide's width
    const heap = z > 28 ? 4.4 - (z - 28) * 0.56 : Math.max(0.7, 4.4 - (28 - z) * 0.45);
    const loose = Math.max(0, heap) * across * ease((z - 8) / 5) * (1 - on);
    return { h, rock: road ? 3 : Math.max(1, h - 3), loose: loose > 0.02 ? loose : 0, bare: road || on > 0.6 };
  });
}

// A lake that keeps rising behind an old bank with a gap in it. A stone slab sits on the low ground.
function flood() {
  return build((x, z) => {
    let h = mix(1.6, 4.1, ease((z - 11) / 8)) + (z > 26 ? rolling(x, z) : 0);
    h -= 0.7 * bump(Math.hypot(x - 32, z - 42), 16);                           // the low ground
    const gap = ease((Math.abs(x - 34) - 4) / 3);
    h = Math.max(h, mix(0, 5, gap) - Math.max(0, Math.abs(z - 22) - 1.2) * 0.55); // the old bank
    h += 4 * ease((17 - Math.hypot(x - 56, z - 56)) / 12) + 2.5 * ease((12 - Math.hypot(x - 6, z - 56)) / 9);
    const slab = Math.abs(x - 32) < 3.5 && Math.abs(z - 42) < 2.5;
    if (slab) h = 3.65;
    return { h, rock: slab ? h : 1, loose: cone(x, z, 48, 34, 2.4), level: z < 21 ? 3.5 : 0, bare: slab || gap < 0.5 && Math.abs(z - 22) < 2 };
  }, [{ x: 32, z: 6, r: 4, rate: 3, left: 1150 }]);
}

// A dirt works: a pit, a road, and a terrace. A ramp and bridge cross the road to the terrace, and an earth ramp
// on the left comes back down. The road has a gap in it. Soil pushed onto the grate rides a conveyor up to a silo
// over the gap, and opening the gate drops it in.
function works() {
  const LOW = 4, HIGH = 7.6, X = 46, WIDE = 4.6, back = [[8, 32, LOW], [8, 13, HIGH]], pit = [16, 48], grate = { x: 30, z: 50, y: LOW, l: 3, w: 4 }, GAP = [30, 32.5];
  const shape = (x, z) => {
    const road = Math.abs(z - 32.5) < 2.5, inPit = Math.hypot(x - pit[0], z - pit[1]);
    const yard = along([[30, 50], [40, 50]], x, z).off; // level ground, from the grate to where the dozer starts
    let h = mix(LOW + rolling(x, z) * ease((z - 36) / 5) * ease((Math.abs(x - X) - 4) / 4) * ease((yard - 4) / 4), HIGH, ease((22.5 - z) / 3));
    const r = along(back, x, z), on = road ? 0 : ease((5 - r.off) / 2.5) * ease((31 - z) / 1.5);
    h = mix(h, r.h, on);
    h -= 2.8 * ease((10 - inPit) / 5);
    const steel = onGrate(grate, x, z);
    if (road || steel) h = LOW;
    const gap = 1.7 * ease((1.75 - Math.abs(x - GAP[0])) / 0.4) * ease((2.9 - Math.abs(z - GAP[1])) / 0.4); // shallower than about 1.5 m, tracks climb through
    h -= gap;
    return { h, rock: (road && !gap) || steel ? LOW : 0.5, loose: cone(x, z, 28, 9, 2) + cone(x, z, 35, 50, 2), bare: road || gap > 0 || steel || on > 0.6 || inPit < 7 };
  };
  const pair = (x, z, side, top) => [-1, 1].map(s => post(x + s * side, z, LOW - 1, top));
  const legs = [39.5, 36.5, 28.5, 24].flatMap(z => pair(X, z, WIDE / 2 - 0.2, HIGH - 0.3));
  const line = belt(grate, [[30, LOW + 0.1, 48.2], [30, 11.6, 33]]);
  const under = 11.6 - (39.5 - 33) * 7.5 / 15.2 - 0.3; // the belt's frame, where its own legs meet it
  const bin = silo(GAP[0], GAP[1], 3, 6, 8, 9, 10.3, 16), feet = [-3, 3].flatMap(d => pair(GAP[0], GAP[1] + d, 1.6, 9.2));
  return build(shape, [], [deck([X, LOW, 56], [X, HIGH, 40], WIDE, true), deck([X, HIGH, 40], [X, HIGH, 18.5], WIDE), ...legs, line, ...pair(30, 39.5, 0.4, under), bin, ...feet]);
}

// A field with a small pit already started, over about 20 m of dirt and clay. The rock underneath is a bowl, so it
// leads down to the middle, where the diamonds are. Cut walls stand up on this map.
const DIG = { x: 32, z: 30, top: 24, floor: 4.5 };
function bigDig() {
  const ramp = [[DIG.x, 52, DIG.top], [DIG.x, 36, DIG.top - 3]];
  const rockAt = (x, z) => DIG.floor + 9 * ease((Math.hypot(x - DIG.x, z - DIG.z) - 11) / 24) + 0.25 * Math.sin(x * 0.7) * Math.cos(z * 0.6);
  const gems = Array.from({ length: 16 }, (_, n) => { // a spiral, so they are spread evenly with no pattern to spot
    const a = n * 2.4, r = 9 * Math.sqrt((n + 0.5) / 16), x = Math.round((DIG.x + Math.cos(a) * r) / C) * C, z = Math.round((DIG.z + Math.sin(a) * r) / C) * C;
    return { x, y: rockAt(x, z), z, size: 0.45 + 0.45 * (n * 0.618 % 1) };
  });
  return build((x, z) => {
    const r = Math.hypot(x - DIG.x, z - DIG.z), way = along(ramp, x, z), pit = ease((9 - r) / 1.5), on = ease((3.5 - way.off) / 0.75);
    const field = DIG.top + rolling(x, z) * ease((r - 10) / 5) * ease((way.off - 4) / 4);
    const h = Math.min(mix(field, DIG.top - 3, pit), mix(field, way.h, on));
    return { h, rock: rockAt(x, z), clay: 17.5 + 0.5 * Math.sin(x * 0.13 + 2) * Math.cos(z * 0.11), loose: cone(x, z, 51, 40, 3) + cone(x, z, 54, 34, 2.2), bare: pit > 0 || on > 0 };
  }, [], [], { gems, standing: true });
}

// A park sandbox with a timber edge. Nearly level sand, with a heap to push, a hole somebody began, and the soft
// bumps left by earlier games. BOX: height of the lawn outside, and of the top of the boards.
const BOX = { lawn: 2.5, top: 7 };
function sandbox() {
  const lumps = Array.from({ length: 70 }, (_, n) => ({ x: n * 0.618034 % 1 * 64, z: n * 0.754878 % 1 * 64, r: 3 + n * 0.569840 % 1 * 5, h: (n * 0.381966 % 1 - 0.45) * 0.55 })); // spread evenly, with no pattern to spot
  // A child's shoe prints, 18 cm long in the park, walking in from the left to the hole and turning to leave.
  const steps = Array.from({ length: 8 }, (_, n) => { const a = -0.28 + n * 0.05, side = n % 2 ? 1 : -1; return { x: 5 + n * 5.2 - Math.sin(a) * side * 1.3, z: 54 - n * 2 + Math.cos(a) * side * 1.3, a }; });
  const shoe = (x, z) => {
    let deep = 0;
    for (const s of steps) {
      const dx = x - s.x, dz = z - s.z, l = dx * Math.cos(s.a) + dz * Math.sin(s.a), w = dz * Math.cos(s.a) - dx * Math.sin(s.a);
      deep = Math.max(deep, ease((1 - Math.hypot((l - 0.75) / 1.5, w / 0.95)) * 3), ease((1 - Math.hypot((l + 1.35) / 0.95, w / 0.75)) * 3)); // sole, heel
    }
    return deep;
  };
  return build((x, z) => {
    const inside = ease((Math.min(x, z, 63.75 - x, 63.75 - z) - 1) / 5);
    let h = 5 - 0.3 * shoe(x, z);
    for (const l of lumps) h += inside * l.h * bump(Math.hypot(x - l.x, z - l.z), l.r);
    h += 0.9 * bump(Math.hypot(x - 12, z - 14), 8);                             // an old castle, rained flat
    const hole = Math.hypot(x - 45, z - 25);
    h -= 1.7 * ease((7 - hole) / 3.5);
    return { h, rock: 0.5, loose: cone(x, z, 32, 29, 2.4) + cone(x, z, 53.5, 19, 1.3), bare: hole < 5.5 };
  }, [], [{ ...hose(48, 26.5, FEEL.hose.wide, true), group: 1 }]); // left by the hole, turned off. A group, so that it can be taken away
}

const NEAR = Math.PI / 2; // heading toward the viewer. -NEAR faces away
// Where each machine starts: start is the dozer, digger the excavator and truck the dump truck. Every map is somewhere in the same park:
// box: it is the sandbox, see BOX. lot: it is a dirt lot in the lawn. lawn: how high that is. turn: radians the park is turned round it, so each looks out on something else.
export const SCENARIOS = [
  { id: 'sandbox', name: 'Sandbox', hint: 'It is summer and the sandbox is all yours. Somebody left the hose by the hole.', start: { x: 21, z: 34, heading: 0 }, digger: { x: 41, z: 37, heading: -NEAR }, truck: { x: 48, z: 38, heading: NEAR / 2 }, view: { y: 4, z: 30, dist: 78 }, box: BOX, build: sandbox },
  { id: 'yard', name: 'Pond and pit', hint: 'Dig through the bank between the pond and the ditch.', start: FEEL.dozer.start, digger: { x: 16, z: 40, heading: 0 }, truck: { x: 9, z: 42, heading: NEAR }, lot: { lawn: 4, turn: 0.7 }, build: yard },
  { id: 'hillside', name: 'Hillside', hint: 'Drive up the track, then cut a new bench of your own into the slope.', start: { x: 26, z: 55, heading: Math.PI }, digger: { x: 31, z: 51, heading: Math.PI }, truck: { x: 37, z: 54, heading: -NEAR }, lot: { lawn: 3, turn: -0.25 }, build: hillside },
  { id: 'ravine', name: 'Ravine', hint: 'Ford the stream, fill the narrow neck to cross it, or block it and see where the water goes.', start: { x: 16, z: 34, heading: 0 }, digger: { x: 13, z: 40, heading: 0 }, truck: { x: 7, z: 36, heading: NEAR }, lot: { lawn: 5, turn: -0.9 }, build: ravine },
  { id: 'landslide', name: 'Landslide', hint: 'The road is under there. Dig at the bottom and more comes down, or take the ramp and work from the top.', start: { x: 32, z: 50, heading: -NEAR }, digger: { x: 38, z: 44, heading: 0 }, truck: { x: 46, z: 50, heading: 0 }, lot: { lawn: 3, turn: 0.3 }, build: landslide },
  { id: 'flood', name: 'Rising lake', hint: 'The lake is rising and the old bank has a gap. Fill it, or let it come.', start: { x: 34, z: 52, heading: -NEAR }, digger: { x: 26, z: 57, heading: -NEAR }, truck: { x: 20, z: 53, heading: -NEAR * 1.5 }, lot: { lawn: 4, turn: 1.3 }, build: flood },
  { id: 'works', name: 'Dirt works', hint: 'The road has a gap. Push dirt onto the grate to fill the silo, point at the silo to open it, then level it and drive across.', start: { x: 40.5, z: 50, heading: Math.PI }, digger: { x: 35, z: 44, heading: NEAR }, truck: { x: 38, z: 37, heading: -NEAR }, lot: { lawn: 4, turn: -0.5 }, build: works },
  { id: 'bigdig', name: 'Big Dig', hint: 'Dig. Something shiny is buried at the very bottom.', start: { x: DIG.x, z: 55, heading: -NEAR }, digger: { x: 26, z: 56, heading: -NEAR }, truck: { x: 20, z: 53, heading: Math.PI }, view: { y: 21, z: 34 }, lot: { lawn: 24, turn: 0.15 }, build: bigDig },
];
