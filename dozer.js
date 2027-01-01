// The dozer: a tracked machine that pushes a blade. No rendering, no DOM.
import { DT } from './sim.js';
import { FEEL } from './feel.js';
import { TrackedMachine, clamp } from './tracked.js';
import { rotate } from './vector.js';

const HULL = [[-0.97, 1.67, 0.7], [0.27, 1.67, 0.7], [1.45, 1, 0.55], [-1.37, 0.7, 0.6]]; // roof, hood and rear

export class Dozer extends TrackedMachine {
  constructor(sim, at = FEEL.dozer.start) {
    super(sim, FEEL.dozer, HULL);
    this.bladeId = 'straight';
    this.side = 1;   // which way the angled blade throws: 1 right, -1 left
    this.place(at);
  }
  // Put down with the blade up and empty.
  place(at) {
    super.place(at);
    this.lift = this.tune.bladeUp; // cutting edge above the bottom of the tracks, metres. fit() raises it too
    this.hold = 0;                 // height the edge keeps while the blade is down
    this.fit(this.bladeId);
  }
  // Fit a blade by its name in FEEL.blades. Whatever the old one carried is left in front.
  fit(id) {
    this.sim.blade.lift(); this.bladeId = id; this.sim.blade.fit(this.spec);
    this.slant = this.spec.angle * this.side; // current angle against the dozer, radians
    this.lift = this.tune.bladeUp;
    this.moveBlade(0);
  }
  get spec() { return FEEL.blades[this.bladeId]; }
  swing() { if (this.spec.angle) this.side = -this.side; }

  // Soil on the blade pushes back in proportion to its volume.
  drag() { return this.tune.loadDrag * this.spec.drag * this.sim.blade.load; }
  // Where walls stand, the blade cannot cut a tall one, so it stops there.
  probes() {
    if (!this.sim.standing) return [];
    const firm = (x, z) => this.sim.firmAt(x, z);
    return [-0.5, 0.5].map(side => [{ x: this.spec.ahead, y: this.lift - this.tune.ride, z: side * this.spec.width * 0.9 }, firm]);
  }

  // One tick. drive and turn as in roll(). blade: 1 up, -1 down.
  step({ drive = 0, turn = 0, blade = 0 }) {
    this.roll(drive, turn);
    this.moveBlade(blade);
  }

  // Up, the blade rides with the dozer. Down, it holds its height above sea level instead, as grade control
  // does on a real machine. Otherwise every dip the dozer enters drives the blade deeper.
  moveBlade(lever) {
    const t = this.tune, sim = this.sim, q = this.body.rotation(), at = this.body.translation();
    const r = rotate(q, { x: this.spec.ahead, y: -t.ride, z: 0 }), x = at.x + r.x, z = at.z + r.z, base = at.y + r.y;
    const move = lever * t.bladeRate * DT, turnBy = FEEL.blade.swingRate * DT;
    this.slant += clamp(this.spec.angle * this.side - this.slant, -turnBy, turnBy);
    sim.blade.cast = Math.sign(this.slant);
    const heading = this.heading + this.slant;
    if (sim.blade.down) {
      this.hold = clamp(this.hold + move, base + (this.onDeck ? 0.02 : this.spec.deep), base + t.bladeCarry);
      this.lift = this.hold - base;
      if (lever > 0 && this.lift >= t.bladeCarry - 1e-9) sim.blade.lift();
    } else {
      this.lift = clamp(this.lift + move, t.bladeCarry, t.bladeUp);
      if (lever < 0 && this.lift <= t.bladeCarry) { this.hold = base + this.lift; sim.blade.lower(x, z, heading, this.hold); }
    }
    sim.blade.moveTo(x, z, heading, base + this.lift);
  }

  save() { return { ...super.save(), lift: this.lift, hold: this.hold, bladeId: this.bladeId, side: this.side, slant: this.slant }; }
  // Load the sim first: the blade itself is part of the sim.
  load(c) { super.load(c); this.lift = c.lift; this.hold = c.hold; this.bladeId = c.bladeId; this.side = c.side; this.slant = c.slant; }
}
