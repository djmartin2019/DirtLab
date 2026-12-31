// The maps you can play. Each one builds a Sim. No DOM and no rendering.
// x runs left to right and z runs away to near, 0 to 64 m. Heights are metres.
// To add a map, add an entry here: the picker and the tests find it on their own.
import { Sim, yard, N, C } from './sim.js';
import { FEEL } from './feel.js';
import { deck, post, belt, silo, onGrate } from './structures.js';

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

// shape(x, z) gives { h: firm ground height, rock: rock height, loose, level: water surface, bare: no grass }.
function build(shape, springs = [], structures = []) {
  const s = new Sim();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, { h, rock = 1, loose = 0, level = 0, bare = false } = shape(i * C, j * C);
    s.rock[k] = Math.min(rock, h); s.packed[k] = h - s.rock[k]; s.loose[k] = loose;
    s.water[k] = Math.max(0, level - h - loose);
    s.turf[k] = bare || loose > 0 ? 0 : 1;
  }
  s.install(structures);
  s.springs = springs.map(p => ({ ...p }));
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
  const LOW = 4, HIGH = 7.6, X = 46, WIDE = 4.6, back = [[8, 32, LOW], [8, 13, HIGH]], pit = [16, 48], grate = { x: 30, z: 50, l: 3, w: 4 }, GAP = [30, 32.5];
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

const NEAR = Math.PI / 2; // heading toward the viewer. -NEAR faces away
export const SCENARIOS = [
  { id: 'yard', name: 'Pond and pit', hint: 'Dig through the bank between the pond and the ditch.', start: FEEL.dozer.start, build: yard },
  { id: 'hillside', name: 'Hillside', hint: 'Drive up the track, then cut a new bench of your own into the slope.', start: { x: 26, z: 55, heading: Math.PI }, build: hillside },
  { id: 'ravine', name: 'Ravine', hint: 'Ford the stream, fill the narrow neck to cross it, or block it and see where the water goes.', start: { x: 16, z: 34, heading: 0 }, build: ravine },
  { id: 'landslide', name: 'Landslide', hint: 'The road is under there. Dig at the bottom and more comes down, or take the ramp and work from the top.', start: { x: 32, z: 50, heading: -NEAR }, build: landslide },
  { id: 'flood', name: 'Rising lake', hint: 'The lake is rising and the old bank has a gap. Fill it, or let it come.', start: { x: 34, z: 52, heading: -NEAR }, build: flood },
  { id: 'works', name: 'Dirt works', hint: 'The road has a gap. Push dirt onto the grate to fill the silo, press G to drop it in, then level it and drive across.', start: { x: 40.5, z: 50, heading: Math.PI }, build: works },
];
