// The excavator: a tracked machine that swings a bucket on an arm. No rendering, no DOM.
// Point and dig: the bucket goes to where the player points and the arm works out its own joints.
import { N, C, DT } from './sim.js';
import { FEEL } from './feel.js';
import { Vehicle, clamp } from './vehicle.js';
import { rotate, undo } from './vector.js';

const W = (N - 1) * C;
const HULL = [[0.6, 1.9, 1], [-1.6, 1.3, 1.1]]; // cab roof and counterweight
const ROOM = 1.3;     // metres the middle of the bucket keeps from the sides of a truck, unless it is above them
const OVER = 0.35;    // metres above a truck that it passes over
const STEP_UP = 0.8;  // tallest face the bucket sweeps into while digging. It climbs over anything higher
const PATIENCE = 6;   // seconds it tries to reach the spot to dump at, before it dumps where it is

// Angles above level, in radians, that put the bucket's tip r metres out and y up from the centre of mass.
// Null if the arm cannot reach.
export function solveArm(r, y) {
  const { boom, stick, foot, wrist } = FEEL.excavator, dx = r - foot.x, dy = y + wrist - foot.y, d = Math.hypot(dx, dy);
  if (d > boom + stick || d < boom - stick) return null;
  const up = Math.atan2(dy, dx) + Math.acos(clamp((boom * boom + d * d - stick * stick) / (2 * boom * d), -1, 1));
  return { boom: up, stick: Math.atan2(dy - Math.sin(up) * boom, dx - Math.cos(up) * boom) };
}

export class Excavator extends Vehicle {
  constructor(sim, at) {
    super(sim, FEEL.excavator, HULL);
    this.place(at);
  }
  // Put down with the bucket empty, in front.
  place(at) {
    if (this.arm) { const p = this.tip(); this.sim.scoop.tip(p.x, p.y, p.z, this.sim.scoop.load); }
    super.place(at);
    this.arm = { swing: 0, r: 5.5, y: 0.8, curl: 0 }; // where the tip is, from the centre of mass. swing: 0 ahead, to the right is positive. curl: 0 level, 1 tipped out
    this.job = 'rest';    // or 'dig', 'carry', 'dump'
    this.aim = null;      // the last place pointed at
    this.held = false;    // whether the player was holding, last tick
    this.spent = false;   // this hold was cut short by emptying the bucket. It digs again after letting go
    this.spot = null;     // where to dump
    this.waited = 0;      // ticks spent getting to the spot
    this.tipping = false; // soil is coming out
  }
  get full() { return this.sim.scoop.load > this.tune.capacity - 1e-3; }

  pointAt(swing, r, y) {
    const at = this.body.translation(), v = rotate(this.body.rotation(), { x: Math.cos(swing) * r, y, z: Math.sin(swing) * r });
    return { x: at.x + v.x, y: at.y + v.y, z: at.z + v.z };
  }
  tip() { return this.pointAt(this.arm.swing, this.arm.r, this.arm.y); }
  // Swing and reach that put the bucket over a place, as near as the arm gets at the height it is at.
  toward({ x, z }) {
    const at = this.body.translation(), y = this.sim.heightAt(x, z);
    const v = rotate(undo(this.body.rotation()), { x: x - at.x, y: y - at.y, z: z - at.z });
    const over = this.sim.bed.top(x, z, ROOM), far = Math.min(this.span(clamp(v.y, -4, 3)), over > -Infinity ? this.span(over + OVER - at.y) : Infinity);
    return { swing: Math.atan2(v.z, v.x), r: clamp(Math.hypot(v.x, v.z), this.tune.near, far) };
  }
  // The place it would really dig, when pointed at one.
  nearest(aim) { const { swing, r } = this.toward(this.sim.bed.mouth(aim.x, aim.z) ?? aim), p = this.pointAt(swing, r, 0); return { x: clamp(p.x, 1, W - 1), z: clamp(p.z, 1, W - 1) }; }
  // Furthest reach with the tip at a height.
  span(y) { const { boom, stick, foot, wrist } = this.tune, l = boom + stick - 0.05, dy = y + wrist - foot.y; return foot.x + Math.sqrt(Math.max(0, l * l - dy * dy)); }

  // The arm stays as it is, with whatever is in the bucket.
  lifted() { this.aim = null; this.job = 'rest'; this.spot = null; }
  // aim: { x, z } the player points at, or null. dig: held down.
  work({ aim = null, dig = false }) {
    this.decide(aim, dig);
    this.moveArm();
  }

  // Hold to dig. Letting go keeps the load, wherever that is: only empty() drops it.
  decide(aim, dig) {
    if (aim) this.aim = this.sim.bed.mouth(aim.x, aim.z) ?? { x: clamp(aim.x, 1, W - 1), z: clamp(aim.z, 1, W - 1) }; // at a truck, it lines up with the bed
    this.held = dig;
    if (!dig) this.spent = false;
    const loaded = this.sim.scoop.load > 0;
    if (this.job === 'dump' && loaded) return;
    this.job = dig && this.aim && !this.spent && !this.full && this.sim.bed.top(this.aim.x, this.aim.z, ROOM) === -Infinity ? 'dig' : loaded ? 'carry' : 'rest';
  }
  // Drop the whole load where the player is pointing now. False if there is none.
  empty() {
    if (this.sim.scoop.load <= 0) return false;
    if (this.job !== 'dump') { this.job = 'dump'; this.spot = this.aim ?? this.tip(); this.waited = 0; this.spent = this.held; }
    return true;
  }

  moveArm() {
    const { sim, tune: t, arm, job } = this, { length, width } = t.bucket, digging = job === 'dig';
    const tip = this.tip(), under = sim.heightAt(tip.x, tip.z), inGround = digging && tip.y < under + 0.15;
    const goal = job === 'dump' ? this.spot : this.aim, want = goal ? this.toward(goal) : arm;
    const around = Math.atan2(Math.sin(want.swing - arm.swing), Math.cos(want.swing - arm.swing)), off = Math.hypot(around * arm.r, want.r - arm.r);

    // Sideways, unless the ground there is too high: then it goes up first.
    const next = { swing: arm.swing + clamp(around, -t.swingRate * DT, t.swingRate * DT), r: arm.r + clamp(want.r - arm.r, -t.reachRate * DT, t.reachRate * DT) };
    const to = this.pointAt(next.swing, next.r, arm.y), high = Math.max(sim.highest(to.x, to.z, this.facing(next.swing), length, width), sim.bed.top(to.x, to.z, ROOM));
    const atSpot = digging && off < 0.4, blocked = !atSpot && high > tip.y + (inGround ? STEP_UP : -0.1);
    if (!blocked) Object.assign(arm, next);
    else if (under > tip.y + 1 && !digging) arm.r = Math.max(t.near, arm.r - t.reachRate * DT); // inside a wall: fold in

    // Up and down.
    const end = this.pointAt(want.swing, want.r, arm.y), there = sim.heightAt(end.x, end.z);
    const truck = Math.max(sim.bed.top(tip.x, tip.z, ROOM), sim.bed.top(end.x, end.z, ROOM)); // if there is one under it, or where it is going
    const level = blocked ? high + OVER : !digging ? Math.max(there + t.clear, under + t.clear, truck + OVER) : atSpot ? tip.y - 1 : inGround ? tip.y : there + 0.3;
    const lean = Math.max(0.3, this.up().y), rise = t.liftRate * DT;
    if (goal || blocked) arm.y += clamp((level - tip.y) / lean, -rise, rise);
    this.fitArm();

    if (digging) this.bite(lean, rise);
    if (job === 'dump' && (off < 0.5 && tip.y > under + 0.4 && tip.y > truck || ++this.waited > PATIENCE / DT)) { const p = this.tip(); sim.scoop.tip(p.x, p.y, p.z, t.dumpRate * DT); this.tipping = true; } else this.tipping = false;
    arm.curl += ((this.tipping ? 1 : digging ? 0.35 : 0) - arm.curl) * 0.15;
  }
  // Take the soil the bucket has gone into. What is left holds the bucket up.
  bite(lean, rise) {
    const { sim, tune: t, arm } = this, { length, width } = t.bucket, tip = this.tip();
    sim.scoop.dig(tip.x, tip.z, this.facing(arm.swing), length, width, tip.y, Math.min(t.digRate * DT, t.capacity - sim.scoop.load));
    const left = sim.heightAt(tip.x, tip.z) - tip.y;
    if (left > 0) { arm.y += Math.min(left / lean, rise * 2); this.fitArm(); }
  }
  facing(swing) { return this.heading + swing; }
  // Keep the tip where the arm can put it.
  fitArm() {
    const { arm, tune: t } = this, l = t.boom + t.stick - 0.05, up = t.foot.y - t.wrist;
    const room = Math.sqrt(Math.max(0, l * l - (t.near - t.foot.x) ** 2));
    arm.y = clamp(arm.y, up - room, up + room);
    arm.r = clamp(arm.r, t.near, this.span(arm.y));
  }

  save() { return { ...super.save(), arm: { ...this.arm }, job: this.job, aim: this.aim, held: this.held, spent: this.spent, spot: this.spot, waited: this.waited, tipping: this.tipping }; }
  load({ arm, job, aim, held, spent, spot, waited, tipping, ...rest }) { super.load(rest); Object.assign(this, { arm: { ...arm }, job, aim, held, spent, spot, waited, tipping }); }
}
