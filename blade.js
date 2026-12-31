// The dozer's blade: a level edge that takes the soil above it as it moves forward, and carries it.
import { N, C, AREA, DT } from './ground.js';
import { FEEL } from './feel.js';

export class Blade {
  constructor(sim) {
    this.sim = sim;
    // x, z: centre of the cutting edge. heading: radians, 0 is +x. edge: height of the cutting edge.
    Object.assign(this, { down: false, x: 0, z: 0, heading: 0, edge: 0, load: 0, travel: 0, back: 0 });
    this.fit(FEEL.blades.straight);
  }
  // Change its size. Lift it first, so that it is empty.
  fit({ width, height, fill, spillGap }) {
    Object.assign(this, { width, height, fill, spillGap, capacity: width * height * height * fill, cast: 0 }); // cast: end that all spill goes to, -1 left, 1 right, 0 both
  }
  lower(x, z, heading, edge) { Object.assign(this, { down: true, x, z, heading, edge, travel: 0, back: 0 }); }
  lift() { this.down = false; this.leaveLoad(); }
  // Set the load down in front as the wedge it was, `ahead` metres from the edge.
  leaveLoad(ahead = 0) {
    if (this.load <= 0) return;
    const base = this.loadLength(), rows = Math.ceil(base / C), cols = Math.ceil(this.width / C), load = this.load;
    this.load = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { // rows get thinner away from the blade
      this.heap(ahead + (r + 1) * C, ((c + 0.5) / cols - 0.5) * this.width, load * (2 * (rows - r) - 1) / (rows * rows * cols));
    }
  }
  // How far the load reaches in front of the blade.
  loadLength() { return Math.max(C * 1.5, 2 * this.fill * this.height * Math.sqrt(this.load / this.capacity)); }
  // Put soil on the ground at a point given in the blade's own directions.
  heap(ahead, side, volume) {
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    this.sim.place(this.x + cos * ahead - sin * side, this.z + sin * ahead + cos * side, volume);
  }
  // Move to a new pose, in steps shorter than a cell so that a fast blade skips nothing.
  moveTo(x, z, heading, edge) {
    const from = { x: this.x, z: this.z, heading: this.heading, edge: this.edge };
    const far = Math.hypot(x - this.x, z - this.z) + Math.abs(heading - this.heading) * this.width / 2;
    const steps = Math.max(1, Math.ceil(far / (C / 2)));
    for (let n = 1; n <= steps; n++) {
      const t = n / steps, px = this.x, pz = this.z;
      this.x = from.x + (x - from.x) * t; this.z = from.z + (z - from.z) * t;
      this.heading = from.heading + (heading - from.heading) * t; this.edge = from.edge + (edge - from.edge) * t;
      const forward = (this.x - px) * Math.cos(this.heading) + (this.z - pz) * Math.sin(this.heading);
      if (forward < -1e-4) { // reversing: the blade drags clear, and past a few centimetres the pile stays behind
        this.travel = 0; this.back -= forward;
        if (this.down && this.back > FEEL.blade.letGo) this.leaveLoad(this.back);
      } else if (this.down && far > 0) {
        if (forward > 1e-4) this.back = 0;
        this.travel = Math.max(0, this.travel + forward);
        this.cut();
      }
    }
  }
  // Visit the columns across the blade's width that lie between two distances ahead of its edge.
  across(near, far, fn) {
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading), half = this.width / 2;
    const r = half + Math.max(Math.abs(near), Math.abs(far));
    const i0 = Math.max(0, Math.floor((this.x - r) / C)), i1 = Math.min(N - 1, Math.ceil((this.x + r) / C));
    const j0 = Math.max(0, Math.floor((this.z - r) / C)), j1 = Math.min(N - 1, Math.ceil((this.z + r) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * C - this.x, dz = j * C - this.z, ahead = dx * cos + dz * sin, side = dz * cos - dx * sin;
      if (ahead > near && ahead <= far && side > -half && side <= half) fn(j * N + i);
    }
  }
  cut() {
    const { sim } = this;
    // Keep clearing a strip just behind the edge, or loose soil ahead slides through before the
    // blade reaches it. The strip never reaches back past where the blade was lowered.
    this.across(-Math.min(C * 1.5, this.travel), 0, k => {
      const want = sim.ground[k] - this.edge;
      if (want <= 0 || sim.standing && sim.rock[k] + sim.packed[k] - this.edge > FEEL.blade.bank) return;
      const l = Math.min(want, sim.loose[k]), p = Math.min(want - l, sim.packed[k]);
      if (l + p <= 0) return; // bare rock
      sim.take(k, l, p);
      this.load += (l + p) * AREA;
    });
    const over = this.load - this.capacity;
    if (over > 0) { this.load = this.capacity; for (const s of this.cast ? [this.cast] : [-1, 1]) this.heap(0, s * (this.width / 2 + this.spillGap), this.cast ? over : over / 2); }
  }

  // The load rests on the ground in front of the blade. Where that ground is lower than the edge, soil falls
  // until it is level: hollows fill as the blade passes, and over a drop the whole load goes.
  spill() {
    const { sim } = this, base = this.loadLength();
    const gaps = []; let sum = 0;
    this.across(0, base, k => {
      const gap = this.edge - sim.ground[k];
      if (gap > 0.005) { const v = gap * 0.3 * AREA; gaps.push({ k, gap, v }); sum += v; }
    });
    if (!sum) return;
    const total = Math.min(sum, this.load, FEEL.blade.fallRate * DT), deep = [];
    let falling = 0;
    this.load -= total; sim.awake = true;
    for (const { k, gap, v } of gaps) {
      const part = v * total / sum;
      if (gap > 0.5) { deep.push(k); falling += part; continue; }
      sim.loose[k] += part / AREA; sim.ground[k] += part / AREA; sim.bare(k);
    }
    // A long way down, it travels through the air as parcels.
    if (falling > 0) for (let n = 0; n < 4; n++) {
      const k = deep[Math.floor(sim.rand() * deep.length)], keep = v => Math.min((N - 2) * C, Math.max(C, v));
      const x = keep((k % N + sim.rand() - 0.5) * C), z = keep((Math.floor(k / N) + sim.rand() - 0.5) * C);
      sim.parcels.push({ x, z, y: this.edge + sim.rand() * 0.4, vy: 0, vol: falling / 4 });
    }
  }
  step() { if (this.down && this.load > 0) this.spill(); }

  save() { const { sim, ...state } = this; return state; }
  restore(c) { Object.assign(this, c); }
}
