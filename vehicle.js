// The dozer: a Rapier rigid body on two tracks. No rendering, no DOM.
// The soil is not a Rapier collider. Points along each track read the ground height from the sim and
// push back like stiff springs, so the ground can change every tick at no cost.
import RAPIER from '@dimforge/rapier3d-compat';
import { N, C, DT } from './sim.js';
import { FEEL } from './feel.js';
import { deckUnder, deckCorners, strips } from './structures.js';

export const loadPhysics = () => RAPIER.init();

const W = (N - 1) * C, G = 9.81, UP = { x: 0, y: 1, z: 0 };
const POINTS = 5;       // per track
const SINK = 0.03;      // metres the springs give under the dozer's own weight
const BOUNCE = 0.6;     // damping ratio of those springs
const WALL = 1;         // invisible walls this far inside the map edge
const STEP = FEEL.blade.bank;      // ground this far above a point on the dozer is a wall beside it, not a slope to climb
const MAX_DENT = 0.3;   // cap on spring travel, so a sudden bank cannot launch the dozer

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const rotate = (q, v) => {
  const t = cross(q, v), u = cross(q, t);
  return { x: v.x + 2 * (q.w * t.x + u.x), y: v.y + 2 * (q.w * t.y + u.y), z: v.z + 2 * (q.w * t.z + u.z) };
};

export class Dozer {
  constructor(sim, at = FEEL.dozer.start) {
    this.sim = sim;
    this.tune = { ...FEEL.dozer };
    this.world = new RAPIER.World({ x: 0, y: -G, z: 0 });
    this.world.timestep = DT;
    const { length, gauge, trackWidth, ride, mass } = this.tune;
    for (const [x, z, hx, hz] of [[WALL - 1, W / 2, 1, W], [W - WALL + 1, W / 2, 1, W], [W / 2, WALL - 1, W, 1], [W / 2, W - WALL + 1, W, 1]])
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 100, hz).setTranslation(x, 0, z).setFriction(0));
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(length / 2, ride * 0.7, (gauge + trackWidth) / 2).setMass(mass).setFriction(0), body);
    this.handle = body.handle;
    this.feet = [];
    for (const z of [-gauge / 2, gauge / 2]) for (let i = 0; i < POINTS; i++) this.feet.push({ x: (i / (POINTS - 1) - 0.5) * length * 0.92, y: -ride, z });
    // Corners of the roof, hood and rear. They only rub, and only matter once it has rolled over.
    this.hull = [];
    for (const [x, y, z] of [[-0.97, 1.67, 0.7], [0.27, 1.67, 0.7], [1.45, 1, 0.55], [-1.37, 0.7, 0.6]]) for (const side of [-1, 1]) this.hull.push({ x, y, z: z * side, rubs: true });
    this.solids = []; this.builtFor = null; // colliders for the sim's structures, and the list they came from
    this.bladeId = 'straight';
    this.side = 1;   // which way the angled blade throws: 1 right, -1 left
    this.place(at);
  }
  get body() { return this.world.getRigidBody(this.handle); }

  // Make the structures solid. The tracks do not use these: they only stop the hull.
  raise() {
    if (this.builtFor === this.sim.structures) return;
    for (const h of this.solids) this.world.removeCollider(this.world.getCollider(h), false);
    this.builtFor = this.sim.structures;
    this.solids = this.builtFor.flatMap(p => p.kind === 'post'
      ? [RAPIER.ColliderDesc.cuboid(p.long / 2, (p.top - p.bottom) / 2, p.size / 2).setTranslation(p.x, (p.top + p.bottom) / 2, p.z)]
      : strips(p).map(d => RAPIER.ColliderDesc.convexHull(new Float32Array(deckCorners(d).flat()))))
      .map(shape => this.world.createCollider(shape.setFriction(0)).handle);
  }
  // Height the ground, or a deck in reach of height y, offers at a point.
  footing(x, z, y) { return Math.max(this.sim.surfaceAt(x, z), deckUnder(this.sim.structures, x, z, y)?.top ?? -Infinity); }

  // Put the dozer down somewhere, standing still, with the blade up and empty. Give y to land on a deck near that height.
  place({ x, z, heading, y = -Infinity }) {
    this.raise();
    let top = -Infinity; // clear the highest ground under it
    for (const f of this.feet) top = Math.max(top, this.footing(x + f.x * Math.cos(heading) - f.z * Math.sin(heading), z + f.x * Math.sin(heading) + f.z * Math.cos(heading), y));
    const b = this.body;
    b.setTranslation({ x, y: top + this.tune.ride, z }, true);
    b.setRotation({ x: 0, y: Math.sin(-heading / 2), z: 0, w: Math.cos(heading / 2) }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.heading = heading;
    this.lift = this.tune.bladeUp; // cutting edge above the bottom of the tracks, metres. fit() raises it too
    this.creep = 0;                // metres rolled since the parking brake took hold
    this.hold = 0;                 // height the edge keeps while the blade is down
    this.fit(this.bladeId);
  }
  // Fit a blade by its name in FEEL.blades. Whatever the old one carried is left in front.
  fit(id) {
    this.sim.liftBlade(); this.bladeId = id; this.sim.fitBlade(this.spec);
    this.slant = this.spec.angle * this.side; // current angle against the dozer, radians
    this.lift = this.tune.bladeUp;
    this.moveBlade(0);
  }
  get spec() { return FEEL.blades[this.bladeId]; }
  swing() { if (this.spec.angle) this.side = -this.side; }

  // Back on its tracks where it is, facing the same way. The load drops, as when the blade lifts.
  flip() {
    const p = this.pose(), edge = WALL + this.tune.length / 2 + 0.1;
    this.place({ x: clamp(p.x, edge, W - edge), z: clamp(p.z, edge, W - edge), heading: p.heading, y: p.y });
  }
  tipped() { return this.up().y < 0.4; }

  forward() { return rotate(this.body.rotation(), { x: 1, y: 0, z: 0 }); }
  up() { return rotate(this.body.rotation(), UP); }
  speed() { return dot(this.body.linvel(), this.forward()); }
  pose() { const p = this.body.translation(); return { x: p.x, y: p.y, z: p.z, heading: this.heading, rotation: { ...this.body.rotation() } }; }
  trackHeight() { return this.body.translation().y + rotate(this.body.rotation(), { x: 0, y: -this.tune.ride, z: 0 }).y; }

  // One tick. drive: 1 forward, -1 back. turn: 1 left, -1 right. blade: 1 up, -1 down.
  step({ drive, turn, blade }) {
    this.raise(); // the player may have placed or removed something
    this.push(drive, turn);
    this.world.step();
    this.moveBlade(blade);
  }

  // Way out of a wall a point has gone into: a level direction and how far, or null if it is not in one.
  // Ground that is high all round is not a wall: that is a hard landing, and the springs deal with it.
  outOfWall(x, z, y, height) {
    if (height(x, z) - y < STEP) return null;
    for (let d = C / 2; d <= 1; d += C / 2) for (let a = 0; a < 16; a++) {
      const ux = Math.cos(a * Math.PI / 8), uz = Math.sin(a * Math.PI / 8);
      if (height(x + ux * d, z + uz * d) - y < STEP) return { x: ux, z: uz, d };
    }
    return null;
  }

  push(drive, turn) {
    const b = this.body, t = this.tune, q = b.rotation(), at = b.translation(), lin = b.linvel(), ang = b.angvel();
    const weight = t.mass * G, share = weight / this.feet.length, spring = share / SINK;
    const damping = 2 * BOUNCE * t.mass * Math.sqrt(G / SINK) / this.feet.length;
    const fwd = this.forward(), idle = drive === 0;
    b.resetForces(true); b.resetTorques(true);
    this.onDeck = false;
    const surface = (x, z) => this.sim.surfaceAt(x, z), firm = (x, z) => this.sim.firmAt(x, z);
    const shove = (p, r, out) => { // level, at the height of the centre, so a wall turns the dozer but does not tip it
      const v = lin.x * out.x + lin.z * out.z + ang.y * (r.z * out.x - r.x * out.z), f = Math.max(0, spring * out.d - damping * v);
      b.addForceAtPoint({ x: out.x * f, y: 0, z: out.z * f }, { x: p.x, y: at.y, z: p.z }, true);
    };
    if (this.sim.standing) for (const side of [-0.5, 0.5]) { // where walls stand, the blade cannot cut a tall one, so it stops there
      const r = rotate(q, { x: this.spec.ahead, y: this.lift - t.ride, z: side * this.spec.width * 0.9 }), p = { x: at.x + r.x, y: at.y + r.y, z: at.z + r.z };
      const out = this.outOfWall(p.x, p.z, p.y, firm);
      if (out) shove(p, r, out);
    }
    // Parked, pull back toward where it stopped. Resisting speed alone would let it creep down slopes.
    const rolling = dot(lin, fwd);
    if (!idle) this.creep = 0; else if (this.creep !== 0 || Math.abs(rolling) < 0.1) this.creep = clamp(this.creep + rolling * DT, -0.1, 0.1);
    for (const foot of [...this.feet, ...this.hull]) {
      const r = rotate(q, foot), p = { x: at.x + r.x, y: at.y + r.y, z: at.z + r.z };
      const ground = this.sim.surfaceAt(p.x, p.z), held = deckUnder(this.sim.structures, p.x, p.z, p.y), deck = held && held.top > ground;
      const dent = Math.min(MAX_DENT, (deck ? held.top : ground) - p.y);
      if (dent <= 0) continue;
      const out = !deck && this.outOfWall(p.x, p.z, p.y, surface);
      if (out) { shove(p, r, out); continue; }
      if (deck && !foot.rubs) this.onDeck = true;
      const n = deck ? held.deck.normal : this.normal(p.x, p.z), spin = cross(ang, r);
      const v = { x: lin.x + spin.x, y: lin.y + spin.y, z: lin.z + spin.z };
      const press = Math.max(0, spring * dent * n.y - damping * dot(v, n));
      // Grip: the track tries to move at the asked speed and turn rate, up to what friction allows.
      const across = dot(fwd, n);
      let along = { x: fwd.x - n.x * across, y: fwd.y - n.y * across, z: fwd.z - n.z * across };
      const l = Math.hypot(along.x, along.y, along.z) || 1; along = { x: along.x / l, y: along.y / l, z: along.z / l };
      const side = cross(along, n), want = cross({ x: 0, y: turn * t.turnRate, z: 0 }, r);
      const load = Math.min(2, press / weight);
      let f = foot.rubs ? -dot(v, along) * t.engine * load : (drive * t.speed + dot(want, along) - dot(v, along) - this.creep * 2) * (idle ? t.brake : t.engine) * load;
      let s = ((foot.rubs ? 0 : dot(want, side)) - dot(v, side)) * t.sideGrip * load;
      const grip = t.friction * press, asked = Math.hypot(f, s);
      if (asked > grip) { f *= grip / asked; s *= grip / asked; }
      // Packing goes by distance rolled, so a slow pass and a fast one do the same.
      const rolled = Math.hypot(dot(v, along), dot(v, side)) * DT;
      if (!foot.rubs && !deck && rolled > 1e-5) this.sim.tamp(p.x, p.z, this.heading, t.length * 0.92 / (POINTS - 1), t.trackWidth, t.packing * rolled * load * this.feet.length, t.squeeze, Math.ceil(rolled * 200));
      b.addForceAtPoint({
        x: n.x * press + along.x * f + side.x * s, y: n.y * press + along.y * f + side.y * s, z: n.z * press + along.z * f + side.z * s,
      }, p, true);
    }
    // A game assist, not physics: past about 45 degrees of tilt, lean back toward level so it rarely rolls over.
    const up = this.up(), tilt = Math.max(0, 0.7 - up.y);
    if (tilt > 0) {
      const a = cross(up, UP), l = Math.hypot(a.x, a.y, a.z) || 1, k = t.antiTip * tilt / l, c = t.antiTip / 30;
      b.addTorque({ x: a.x * k - ang.x * c, y: 0, z: a.z * k - ang.z * c }, true);
    }
    // Soil on the blade pushes back in proportion to its volume. It only resists, so it fades out at a standstill.
    const drag = t.loadDrag * this.spec.drag * this.sim.blade.load * clamp(dot(lin, fwd) / 0.2, 0, 1);
    if (drag > 0) b.addForce({ x: -fwd.x * drag, y: -fwd.y * drag, z: -fwd.z * drag }, true);
  }
  normal(x, z) {
    const s = this.sim, dx = (s.surfaceAt(x + C, z) - s.surfaceAt(x - C, z)) / (2 * C), dz = (s.surfaceAt(x, z + C) - s.surfaceAt(x, z - C)) / (2 * C);
    const l = Math.hypot(dx, 1, dz);
    return { x: -dx / l, y: 1 / l, z: -dz / l };
  }

  // Up, the blade rides with the dozer. Down, it holds its height above sea level instead, as grade control
  // does on a real machine. Otherwise every dip the dozer enters drives the blade deeper.
  moveBlade(lever) {
    const t = this.tune, sim = this.sim, q = this.body.rotation(), at = this.body.translation(), f = this.forward();
    const turned = Math.atan2(f.z, f.x) - this.heading;
    this.heading += Math.atan2(Math.sin(turned), Math.cos(turned)); // never jumps by a full turn
    const r = rotate(q, { x: this.spec.ahead, y: -t.ride, z: 0 }), x = at.x + r.x, z = at.z + r.z, base = at.y + r.y;
    const move = lever * t.bladeRate * DT, turnBy = FEEL.blade.swingRate * DT;
    this.slant += clamp(this.spec.angle * this.side - this.slant, -turnBy, turnBy);
    sim.blade.cast = Math.sign(this.slant);
    const heading = this.heading + this.slant;
    if (sim.blade.down) {
      this.hold = clamp(this.hold + move, base + (this.onDeck ? 0.02 : this.spec.deep), base + t.bladeCarry);
      this.lift = this.hold - base;
      if (lever > 0 && this.lift >= t.bladeCarry - 1e-9) sim.liftBlade();
    } else {
      this.lift = clamp(this.lift + move, t.bladeCarry, t.bladeUp);
      if (lever < 0 && this.lift <= t.bladeCarry) { this.hold = base + this.lift; sim.lowerBlade(x, z, heading, this.hold); }
    }
    sim.moveBlade(x, z, heading, base + this.lift);
  }

  save() { return { world: this.world.takeSnapshot(), heading: this.heading, lift: this.lift, hold: this.hold, creep: this.creep, bladeId: this.bladeId, side: this.side, slant: this.slant, solids: this.solids, builtFor: this.builtFor, onDeck: this.onDeck }; }
  // Load the sim first: the blade itself is part of the sim.
  load(c) {
    this.world.free(); this.world = RAPIER.World.restoreSnapshot(c.world); this.world.timestep = DT;
    this.heading = c.heading; this.lift = c.lift; this.hold = c.hold; this.creep = c.creep;
    this.bladeId = c.bladeId; this.side = c.side; this.slant = c.slant;
    this.solids = c.solids; this.builtFor = c.builtFor; this.onDeck = c.onDeck; // the snapshot holds their colliders
  }
}
