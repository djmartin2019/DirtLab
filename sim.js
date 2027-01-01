// The world: the ground, with water, tools and machinery on it, moving one tick at a time.
// No rendering, no DOM: runs the same in a page or in Node.
import { FEEL } from './feel.js';
import { Ground, N, C, AREA, DT } from './ground.js';
import { Water } from './water.js';
import { Blade } from './blade.js';
import { Scoop } from './scoop.js';
import { Bed } from './bed.js';
import { Conveyor, Silo } from './plant.js';

export { N, C, AREA, DT, LOOSE_TAN } from './ground.js';

const G = 9.81;
const SAVED_VALUES = ['bucket', 'soilStart', 'seed', 'ticks'];

export class Sim extends Ground {
  constructor() {
    super();
    this.water = new Water(this);
    this.blade = new Blade(this);  // the dozer's
    this.scoop = new Scoop(this);  // the excavator's bucket
    this.bed = new Bed(this);      // the dump truck's
    this.bucket = 0;      // m3 taken by the Dig tool
    this.parcels = [];    // soil in the air: {x,y,z,vx,vz,vy,vol}
    this.structures = []; // every piece, from structures.js. Change with install(), build() and demolish()
    this.machines = [];   // a Conveyor for each belt among them
    this.silos = [];      // a Silo for each silo
    this.ticks = 0;
    this.sliding = 0;     // m3 that slid in the last tick, for the sound. Nothing here depends on it, so it is not saved
    this.seed = 1;
    this.tune = {};
    for (const k in FEEL.sim) this.setTune(k, FEEL.sim[k]);
  }
  // Change a feel setting while running. Settings are not part of save(), so undo keeps them.
  setTune(name, value) {
    if (!(name in FEEL.sim) || !Number.isFinite(value)) throw new Error(`bad setting ${name}: ${value}`);
    this.tune[name] = value;
    if (name === 'slumpRate') this.slumpRate = value;
    if (name === 'reposeDeg') this.looseTan = Math.tan(value * Math.PI / 180);
    if (name === 'waterDamp') this.water.damp = value;
    if (name === 'hoseRate' || name === 'drainRate') this.water[name] = value;
    this.awake = true; // resting soil may no longer be stable
  }
  rand() { // seeded, so runs are repeatable
    let t = (this.seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ---------- the books. Every place that holds soil is a term in soil().
  // Call open() after building a scene: these totals are what every later tick must match.
  open() {
    this.refresh();
    this.soilStart = this.soil().total;
    this.water.expected = this.water.volume();
    return this;
  }
  soil() {
    const ground = this.groundVolume(), { bucket } = this, scoop = this.scoop.load, blade = this.blade.load, bed = this.bed.load;
    let air = 0, machines = 0;
    for (const p of this.parcels) air += p.vol;
    for (const m of this.plant()) machines += m.volume();
    return { ground, bucket, scoop, air, blade, bed, machines, total: ground + bucket + scoop + air + blade + bed + machines };
  }
  soilDrift() { return this.soil().total - this.soilStart; }
  waterDrift() { return this.water.drift(); }

  // ---------- structures and machinery
  plant() { return [...this.machines, ...this.silos]; }
  // The working parts, empty, for the pieces in a list, in the same order.
  equip(pieces) {
    this.machines = [...this.machines, ...pieces.filter(p => p.kind === 'belt').map(p => new Conveyor(this, p))];
    this.silos = [...this.silos, ...pieces.filter(p => p.kind === 'silo').map(p => new Silo(this, p))];
    for (const { kind, x, y, z, r, off, group } of pieces) {
      if (kind === 'hose') this.water.springs.push({ x, z, r, left: Infinity, off, group });
      if (kind === 'drain') this.water.drains.push({ x, y, z, r, group });
    }
  }
  // Replace the structures. Call it on a new Sim, while its machines are empty.
  install(structures) {
    this.structures = structures; this.machines = []; this.silos = []; this.water.springs = []; this.water.drains = [];
    this.equip(structures);
  }
  // Add a placed piece's parts while running. They share a group number, so that demolish() can find them.
  build(pieces) {
    const group = 1 + this.structures.reduce((n, p) => Math.max(n, p.group ?? 0), 0), parts = pieces.map(p => ({ ...p, group }));
    this.structures = [...this.structures, ...parts];
    this.equip(parts);
    return group;
  }
  // Take a placed piece away. Soil inside it falls out where it was.
  demolish(group) {
    for (const m of this.plant()) if (m.piece.group === group) m.scatter();
    this.structures = this.structures.filter(p => p.group !== group);
    this.machines = this.machines.filter(m => m.piece.group !== group); this.silos = this.silos.filter(o => o.piece.group !== group);
    for (const list of ['springs', 'drains']) this.water[list] = this.water[list].filter(p => p.group !== group);
  }
  // Put a placed piece somewhere else, as the parts plan() gives for it there. It keeps what is in it. Soil on a conveyor goes back to its hopper.
  move(group, pieces) {
    const parts = pieces.map(p => ({ ...p, group })), now = kind => parts.find(p => p.kind === kind);
    const swap = (list, kind, make) => list.map(m => m.piece.group === group ? make(now(kind), m) : m);
    this.machines = swap(this.machines, 'belt', (p, m) => Object.assign(new Conveyor(this, p), { held: m.volume() }));
    this.silos = swap(this.silos, 'silo', (p, m) => Object.assign(new Silo(this, p), { held: m.held, open: m.open }));
    for (const [list, kind] of [['springs', 'hose'], ['drains', 'drain']]) for (const p of this.water[list]) if (p.group === group) this.water.move(p, now(kind).x, now(kind).z, now(kind).y);
    const at = this.structures.findIndex(p => p.group === group), rest = this.structures.filter(p => p.group !== group);
    this.structures = [...rest.slice(0, at), ...parts, ...rest.slice(at)]; // in the same order as its working parts
  }
  // Open or shut one silo of this.silos.
  gate(silo, open = !silo.open) { silo.gate(open); }
  // Turn a hose on or off: one of water.springs.
  tap(spring, on = !!spring.off) { spring.off = !on; }

  // ---------- the Dig and Dump tools
  dig(x, z, r, depth) {
    this.brush(x, z, r, (k, w) => {
      let want = depth * w;
      const a = Math.min(want, this.loose[k]); want -= a;
      const b = Math.min(want, this.packed[k] - this.clay[k]), c = Math.min((want - b) * FEEL.clay.dig, this.clay[k]);
      this.take(k, a, b + c);
      this.bucket += (a + b + c) * AREA;
    });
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

  // ---------- soil in the air
  drop(x, y, z, vol) { if (vol > 0) this.parcels.push({ x, y, z, vy: 0, vol }); }
  fall() {
    const list = this.parcels; this.parcels = []; // what spills from the bed joins them, and falls from the next tick on
    let keep = 0;
    for (const p of list) {
      const before = p.y; p.vy -= G * DT; p.y += p.vy * DT;
      if (this.bed.catch(p, before)) { p.caught = true; continue; }
      if (p.y > this.heightAt(p.x, p.z)) { list[keep++] = p; continue; }
      const ci = Math.round(p.x / C), cj = Math.round(p.z / C), d = p.vol / AREA / 9;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const k = (cj + b) * N + ci + a;
        this.loose[k] += d; this.ground[k] += d; this.bare(k);
      }
      this.awake = true;
    }
    list.length = keep; this.parcels = [...list, ...this.parcels];
  }

  step() {
    this.ticks++;
    this.blade.step(); this.bed.step();
    for (const m of this.machines) m.step();
    for (const o of this.silos) o.step();
    if (this.parcels.length) this.fall();
    this.sliding = 0;
    if (this.awake) { const slid = this.slump(this.ticks & 1); this.awake = slid > 1e-5; this.sliding = slid * AREA; }
    this.water.step();
  }

  // Everything a later tick depends on, so replaying after load() gives the same world.
  save() {
    const c = { land: this.saveGround(), water: this.water.save(), blade: this.blade.save(), scoop: this.scoop.load, bed: this.bed.save(), structures: this.structures };
    for (const k of SAVED_VALUES) c[k] = this[k];
    c.parcels = this.parcels.map(p => ({ ...p }));
    c.machines = this.machines.map(m => m.save()); c.silos = this.silos.map(o => o.save());
    return c;
  }
  load(c) {
    this.loadGround(c.land); this.water.load(c.water); this.blade.restore(c.blade); this.scoop.load = c.scoop; this.bed.restore(c.bed); this.structures = c.structures;
    for (const k of SAVED_VALUES) this[k] = c[k];
    this.parcels = c.parcels.map(p => ({ ...p }));
    this.machines = c.machines.map(m => Conveyor.load(this, m)); this.silos = c.silos.map(o => Silo.load(this, o));
  }
}

export function flat(height = 4, rock = 1) {
  const s = new Sim(); s.rock.fill(rock); s.packed.fill(height - rock); s.turf.fill(1);
  return s.open();
}
