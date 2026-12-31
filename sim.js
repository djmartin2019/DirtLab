// Dirt and water simulation. No rendering, no DOM: runs the same in a page or in Node.
// Each cell is a column: rock (fixed) + packed soil + loose soil + water, all in metres.
import { FEEL } from './feel.js';
import { onGrate, inSilo, beltPoint } from './structures.js';

// N, C, AREA and DT are exported as copies at the end of this file. Exporting them
// directly makes the inner loops about a quarter slower in V8.
const N = 256;            // cells per side
const C = 0.25;           // cell size, metres
const AREA = C * C;
const DT = 1 / 60;        // fixed tick
const G = 9.81;
export const LOOSE_TAN = Math.tan(FEEL.sim.reposeDeg * Math.PI / 180); // default angle of repose
const PACKED_TAN = 2.2;   // cut banks steeper than about 65 degrees crumble
const PACKED_RATE = 0.04;
const SLOT = 0.5;         // metres of conveyor per load
const FIRM_TAN = Math.tan(FEEL.firmDeg * Math.PI / 180); // loose soil under track marks

// `ground` is saved too: recomputing it can differ from the running value by rounding.
const SAVED_LAYERS = ['rock', 'packed', 'loose', 'water', 'ground', 'fx', 'fy', 'turf', 'tread', 'clay'];
const SAVED_VALUES = ['bucket', 'scoop', 'soilStart', 'waterStart', 'seed', 'ticks', 'awake'];

export class Sim {
  constructor() {
    const f = () => new Float64Array(N * N);
    this.rock = f(); this.packed = f(); this.loose = f(); this.water = f();
    this.ground = f();    // cached rock + packed + loose
    this.fx = f(); this.fy = f(); // water flux to the right and down, m3/s
    this.turf = new Uint8Array(N * N);
    this.tread = new Uint8Array(N * N); // track marks, 0 to 255. Above 64 the soil also holds a steeper slope
    this.clay = f();      // how much of `packed`, from its bottom up, is clay nobody has dug yet. Never more than packed
    this.seam = null;     // height of the top of the clay before any digging, per column, for drawing the bands in a wall. Fixed, like rock
    this.standing = false; // true: firm soil holds at any steepness, so cut walls never crumble. Loose soil still slides
    this.gems = [];       // diamonds set in the rock: {x, y, z, size}. Fixed: soil only covers or uncovers them
    this.bucket = 0;      // m3 taken by the Dig tool
    this.scoop = 0;       // m3 in the excavator's bucket
    this.parcels = [];    // soil in the air: {x,y,z,vx,vz,vy,vol}
    this.structures = []; // decks and posts, from structures.js. Soil ignores decks and posts. Change with install(), build() and demolish()
    this.machines = [];   // one per belt: { belt, held: m3 in the hopper, slots: m3 on each stretch of belt, phase, stuck }
    this.silos = [];      // one per silo: { silo, held: m3, open: gate }
    this.springs = [];    // places water keeps coming from: {x, z, r, rate: m3/s, left: m3}
    this.awake = true;
    this.ticks = 0;
    this.seed = 1;
    // x, z: centre of the cutting edge. heading: radians, 0 is +x. edge: height of the cutting edge.
    this.blade = { down: false, x: 0, z: 0, heading: 0, edge: 0, load: 0, travel: 0, back: 0 };
    this.fitBlade(FEEL.blades.straight);
    this.tune = {};
    for (const k in FEEL.sim) this.setTune(k, FEEL.sim[k]);
  }
  // Replace the structures. Call it on a new Sim, while its machines are empty.
  install(structures) {
    this.structures = structures;
    Object.assign(this, this.idle(structures));
  }
  // Machines, empty, for the belts and silos in a list, in the same order.
  idle(structures) {
    const machines = structures.filter(p => p.kind === 'belt').map(belt => ({ belt, held: 0, slots: Array(Math.round(belt.length / SLOT)).fill(0), phase: 0, stuck: false }));
    const silos = structures.filter(p => p.kind === 'silo').map(silo => ({ silo, held: 0, open: false }));
    return { machines, silos };
  }
  // Add a placed piece's parts while running. They share a group number, so that demolish() can find them.
  build(pieces) {
    const group = 1 + this.structures.reduce((n, p) => Math.max(n, p.group ?? 0), 0), parts = pieces.map(p => ({ ...p, group }));
    const { machines, silos } = this.idle(parts);
    this.structures = [...this.structures, ...parts]; this.machines = [...this.machines, ...machines]; this.silos = [...this.silos, ...silos];
    return group;
  }
  // Take a placed piece away. Soil inside it falls out where it was.
  demolish(group) {
    const drop = (x, y, z, vol) => { if (vol > 0) this.parcels.push({ x, y, z, vy: 0, vol }); };
    for (const { belt: b, held, slots } of this.machines) if (b.group === group) {
      for (let n = 0; n < 6; n++) drop(b.grate.x + (this.rand() - 0.5) * 2, b.grate.y + 0.5 + this.rand(), b.grate.z + (this.rand() - 0.5) * 2, held / 6);
      slots.forEach((v, i) => { const p = beltPoint(b, (i + 0.5) * b.length / slots.length); drop(p.x, p.y, p.z, v); });
    }
    for (const { silo: o, held } of this.silos) if (o.group === group) for (let n = 0; n < 60; n++)
      drop(o.x + (this.rand() - 0.5) * o.l * 0.8, o.bottom + this.rand() * 1.5, o.z + (this.rand() - 0.5) * o.w * 0.8, held / 60);
    this.structures = this.structures.filter(p => p.group !== group);
    this.machines = this.machines.filter(m => m.belt.group !== group); this.silos = this.silos.filter(o => o.silo.group !== group);
  }
  // Change a feel setting while running. Settings are not part of save(), so undo keeps them.
  setTune(name, value) {
    if (!(name in FEEL.sim) || !Number.isFinite(value)) throw new Error(`bad setting ${name}: ${value}`);
    this.tune[name] = value;
    if (name === 'slumpRate') this.slumpRate = value; // flat fields: slip() reads these constantly
    if (name === 'reposeDeg') this.looseTan = Math.tan(value * Math.PI / 180);
    this.awake = true; // resting soil may no longer be stable
  }
  rand() { // seeded, so runs are repeatable
    let t = (this.seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  trimClay(k) { if (this.clay[k] > this.packed[k]) this.clay[k] = this.packed[k]; } // call after taking packed soil
  uncovered() { return this.gems.filter(g => this.heightAt(g.x, g.z) < g.y + g.size * 0.5).length; }
  bare(k) { this.turf[k] = 0; this.tread[k] = 0; } // the surface here is freshly moved soil
  refresh() {
    for (let i = 0; i < N * N; i++) this.ground[i] = this.rock[i] + this.packed[i] + this.loose[i];
  }
  // Call after building a scene: these totals are what every later tick must match.
  open() {
    this.refresh();
    this.soilStart = this.soil().total;
    this.waterStart = this.waterVolume();
    return this;
  }
  soil() {
    let s = 0, air = 0;
    for (let i = 0; i < N * N; i++) s += this.packed[i] + this.loose[i];
    for (const p of this.parcels) air += p.vol;
    s *= AREA;
    const blade = this.blade.load; let machines = 0;
    for (const m of this.machines) { machines += m.held; for (const v of m.slots) machines += v; }
    for (const o of this.silos) machines += o.held;
    return { ground: s, bucket: this.bucket, scoop: this.scoop, air, blade, machines, total: s + this.bucket + this.scoop + air + blade + machines };
  }
  waterVolume() { let s = 0; for (let i = 0; i < N * N; i++) s += this.water[i]; return s * AREA; }
  soilDrift() { return this.soil().total - this.soilStart; }
  waterDrift() { return this.waterVolume() - this.waterStart; }

  brush(x, z, r, fn) {
    const x0 = Math.max(0, Math.floor((x - r) / C)), x1 = Math.min(N - 1, Math.ceil((x + r) / C));
    const z0 = Math.max(0, Math.floor((z - r) / C)), z1 = Math.min(N - 1, Math.ceil((z + r) / C));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const dx = i * C - x, dz = j * C - z, q = (dx * dx + dz * dz) / (r * r);
      if (q < 1) fn(j * N + i, 1 - q);
    }
  }
  dig(x, z, r, depth) {
    this.brush(x, z, r, (k, w) => {
      let want = depth * w;
      const a = Math.min(want, this.loose[k]); this.loose[k] -= a; want -= a;
      const b = Math.min(want, this.packed[k] - this.clay[k]), c = Math.min((want - b) * FEEL.clay.dig, this.clay[k]);
      this.packed[k] -= b + c; this.trimClay(k);
      this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
      this.bucket += (a + b + c) * AREA;
      if (a + b + c > 0) this.bare(k);
    });
    this.awake = true;
  }
  // Soil leaves the bucket as falling parcels, so it is "in the air" until it lands.
  dump(x, z, r, volume) {
    const v = Math.min(volume, this.bucket);
    if (v <= 0) return 0;
    const n = 6; this.bucket -= v;
    for (let i = 0; i < n; i++) {
      const a = this.rand() * 6.2832, d = Math.sqrt(this.rand()) * r * 0.55;
      const px = Math.min((N - 2) * C, Math.max(C, x + Math.cos(a) * d));
      const pz = Math.min((N - 2) * C, Math.max(C, z + Math.sin(a) * d));
      this.parcels.push({ x: px, z: pz, y: this.heightAt(px, pz) + 3 + this.rand() * 1.5, vy: -1, vol: v / n });
    }
    return v;
  }
  // ---------- the excavator's bucket. A patch is a rectangle on the ground, `length` along its heading.
  patch(x, z, heading, length, width, fn) {
    const cos = Math.cos(heading), sin = Math.sin(heading), r = (length + width) / 2;
    const i0 = Math.max(0, Math.floor((x - r) / C)), i1 = Math.min(N - 1, Math.ceil((x + r) / C));
    const j0 = Math.max(0, Math.floor((z - r) / C)), j1 = Math.min(N - 1, Math.ceil((z + r) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * C - x, dz = j * C - z;
      if (Math.abs(dx * cos + dz * sin) <= length / 2 && Math.abs(dz * cos - dx * sin) <= width / 2) fn(j * N + i);
    }
  }
  highest(x, z, heading, length, width) { let top = -Infinity; this.patch(x, z, heading, length, width, k => { top = Math.max(top, this.ground[k]); }); return top; }
  // Take up to `volume` of the soil above `floor` in a patch. Clay comes up slower.
  scoopUp(x, z, heading, length, width, floor, volume) {
    let above = 0;
    this.patch(x, z, heading, length, width, k => { above += Math.max(0, Math.min(this.ground[k] - floor, this.loose[k] + this.packed[k])) * AREA; });
    if (above <= 0 || volume <= 0) return;
    const share = Math.min(1, volume / above);
    this.patch(x, z, heading, length, width, k => {
      const want = (this.ground[k] - floor) * share;
      if (want <= 0) return;
      const l = Math.min(want, this.loose[k]), d = Math.min(want - l, this.packed[k] - this.clay[k]), c = Math.min((want - l - d) * FEEL.clay.dig, this.clay[k]);
      if (l + d + c <= 0) return;
      this.loose[k] -= l; this.packed[k] -= d + c; this.trimClay(k);
      this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
      this.scoop += (l + d + c) * AREA; this.bare(k); this.awake = true;
    });
  }
  // Tip up to `volume` out at a point. It falls from there.
  tipOut(x, y, z, volume) {
    const v = Math.min(volume, this.scoop), keep = q => Math.min((N - 2) * C, Math.max(C, q)), n = 4;
    if (v <= 0) return;
    this.scoop -= v;
    for (let i = 0; i < n; i++) this.parcels.push({ x: keep(x + this.rand() - 0.5), z: keep(z + this.rand() - 0.5), y: y + this.rand() * 0.4, vy: 0, vol: v / n });
  }
  // ---------- blade: a level edge that takes the soil above it as it moves forward
  // Change its size. Lift it first, so that it is empty.
  fitBlade({ width, height, fill, spillGap }) {
    Object.assign(this.blade, { width, height, fill, spillGap, capacity: width * height * height * fill, cast: 0 }); // cast: end that all spill goes to, -1 left, 1 right, 0 both
  }
  lowerBlade(x, z, heading, edge) { Object.assign(this.blade, { down: true, x, z, heading, edge, travel: 0, back: 0 }); }
  liftBlade() { this.blade.down = false; this.leaveLoad(); }
  // Set the load down in front as the wedge it was, `ahead` metres from the edge.
  leaveLoad(ahead = 0) {
    const b = this.blade;
    if (b.load <= 0) return;
    const base = this.loadLength(), rows = Math.ceil(base / C), cols = Math.ceil(b.width / C), load = b.load;
    b.load = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { // rows get thinner away from the blade
      this.heap(ahead + (r + 1) * C, ((c + 0.5) / cols - 0.5) * b.width, load * (2 * (rows - r) - 1) / (rows * rows * cols));
    }
  }
  // How far the load reaches in front of the blade.
  loadLength() { const b = this.blade; return Math.max(C * 1.5, 2 * b.fill * b.height * Math.sqrt(b.load / b.capacity)); }
  // Put soil on the ground at a point given in the blade's own directions.
  heap(ahead, side, volume) {
    const b = this.blade, cos = Math.cos(b.heading), sin = Math.sin(b.heading);
    this.place(b.x + cos * ahead - sin * side, b.z + sin * ahead + cos * side, volume);
  }
  // Add loose soil at a point. It is shared between the four nearest columns, so which side of a column
  // the point falls on makes no difference. Off the map, it lands on the border. The caller must have
  // taken the volume from somewhere.
  place(px, pz, volume) {
    const x = Math.min(N - 1, Math.max(0, px / C)), i = Math.min(N - 2, Math.floor(x)), u = x - i;
    const z = Math.min(N - 1, Math.max(0, pz / C)), j = Math.min(N - 2, Math.floor(z)), v = z - j;
    const k = j * N + i, d = volume / AREA;
    const add = (n, h) => { if (h > 0) { this.loose[n] += h; this.ground[n] += h; this.bare(n); } };
    add(k, d * (1 - u) * (1 - v)); add(k + 1, d * u * (1 - v)); add(k + N, d * (1 - u) * v); add(k + N + 1, d * u * v);
    this.awake = true;
  }
  // Press a patch of ground under a track: up to `depth` metres of loose soil turn to packed, and a share
  // of that squeezes out past the nearer side. Volume is kept: packing makes soil firm, not smaller.
  tamp(x, z, heading, length, width, depth, squeeze, mark) {
    const cos = Math.cos(heading), sin = Math.sin(heading), r = (length + width) / 2;
    const i0 = Math.max(0, Math.floor((x - r) / C)), i1 = Math.min(N - 1, Math.ceil((x + r) / C));
    const j0 = Math.max(0, Math.floor((z - r) / C)), j1 = Math.min(N - 1, Math.ceil((z + r) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * C - x, dz = j * C - z, ahead = dx * cos + dz * sin, side = dz * cos - dx * sin, k = j * N + i;
      if (ahead <= -length / 2 || ahead > length / 2 || side <= -width / 2 || side > width / 2 || !this.loose[k]) continue;
      const take = Math.min(this.loose[k], depth), out = take * squeeze;
      this.loose[k] -= take; this.packed[k] += take - out;
      this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
      this.tread[k] = Math.min(255, this.tread[k] + mark);
      const past = (side < 0 ? -1 : 1) * (width / 2 + C);
      this.place(x + cos * ahead - sin * past, z + sin * ahead + cos * past, out * AREA);
    }
  }
  // Move to a new pose, in steps shorter than a cell so that a fast blade skips nothing.
  moveBlade(x, z, heading, edge) {
    const b = this.blade, from = { ...b };
    const far = Math.hypot(x - b.x, z - b.z) + Math.abs(heading - b.heading) * b.width / 2;
    const steps = Math.max(1, Math.ceil(far / (C / 2)));
    for (let n = 1; n <= steps; n++) {
      const t = n / steps, px = b.x, pz = b.z;
      b.x = from.x + (x - from.x) * t; b.z = from.z + (z - from.z) * t;
      b.heading = from.heading + (heading - from.heading) * t; b.edge = from.edge + (edge - from.edge) * t;
      const forward = (b.x - px) * Math.cos(b.heading) + (b.z - pz) * Math.sin(b.heading);
      if (forward < -1e-4) { // reversing: the blade drags clear, and past a few centimetres the pile stays behind
        b.travel = 0; b.back -= forward;
        if (b.down && b.back > FEEL.blade.letGo) this.leaveLoad(b.back);
      } else if (b.down && far > 0) {
        if (forward > 1e-4) b.back = 0;
        b.travel = Math.max(0, b.travel + forward);
        this.cut();
      }
    }
  }
  // Visit the columns across the blade's width that lie between two distances ahead of its edge.
  acrossBlade(near, far, fn) {
    const b = this.blade, cos = Math.cos(b.heading), sin = Math.sin(b.heading), half = b.width / 2;
    const r = half + Math.max(Math.abs(near), Math.abs(far));
    const i0 = Math.max(0, Math.floor((b.x - r) / C)), i1 = Math.min(N - 1, Math.ceil((b.x + r) / C));
    const j0 = Math.max(0, Math.floor((b.z - r) / C)), j1 = Math.min(N - 1, Math.ceil((b.z + r) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * C - b.x, dz = j * C - b.z, ahead = dx * cos + dz * sin, side = dz * cos - dx * sin;
      if (ahead > near && ahead <= far && side > -half && side <= half) fn(j * N + i);
    }
  }
  cut() {
    const b = this.blade;
    // Keep clearing a strip just behind the edge, or loose soil ahead slides through before the
    // blade reaches it. The strip never reaches back past where the blade was lowered.
    this.acrossBlade(-Math.min(C * 1.5, b.travel), 0, k => {
      const want = this.ground[k] - b.edge;
      if (want <= 0 || this.standing && this.rock[k] + this.packed[k] - b.edge > FEEL.blade.bank) return;
      const l = Math.min(want, this.loose[k]), p = Math.min(want - l, this.packed[k]);
      if (l + p <= 0) return; // bare rock
      this.loose[k] -= l; this.packed[k] -= p; this.trimClay(k);
      this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
      this.bare(k); this.awake = true;
      b.load += (l + p) * AREA;
    });
    const over = b.load - b.capacity;
    if (over > 0) { b.load = b.capacity; for (const s of b.cast ? [b.cast] : [-1, 1]) this.heap(0, s * (b.width / 2 + b.spillGap), b.cast ? over : over / 2); }
  }

  // The load rests on the ground in front of the blade. Where that ground is lower than the edge, soil falls
  // until it is level: hollows fill as the blade passes, and over a drop the whole load goes.
  spill() {
    const b = this.blade, base = this.loadLength();
    const gaps = []; let sum = 0;
    this.acrossBlade(0, base, k => {
      const gap = b.edge - this.ground[k];
      if (gap > 0.005) { const v = gap * 0.3 * AREA; gaps.push({ k, gap, v }); sum += v; }
    });
    if (!sum) return;
    const total = Math.min(sum, b.load, FEEL.blade.fallRate * DT), deep = [];
    let falling = 0;
    b.load -= total; this.awake = true;
    for (const { k, gap, v } of gaps) {
      const part = v * total / sum;
      if (gap > 0.5) { deep.push(k); falling += part; continue; }
      this.loose[k] += part / AREA; this.ground[k] += part / AREA; this.bare(k);
    }
    // A long way down, it travels through the air as parcels.
    if (falling > 0) for (let n = 0; n < 4; n++) {
      const k = deep[Math.floor(this.rand() * deep.length)], keep = v => Math.min((N - 2) * C, Math.max(C, v));
      const x = keep((k % N + this.rand() - 0.5) * C), z = keep((Math.floor(k / N) + this.rand() - 0.5) * C);
      this.parcels.push({ x, z, y: b.edge + this.rand() * 0.4, vy: 0, vol: falling / 4 });
    }
  }

  runMachines() {
    for (const m of this.machines) { this.swallow(m); this.carry(m); }
    for (const o of this.silos) if (o.open) this.release(o);
  }
  // Open or shut the silo gates. A gate shuts itself once its silo is empty.
  gate(open = !this.silos.some(o => o.open)) { for (const o of this.silos) o.open = open && o.held > 0; }
  release(o) {
    const { x, z, l, w, bottom } = o.silo;
    if (this.heightAt(x, z) > bottom - 0.3) return; // heaped up to the gate
    const v = Math.min(o.held, FEEL.silo.rate * DT);
    o.held -= v; if (o.held <= 0) o.open = false;
    for (let n = 0; n < 4; n++) this.parcels.push({ x: x + (this.rand() - 0.5) * l * 0.5, z: z + (this.rand() - 0.5) * w * 0.7, y: bottom - this.rand() * 0.2, vy: -1, vol: v / 4 });
  }
  // Soil on the grate, or on a blade above it, falls into the hopper until that is full.
  swallow(m) {
    const g = m.belt.grate, b = this.blade;
    let room = FEEL.belt.hopper - m.held;
    if (room <= 0) return;
    if (b.down && b.load > 0) {
      let all = 0, over = 0;
      this.acrossBlade(0, this.loadLength(), k => { all++; if (onGrate(g, k % N * C, Math.floor(k / N) * C)) over++; });
      if (over) { const v = Math.min(b.load, room, FEEL.blade.fallRate * DT * over / all); b.load -= v; m.held += v; room -= v; }
    }
    for (let j = Math.ceil((g.z - g.w / 2) / C); j * C <= g.z + g.w / 2; j++) for (let i = Math.ceil((g.x - g.l / 2) / C); i * C <= g.x + g.l / 2; i++) {
      const k = j * N + i, want = Math.min(this.ground[k] - g.y, room / AREA);
      if (want < 1e-9) continue;
      const l = Math.min(this.loose[k], want), p = Math.min(this.packed[k], want - l);
      if (l + p <= 0) continue;
      this.loose[k] -= l; this.packed[k] -= p; this.trimClay(k); this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
      this.bare(k); this.awake = true;
      m.held += (l + p) * AREA; room -= (l + p) * AREA;
    }
  }
  // Move the belt. Every SLOT metres the last load drops off and a new one gets on. It stops if the silo there is full, or if soil has piled up to its end.
  carry(m) {
    const [x, y, z] = m.belt.path[m.belt.path.length - 1];
    const into = this.silos.find(o => inSilo(o.silo, x, z));
    m.stuck = into ? into.held + m.slots[m.slots.length - 1] > into.silo.capacity : this.heightAt(x, z) > y - 0.5;
    if (m.stuck) return;
    m.phase += FEEL.belt.speed * DT / SLOT;
    if (m.phase < 1) return;
    m.phase -= 1;
    const out = m.slots.pop(), on = Math.min(m.held, FEEL.belt.rate * SLOT / FEEL.belt.speed);
    m.held -= on; m.slots.unshift(on);
    if (into) into.held += out;
    else if (out > 0) for (let n = 0; n < 4; n++) this.parcels.push({ x: x + (this.rand() - 0.5) * 0.9, z: z + (this.rand() - 0.5) * 0.9, y: y - this.rand() * 0.3, vy: 0, vol: out / 4 });
  }

  pour(x, z, r, depth) {
    let added = 0;
    this.brush(x, z, r, (k, w) => { this.water[k] += depth * w; added += depth * w * AREA; });
    this.waterStart += added; // new water enters the books
    return added;
  }
  runSprings() {
    for (const p of this.springs) if (p.left > 0) {
      const v = Math.min(p.left, p.rate * DT);
      p.left = Math.max(0, p.left - this.pour(p.x, p.z, p.r, v / (Math.PI * p.r * p.r / 2))); // the brush averages half its depth
      if (p.left < 1e-3) p.left = 0;
    }
  }
  heightAt(x, z) {
    const i = Math.min(N - 1, Math.max(0, Math.round(x / C))), j = Math.min(N - 1, Math.max(0, Math.round(z / C)));
    return this.ground[j * N + i];
  }

  firmAt(x, z) { // heightAt without the loose soil
    const k = Math.min(N - 1, Math.max(0, Math.round(z / C))) * N + Math.min(N - 1, Math.max(0, Math.round(x / C)));
    return this.rock[k] + this.packed[k];
  }
  // Like heightAt, but sloping smoothly between columns.
  surfaceAt(x, z) {
    const g = this.ground, u = Math.min(N - 1, Math.max(0, x / C)), v = Math.min(N - 1, Math.max(0, z / C));
    const i = Math.min(N - 2, Math.floor(u)), j = Math.min(N - 2, Math.floor(v)), a = u - i, b = v - j, k = j * N + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + N] * (1 - a) + g[k + N + 1] * a) * b;
  }

  fall() {
    let keep = 0;
    for (const p of this.parcels) {
      p.vy -= G * DT; p.y += p.vy * DT;
      if (p.y > this.heightAt(p.x, p.z)) { this.parcels[keep++] = p; continue; }
      const ci = Math.round(p.x / C), cj = Math.round(p.z / C), d = p.vol / AREA / 9;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const k = (cj + b) * N + ci + a;
        this.loose[k] += d; this.ground[k] += d; this.bare(k);
      }
      this.awake = true;
    }
    this.parcels.length = keep;
  }
  // Compare one pair of columns and move soil downhill if the step is too steep.
  slip(a, b, len) {
    const g = this.ground;
    let d = g[a] - g[b];
    if (d < 0) { const t = a; a = b; b = t; d = -d; }
    if (d <= this.looseTan * len + 1e-4) return 0;
    return this.slide(a, b, len, d);
  }
  // The rare half of slip(), kept apart so that the common half stays small enough for V8 to inline.
  slide(a, b, len, d) {
    const g = this.ground;
    let lim = this.looseTan * len;
    if (this.tread[a] > 64) { // pressed by tracks: holds a steeper slope
      lim = Math.max(lim, FIRM_TAN * len);
      if (d <= lim + 1e-4) return 0;
    }
    let m = Math.min(this.loose[a], (d - lim) * this.slumpRate);
    this.loose[a] -= m;
    if (this.loose[a] < 1e-9 && !this.standing) {
      const over = d - m * 2 - PACKED_TAN * len;
      if (over > 0) { const c = Math.min(this.packed[a], over * PACKED_RATE); this.packed[a] -= c; this.trimClay(a); m += c; }
    }
    if (m < 1e-7) { this.loose[a] += m; return 0; }
    this.loose[b] += m; g[a] -= m; g[b] += m;
    this.turf[a] = 0; this.turf[b] = 0;
    if (m > 1e-3) { // sliding soil wears marks away: 5 cm of it hides them
      const wear = m * 5100;
      this.tread[a] = Math.max(0, this.tread[a] - wear); this.tread[b] = Math.max(0, this.tread[b] - wear);
    }
    return m;
  }
  slump(flip) {
    let moved = 0; const D = C * Math.SQRT2;
    for (let n = 0; n < N; n++) {
      const j = flip ? N - 1 - n : n;
      for (let o = 0; o < N; o++) {
        const i = flip ? N - 1 - o : o, k = j * N + i;
        if (i < N - 1) moved += this.slip(k, k + 1, C);
        if (j < N - 1) {
          moved += this.slip(k, k + N, C);
          if (i < N - 1) moved += this.slip(k, k + N + 1, D);
          if (i > 0) moved += this.slip(k, k + N - 1, D);
        }
      }
    }
    return moved;
  }
  // "Virtual pipes": neighbours exchange water in proportion to the difference in surface height.
  flow() {
    const { ground: g, water: w, fx, fy } = this, a = DT * G * C, damp = this.tune.waterDamp;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, h = g[k] + w[k];
      if (i < N - 1) { const e = k + 1; fx[k] = w[k] + w[e] > 0 ? fx[k] * damp + a * (h - g[e] - w[e]) : 0; }
      if (j < N - 1) { const e = k + N; fy[k] = w[k] + w[e] > 0 ? fy[k] * damp + a * (h - g[e] - w[e]) : 0; }
    }
    // A cell cannot give away more water than it holds.
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const l = i ? fx[k - 1] : 0, u = j ? fy[k - N] : 0;
      const out = (Math.max(0, fx[k]) + Math.max(0, fy[k]) + Math.max(0, -l) + Math.max(0, -u)) * DT;
      const has = w[k] * AREA;
      if (out > has) {
        const s = has / out;
        if (fx[k] > 0) fx[k] *= s; if (fy[k] > 0) fy[k] *= s;
        if (l < 0) fx[k - 1] *= s; if (u < 0) fy[k - N] *= s;
      }
    }
    const q = DT / AREA;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (i < N - 1 && fx[k]) { const d = fx[k] * q; w[k] -= d; w[k + 1] += d; }
      if (j < N - 1 && fy[k]) { const d = fy[k] * q; w[k] -= d; w[k + N] += d; }
    }
    for (let k = 0; k < N * N; k++) if (w[k] < 0) { this.waterStart -= w[k] * AREA; w[k] = 0; } // rounding only, about 1e-18
  }
  step() {
    this.ticks++;
    if (this.blade.down && this.blade.load > 0) this.spill();
    if (this.machines.length || this.silos.length) this.runMachines();
    if (this.parcels.length) this.fall();
    if (this.awake) this.awake = this.slump(this.ticks & 1) > 1e-5;
    if (this.springs.length) this.runSprings();
    this.flow();
  }

  // Everything a later tick depends on, so replaying after load() gives the same world.
  save() {
    const c = {}; for (const k of SAVED_LAYERS) c[k] = this[k].slice();
    for (const k of SAVED_VALUES) c[k] = this[k];
    c.seam = this.seam; c.gems = this.gems; c.standing = this.standing; // never change while playing, so they are shared
    c.parcels = this.parcels.map(p => ({ ...p }));
    c.blade = { ...this.blade }; c.springs = this.springs.map(p => ({ ...p })); c.structures = this.structures;
    c.machines = this.machines.map(m => ({ ...m, slots: m.slots.slice() })); c.silos = this.silos.map(o => ({ ...o }));
    return c;
  }
  load(c) {
    for (const k of SAVED_LAYERS) this[k].set(c[k]);
    for (const k of SAVED_VALUES) this[k] = c[k];
    this.seam = c.seam; this.gems = c.gems; this.standing = c.standing;
    this.parcels = c.parcels.map(p => ({ ...p }));
    this.blade = { ...c.blade }; this.springs = c.springs.map(p => ({ ...p })); this.structures = c.structures;
    this.silos = c.silos.map(o => ({ ...o }));
    this.machines = c.machines.map(m => ({ ...m, slots: m.slots.slice() }));
  }
}

export function flat(height = 4, rock = 1) {
  const s = new Sim(); s.rock.fill(rock); s.packed.fill(height - rock); s.turf.fill(1);
  return s.open();
}
// A pond on a hill, a pit below, and a ditch between them that stops just short of the water.
export const POND = { x: 19, z: 20, r: 7.5, level: 6.5 }, PIT = { x: 44, z: 42, r: 9 };
export function yard() {
  const s = new Sim(), smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const L = Math.hypot(PIT.x - POND.x, PIT.z - POND.z), ux = (PIT.x - POND.x) / L, uz = (PIT.z - POND.z) / L;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * C, z = j * C, k = j * N + i;
    const bumps = 0.22 * Math.sin(x * 0.31 + 1) * Math.cos(z * 0.27) + 0.12 * Math.sin(x * 0.7 + z * 0.55);
    let h = 4 + bumps;
    const rp = Math.hypot(x - POND.x, z - POND.z), rq = Math.hypot(x - PIT.x, z - PIT.z);
    h += (7.1 - h) * smooth((17 - rp) / 6);
    h -= 3 * smooth((POND.r + 1 - rp) / 4.5);
    h -= 2.7 * smooth((PIT.r + 1 - rq) / 4);
    const t = (x - POND.x) * ux + (z - POND.z) * uz, off = Math.abs((x - POND.x) * uz - (z - POND.z) * ux);
    if (t > 11.2 && t < L - 4) h = Math.min(h, 4.3 - (t - 11.2) * 0.06 + Math.max(0, off - 0.9) * 1.3);
    s.rock[k] = 0.9 + 0.35 * Math.sin(x * 0.18) * Math.sin(z * 0.21 + 2);
    s.packed[k] = Math.max(0, h - s.rock[k]);
    s.turf[k] = t > 10.6 && t < L && off < 2.4 || rq < PIT.r - 0.5 ? 0 : 1;
    if (rp < POND.r + 2) s.water[k] = Math.max(0, POND.level - h);
    const pile = 2.6 - Math.hypot(x - 47, z - 21) * 0.62;
    if (pile > 0) { s.loose[k] = pile; s.turf[k] = 0; }
  }
  return s.open();
}

const cells = N, cellSize = C, cellArea = AREA, tick = DT;
export { cells as N, cellSize as C, cellArea as AREA, tick as DT };
