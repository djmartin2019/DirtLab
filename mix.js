// What there is to hear, and how loud it is at each zoom. Only reads the simulation. No DOM, no sound: src/sound.js makes the noises.
import { N, AREA } from './sim.js';
import { FEEL } from './feel.js';

const { bench, follow } = FEEL.camera, feel = FEEL.sound;
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const upTo = (v, half) => 1 - Math.exp(-Math.max(0, v) / half); // 0 to 1, however large v gets

// 0 on the bench, 1 on the job.
export const closeness = dist => ease(Math.log(bench.dist / dist) / Math.log(bench.dist / follow.dist));
// Volumes of the two sides of the mix. clear: 0 to 1, how much of the high sounds of the work carry this far.
export function mixAt(dist) {
  const c = closeness(dist);
  return { park: 1 + (feel.parkOnJob - 1) * ease(c), work: feel.workFromBench + (1 - feel.workFromBench) * c ** 1.4, clear: c };
}

// Listens to the world. Call listen() once a frame. Every level is 0 to 1.
export class Ears {
  constructor(sim, machines) { this.sim = sim; this.machines = machines; this.forget(); }
  // A different world has been put in place: whatever changed made no noise.
  forget() {
    this.ticks = this.sim.ticks; this.parcels = new Set(this.sim.parcels); this.load = this.sim.scoop.load; this.bucket = this.sim.bucket; this.bed = this.sim.bed.load;
    this.was = {}; this.heard = { soil: 0, water: 0, landed: [] }; this.turn = 0; this.running = 0;
    for (const id in this.machines) { this.was[id] = this.posture(this.machines[id]); this.heard[id] = { effort: 0, roll: 0, rams: 0, speed: 0 }; }
  }
  // Everything on a machine that hydraulics move, each in units of its top speed.
  posture(m) {
    const t = m.tune;
    if (m === this.machines.truck) return { heading: m.heading, joints: [this.sim.bed.tilt / t.bed.raise] };
    return { heading: m.heading, joints: m.arm ? [m.arm.swing / t.swingRate, m.arm.r / t.reachRate, m.arm.y / t.liftRate, m.arm.curl / 4] : [(this.sim.blade.down ? m.hold : m.lift) / t.bladeRate, m.slant / FEEL.blade.swingRate] };
  }
  listen(seconds) {
    const { sim, heard } = this, gone = sim.ticks - this.ticks;
    if (gone < 0 || gone > 12) { this.forget(); return this.heard; }
    if (!gone || !(seconds > 0)) { heard.landed = []; return heard; }
    this.ticks = sim.ticks;
    const near = (now, to) => now + (to - now) * (1 - Math.exp(-seconds / (to > now ? 0.06 : 0.25))); // quick to start, slower to fade

    const now = new Set(sim.parcels); heard.landed = []; let fell = 0;
    for (const p of this.parcels) if (!now.has(p)) { heard.landed.push(p); fell += p.vol; }
    this.parcels = now;

    let moving = 0; // m3 per second that blades, buckets and spades push about
    for (const id in this.machines) {
      const m = this.machines[id], h = heard[id], a = this.was[id], b = this.was[id] = this.posture(m), speed = m.speed();
      const spin = m.tune.turnRate ? Math.abs(b.heading - a.heading) / seconds / m.tune.turnRate : 0, roll = Math.min(1, Math.abs(speed) / m.tune.speed + spin * 0.6); // wheels only turn it by rolling
      const rams = Math.min(1, b.joints.reduce((s, q, i) => s + Math.abs(q - a.joints[i]), 0) / seconds);
      const carried = m === this.machines.dozer ? sim.blade.load / sim.blade.capacity : m === this.machines.truck ? sim.bed.load / m.tune.bed.capacity : 0, strain = m.arm ? (m.job === 'dig' ? 0.35 : 0) : carried * Math.min(1, roll * 4) * 0.55;
      if (carried && m === this.machines.dozer) moving += sim.blade.load * Math.max(0, speed);
      h.speed = speed; h.roll = near(h.roll, roll < 0.02 ? 0 : roll); h.rams = near(h.rams, rams < 0.03 ? 0 : rams);
      h.effort = near(h.effort, Math.min(1, roll * 0.45 + strain + h.rams * 0.3));
    }
    moving += Math.max(0, sim.scoop.load - this.load) / seconds; this.load = sim.scoop.load;
    moving += Math.max(0, sim.bucket - this.bucket) / seconds; this.bucket = sim.bucket; // dug by hand
    moving += Math.max(0, this.bed - sim.bed.load) / seconds; this.bed = sim.bed.load; // sliding out of the truck
    const soil = upTo(fell / seconds, 6) + upTo(sim.sliding / seconds * gone, 25) + upTo(moving, 7);
    heard.soil = near(heard.soil, soil < 0.01 ? 0 : Math.min(1, soil));

    if (this.turn++ % 4 === 0) { // adding up every column is slow enough to do less often
      const { fx, fy } = sim.water; let flux = 0;
      for (let k = 0; k < N * N; k++) flux += Math.abs(fx[k]) + Math.abs(fy[k]);
      this.running = flux < 1 ? 0 : upTo(flux - 1, 150);
    }
    heard.water = near(heard.water, this.running);
    return heard;
  }
}
