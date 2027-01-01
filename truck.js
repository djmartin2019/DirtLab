// The dump truck: four wheels, and it steers with the front two. No rendering, no DOM.
import { DT } from './sim.js';
import { FEEL } from './feel.js';
import { Vehicle, clamp } from './vehicle.js';

const HULL = [[2.4, 2.45, 1.2], [-2.9, 1.9, 1.25], [0, -0.6, 0.6]]; // lip over the cab, back of the bed, and belly

export class Truck extends Vehicle {
  constructor(sim, at) {
    super(sim, FEEL.truck, HULL);
    this.place(at);
  }
  // Put down empty. What was in the bed is left behind where it was.
  place(at) {
    this.sim.bed.scatter(); this.sim.bed.tilt = 0;
    super.place(at);
    this.steer = 0; // angle of the front wheels, radians. Left is positive
    this.carry();
  }
  // Tell the soil where the bed is.
  carry() { this.sim.bed.move(this.body.translation(), this.body.rotation()); }
  // Each tyre is flat where it meets the ground, so it has three points in a row.
  contacts() {
    const { wheelbase, gauge, ride, flat } = this.tune;
    return [-1, 1].flatMap(end => [-1, 1].flatMap(side => [-1, 0, 1].map(i => ({ x: end * wheelbase / 2 + i * flat / 3, y: -ride, z: side * gauge / 2 }))));
  }
  get patch() { return { length: this.tune.flat / 3, width: this.tune.trackWidth }; }
  // The back wheels do not steer, so it turns about them, and only while it rolls.
  get pivot() { return -this.tune.wheelbase / 2; }
  yaw() { return this.speed() * Math.tan(this.steer) / this.tune.wheelbase; }

  // The body itself keeps its weight, so the springs and the saved world do not change with the load.
  get heft() { return 1 + this.tune.heavy * this.sim.bed.load / this.tune.bed.capacity; }

  // It drives like any other, but turning only swings its front wheels: yaw() does the rest.
  roll(drive, turn) {
    const t = this.tune, by = t.steerRate * DT;
    this.steer += clamp(turn * t.lock - this.steer, -by, by);
    super.roll(drive, turn);
  }
  // tip: raise the bed, or else it comes down.
  work({ tip = false }) { this.sim.bed.tip(tip); this.carry(); }

  save() { return { ...super.save(), steer: this.steer }; }
  load({ steer, ...rest }) { super.load(rest); this.steer = steer; }
}
