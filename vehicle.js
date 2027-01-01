// Anything that drives: a Rapier rigid body on two tracks, or on whatever contacts() says. All driving is here. No rendering, no DOM.
// The soil is not a Rapier collider. Points along each track read the ground height from the sim and
// push back like stiff springs, so the ground can change every tick at no cost.
import RAPIER from '@dimforge/rapier3d-compat';
import { N, C, DT } from './sim.js';
import { FEEL } from './feel.js';
import { deckUnder, deckAt, deckCorners, strips } from './structures.js';
import { dot, cross, rotate, undo, intoBox } from './vector.js';

export const loadPhysics = () => RAPIER.init();

const W = (N - 1) * C, G = 9.81, UP = { x: 0, y: 1, z: 0 };
const POINTS = 5;       // per track
const SINK = 0.03;      // metres the springs give under the dozer's own weight
const BOUNCE = 0.6;     // damping ratio of those springs
const WALL = 1;         // invisible walls this far inside the map edge
const STEP = FEEL.blade.bank;      // ground this far above a point on the dozer is a wall beside it, not a slope to climb
const MAX_DENT = 0.3;   // cap on spring travel, so a sudden bank cannot launch the dozer

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A machine extends this with its tool. It passes its entry in FEEL and the corners of its upper body, and calls
// place() itself once it is ready. Overrides: work, place, drag, probes, save, load. One on wheels also overrides contacts, patch, pivot, yaw, and roll
// to turn its wheels. One that carries soil overrides heft.
export class Vehicle {
  constructor(sim, tune, corners) {
    this.sim = sim;
    this.tune = { ...tune };
    this.others = []; // other machines on the map, to bump into
    this.aloft = null; // while the player's hand has it: { x, z, heading } it is going to, and down: it has been let go
    this.world = new RAPIER.World({ x: 0, y: -G, z: 0 });
    this.world.timestep = DT;
    const { length, gauge, trackWidth, ride, mass } = tune;
    for (const [x, z, hx, hz] of [[WALL - 1, W / 2, 1, W], [W - WALL + 1, W / 2, 1, W], [W / 2, WALL - 1, W, 1], [W / 2, W - WALL + 1, W, 1]])
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 100, hz).setTranslation(x, 0, z).setFriction(0));
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(length / 2, ride * 0.7, (gauge + trackWidth) / 2).setMass(mass).setFriction(0), body);
    this.handle = body.handle;
    this.feet = this.contacts();
    // Corners of the upper body. They only rub, and only matter once it has rolled over.
    this.hull = corners.flatMap(([x, y, z]) => [-1, 1].map(side => ({ x, y, z: z * side, rubs: true })));
    this.solids = []; this.builtFor = null; // colliders for the sim's structures, and the list they came from
  }
  get girth() { return this.tune.length * 0.55; } // metres from its centre that other machines keep out of
  // Where it stands on the ground: points below the centre of mass. patch: the ground each one presses on.
  contacts() {
    const { length, gauge, ride } = this.tune;
    return [-gauge / 2, gauge / 2].flatMap(z => Array.from({ length: POINTS }, (_, i) => ({ x: (i / (POINTS - 1) - 0.5) * length * 0.92, y: -ride, z })));
  }
  get patch() { return { length: this.tune.length * 0.92 / (POINTS - 1), width: this.tune.trackWidth }; }
  get pivot() { return 0; }                          // it turns about this point, metres ahead of its centre
  yaw(turn) { return turn * this.tune.turnRate; }    // radians per second it tries to turn at, to the left
  get heft() { return 1; }                           // its weight with what it carries, over its weight empty
  // For a tool to override.
  work(keys) {}           // one tick of the tool, after driving. keys: whatever step() was given
  lifted() {}             // the player's hand has just picked it up
  drag() { return 0; }    // N, pushing back while it drives forward
  probes() { return []; } // points on the tool that walls stop: [[local point, height(x, z) of what stops it]]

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

  // Put it down somewhere, standing still. Give y to land on a deck near that height.
  place({ x, z, heading, y = -Infinity }) {
    this.raise(); this.aloft = null;
    this.hang(x, this.under(x, z, heading, y).top + this.tune.ride, z, heading);
    this.readHeading();
  }
  // The highest and lowest footing it would have somewhere, level.
  under(x, z, heading, y) {
    const c = Math.cos(heading), s = Math.sin(heading), all = this.feet.map(f => this.footing(x + f.x * c - f.z * s, z + f.x * s + f.z * c, y));
    return { top: Math.max(...all), low: Math.min(...all) };
  }
  // Put the body exactly here, level and still.
  hang(x, y, z, heading) {
    const b = this.body;
    b.setTranslation({ x, y, z }, true);
    b.setRotation({ x: 0, y: Math.sin(-heading / 2), z: 0, w: Math.cos(heading / 2) }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.heading = heading;
    this.creep = 0;                // metres rolled since the parking brake took hold
  }

  // ---------- in the player's hand. It keeps what it carries, and no forces act on it until it is down.
  // One tick. to: { x, z, heading } to hold it over, or nothing once it is let go.
  dangle(to) {
    const { lift, follow, rise, lower } = FEEL.hand, p = this.pose(), edge = WALL + this.tune.length / 2 + 0.1;
    if (!this.aloft) this.lifted();
    if (to) this.aloft = { x: clamp(to.x, edge, W - edge), z: clamp(to.z, edge, W - edge), heading: to.heading ?? this.aloft?.heading ?? p.heading, down: false };
    else if (!this.aloft.down) this.aloft = { ...this.clearing(this.aloft), down: true };
    const a = this.aloft, near = 1 - Math.exp(-follow * DT), x = p.x + (a.x - p.x) * near, z = p.z + (a.z - p.z) * near;
    const heading = p.heading + (a.heading - p.heading) * near, rest = this.under(x, z, heading, Infinity).top + this.tune.ride; // from above, it lands on whatever deck is highest
    const there = Math.hypot(a.x - x, a.z - z) < 0.1 && Math.abs(a.heading - heading) < 0.03, up = a.down && there ? 0 : lift;
    let level = rest + up;
    for (const o of this.others) { const q = o.pose(); if (Math.hypot(q.x - x, q.z - z) < this.girth + o.girth - 0.3) level = Math.max(level, q.y + o.hull[0].y + this.tune.ride + 0.5); } // over the top of it
    const y = Math.max(rest, p.y + clamp(level - p.y, -lower * DT, rise * DT));
    this.hang(x, y, z, heading);
    if (a.down && there && y <= rest) this.aloft = null;
  }
  // The nearest place to one where it can stand: clear of other machines, posts and low conveyors, and not half over an edge.
  clearing(a) {
    const edge = WALL + this.tune.length / 2 + 0.1;
    for (let r = 0; r < 12; r += 0.5) for (let n = 0, all = Math.max(1, Math.round(r * 8)); n < all; n++) {
      const x = a.x + Math.cos(n / all * 2 * Math.PI) * r, z = a.z + Math.sin(n / all * 2 * Math.PI) * r;
      if (x >= edge && z >= edge && x <= W - edge && z <= W - edge && this.fits(x, z, a.heading)) return { ...a, x, z };
    }
    return a;
  }
  fits(x, z, heading) {
    const { top, low } = this.under(x, z, heading, Infinity), { room } = FEEL.hand, spots = [-room, 0, room];
    if (top - low > this.tune.length * 0.6) return false;
    if (this.others.some(o => { const p = o.aloft ?? o.pose(); return Math.hypot(p.x - x, p.z - z) < this.girth + o.girth; })) return false;
    return !this.sim.structures.some(p => p.kind === 'post' ? p.top > top + 0.2 && Math.hypot(Math.max(0, Math.abs(p.x - x) - p.long / 2), p.z - z) < room
      : p.kind === 'belt' && p.spans.some(d => spots.some(i => spots.some(j => { const h = deckAt(d, x + i, z + j); return h > top - 0.3 && h < top + 3; }))));
  }
  // Where a line of sight meets it, in metres, or null. dir is one metre long.
  hit(eye, dir) {
    const { length, gauge, trackWidth, ride } = this.tune, p = this.pose(), q = undo(p.rotation), half = (gauge + trackWidth) / 2;
    return intoBox(rotate(q, { x: eye.x - p.x, y: eye.y - p.y, z: eye.z - p.z }), rotate(q, dir), { x: [-length / 2, length / 2], y: [-ride, this.hull[0].y], z: [-half, half] });
  }
  // Back on its tracks where it is, facing the same way.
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

  // One tick. drive and turn as in roll(), and whatever keys the machine's own work() takes. carry: where the player's hand has it, see dangle().
  step(keys) {
    if (keys.carry || this.aloft) { this.dangle(keys.carry); this.work({}); return; }
    this.roll(keys.drive ?? 0, keys.turn ?? 0);
    this.work(keys);
  }
  // One tick of driving. drive: 1 forward, -1 back. turn: 1 left, -1 right.
  roll(drive, turn) {
    this.raise(); // the player may have placed or removed something
    this.push(drive, turn);
    this.world.step();
    this.readHeading();
  }
  readHeading() {
    const f = this.forward(), turned = Math.atan2(f.z, f.x) - this.heading;
    this.heading += Math.atan2(Math.sin(turned), Math.cos(turned)); // never jumps by a full turn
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
    const fwd = this.forward(), idle = drive === 0, yaw = { x: 0, y: this.yaw(turn), z: 0 }, { patch, pivot, heft } = this;
    b.resetForces(true); b.resetTorques(true);
    this.onDeck = false;
    const surface = (x, z) => this.sim.surfaceAt(x, z);
    const shove = (p, r, out) => { // level, at the height of the centre, so a wall turns the dozer but does not tip it
      const v = lin.x * out.x + lin.z * out.z + ang.y * (r.z * out.x - r.x * out.z), f = Math.max(0, spring * out.d - damping * v);
      b.addForceAtPoint({ x: out.x * f, y: 0, z: out.z * f }, { x: p.x, y: at.y, z: p.z }, true);
    };
    for (const [local, height] of this.probes()) {
      const r = rotate(q, local), p = { x: at.x + r.x, y: at.y + r.y, z: at.z + r.z }, out = this.outOfWall(p.x, p.z, p.y, height);
      if (out) shove(p, r, out);
    }
    for (const o of this.others) if (!o.aloft) { // machines are round to each other, as seen from above
      const p = o.pose(), dx = at.x - p.x, dz = at.z - p.z, l = Math.hypot(dx, dz) || 1, d = Math.min(MAX_DENT, this.girth + o.girth - l);
      if (d > 0 && Math.abs(p.y - at.y) < 2.5) shove(at, { x: 0, z: 0 }, { x: dx / l, z: dz / l, d });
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
      const side = cross(along, n), want = cross(yaw, pivot ? { x: r.x - fwd.x * pivot, y: r.y - fwd.y * pivot, z: r.z - fwd.z * pivot } : r);
      const load = Math.min(2, press / weight);
      let f = foot.rubs ? -dot(v, along) * t.engine * load : (drive * t.speed + dot(want, along) - dot(v, along) - this.creep * 2) * (idle ? t.brake : t.engine / heft) * load; // the same engine moves more weight
      if (idle && t.stop && !foot.rubs) { const most = t.stop * press / heft; f = clamp(f, -most, most); }
      let s = ((foot.rubs ? 0 : dot(want, side)) - dot(v, side)) * t.sideGrip * load;
      const grip = t.friction * press, asked = Math.hypot(f, s);
      if (asked > grip) { f *= grip / asked; s *= grip / asked; }
      // Packing goes by distance rolled, so a slow pass and a fast one do the same.
      const rolled = Math.hypot(dot(v, along), dot(v, side)) * DT;
      if (!foot.rubs && !deck && rolled > 1e-5) this.sim.tamp(p.x, p.z, this.heading, patch.length, patch.width, t.packing * heft * rolled * load * this.feet.length, t.squeeze, Math.ceil(rolled * 200));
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
    // What the machine pushes only resists, so it fades out at a standstill.
    const drag = this.drag() * clamp(dot(lin, fwd) / 0.2, 0, 1);
    if (drag > 0) b.addForce({ x: -fwd.x * drag, y: -fwd.y * drag, z: -fwd.z * drag }, true);
  }
  normal(x, z) {
    const s = this.sim, dx = (s.surfaceAt(x + C, z) - s.surfaceAt(x - C, z)) / (2 * C), dz = (s.surfaceAt(x, z + C) - s.surfaceAt(x, z - C)) / (2 * C);
    const l = Math.hypot(dx, 1, dz);
    return { x: -dx / l, y: 1 / l, z: -dz / l };
  }

  save() { return { world: this.world.takeSnapshot(), heading: this.heading, creep: this.creep, solids: this.solids, builtFor: this.builtFor, onDeck: this.onDeck, aloft: this.aloft }; }
  load(c) {
    const world = RAPIER.World.restoreSnapshot(c.world);
    if (!world) throw new Error('bad snapshot');
    this.world.free(); this.world = world; world.timestep = DT;
    this.heading = c.heading; this.creep = c.creep; this.aloft = c.aloft ?? null;
    this.solids = c.solids; this.builtFor = c.builtFor; this.onDeck = c.onDeck; // the snapshot holds their colliders
  }
}
