// Machinery that runs by itself and holds soil: conveyors and silos. structures.js describes their shape,
// as a `belt` or `silo` piece, and these are the working parts.
import { N, C, AREA, DT } from './ground.js';
import { FEEL } from './feel.js';
import { onGrate, inSilo, beltPoint } from './structures.js';

const SLOT = 0.5;         // metres of conveyor per load

export class Conveyor {
  constructor(sim, belt) {
    this.sim = sim; this.belt = belt;
    this.held = 0;        // m3 in the hopper
    this.slots = Array(Math.round(belt.length / SLOT)).fill(0); // m3 on each stretch of belt
    this.phase = 0;
    this.stuck = false;
  }
  get piece() { return this.belt; }
  volume() { let v = this.held; for (const s of this.slots) v += s; return v; }
  step() { this.swallow(); this.carry(); }
  // Soil on the grate, or on a blade above it, falls into the hopper until that is full.
  swallow() {
    const { sim } = this, g = this.belt.grate, { blade } = sim;
    let room = FEEL.belt.hopper - this.held;
    if (room <= 0) return;
    if (blade.down && blade.load > 0) {
      let all = 0, over = 0;
      blade.across(0, blade.loadLength(), k => { all++; if (onGrate(g, k % N * C, Math.floor(k / N) * C)) over++; });
      if (over) { const v = Math.min(blade.load, room, FEEL.blade.fallRate * DT * over / all); blade.load -= v; this.held += v; room -= v; }
    }
    for (let j = Math.ceil((g.z - g.w / 2) / C); j * C <= g.z + g.w / 2; j++) for (let i = Math.ceil((g.x - g.l / 2) / C); i * C <= g.x + g.l / 2; i++) {
      const k = j * N + i, want = Math.min(sim.ground[k] - g.y, room / AREA);
      if (want < 1e-9) continue;
      const l = Math.min(sim.loose[k], want), p = Math.min(sim.packed[k], want - l);
      if (l + p <= 0) continue;
      sim.take(k, l, p);
      this.held += (l + p) * AREA; room -= (l + p) * AREA;
    }
  }
  // Move the belt. Every SLOT metres the last load drops off and a new one gets on. It stops if the silo there is full, or if soil has piled up to its end.
  carry() {
    const { sim } = this;
    const [x, y, z] = this.belt.path[this.belt.path.length - 1];
    const into = sim.silos.find(o => inSilo(o.silo, x, z));
    this.stuck = into ? into.held + this.slots[this.slots.length - 1] > into.silo.capacity : sim.heightAt(x, z) > y - 0.5;
    if (this.stuck) return;
    this.phase += FEEL.belt.speed * DT / SLOT;
    if (this.phase < 1) return;
    this.phase -= 1;
    const out = this.slots.pop(), on = Math.min(this.held, FEEL.belt.rate * SLOT / FEEL.belt.speed);
    this.held -= on; this.slots.unshift(on);
    if (into) into.held += out;
    else if (out > 0) for (let n = 0; n < 4; n++) sim.parcels.push({ x: x + (sim.rand() - 0.5) * 0.9, z: z + (sim.rand() - 0.5) * 0.9, y: y - sim.rand() * 0.3, vy: 0, vol: out / 4 });
  }
  // Drop everything where it is, because the conveyor is being taken away.
  scatter() {
    const { sim, belt: b, held, slots } = this;
    for (let n = 0; n < 6; n++) sim.drop(b.grate.x + (sim.rand() - 0.5) * 2, b.grate.y + 0.5 + sim.rand(), b.grate.z + (sim.rand() - 0.5) * 2, held / 6);
    slots.forEach((v, i) => { const p = beltPoint(b, (i + 0.5) * b.length / slots.length); sim.drop(p.x, p.y, p.z, v); });
  }
  save() { return { belt: this.belt, held: this.held, slots: this.slots.slice(), phase: this.phase, stuck: this.stuck }; }
  static load(sim, c) { return Object.assign(new Conveyor(sim, c.belt), { ...c, slots: c.slots.slice() }); }
}

export class Silo {
  constructor(sim, silo) {
    this.sim = sim; this.silo = silo;
    this.held = 0;        // m3
    this.open = false;    // the gate
  }
  get piece() { return this.silo; }
  volume() { return this.held; }
  // A gate only opens if there is something inside, and shuts itself once the silo is empty.
  gate(open) { this.open = open && this.held > 0; }
  step() { if (this.open) this.release(); }
  release() {
    const { sim } = this, { x, z, l, w, bottom } = this.silo;
    if (sim.heightAt(x, z) > bottom - 0.3) return; // heaped up to the gate
    const v = Math.min(this.held, FEEL.silo.rate * DT);
    this.held -= v; if (this.held <= 0) this.open = false;
    for (let n = 0; n < 4; n++) sim.parcels.push({ x: x + (sim.rand() - 0.5) * l * 0.5, z: z + (sim.rand() - 0.5) * w * 0.7, y: bottom - sim.rand() * 0.2, vy: -1, vol: v / 4 });
  }
  scatter() {
    const { sim, silo: o, held } = this;
    for (let n = 0; n < 60; n++) sim.drop(o.x + (sim.rand() - 0.5) * o.l * 0.8, o.bottom + sim.rand() * 1.5, o.z + (sim.rand() - 0.5) * o.w * 0.8, held / 60);
  }
  save() { return { silo: this.silo, held: this.held, open: this.open }; }
  static load(sim, c) { return Object.assign(new Silo(sim, c.silo), c); }
}
