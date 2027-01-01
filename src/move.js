// The Move tool: picks up a machine, a hose or a placed piece, and puts it down where the pointer lets go.
// Machines and hoses go with the pointer. The bigger pieces stay until then, and a preview shows where they would go.
import { KIT, plan, about, nearestBuilt } from '../kit.js';
import { say } from './page.js';
import { Tool } from './tools.js';

const PATIENCE = 20; // frames before it looks again at a spot, because the ground moves
const TURN = Math.PI / 4;

export class Move extends Tool {
  static taps = false;
  constructor(input) {
    super(input);
    this.thing = null;  // what the pointer is on, or has hold of: { kind: 'machine', driver }, { kind: 'spring', spring, group } or { kind: 'piece', group }
    this.grip = null;   // while it is held: { off: from the pointer to its middle, and where it is to go }
    this.shown = null;  // the last plan for a piece
    this.keys = { e: () => this.turn() };
  }
  get radius() { return this.ring; }
  hint() { return matchMedia('(hover:none)').matches ? 'Drag a machine, a hose or something you built.' : 'Drag a machine, a hose or something you built. E turns it while you hold it.'; }

  // What is at a place on the page, or null.
  find(x, y) {
    const { view, sim, drivers } = this.input, id = view.machineAt(x, y);
    if (id) return { kind: 'machine', driver: drivers.find(d => d.id === id) };
    const spring = view.hoseAt(x, y); if (spring) return { kind: 'spring', spring, group: spring.group };
    const silo = view.siloAt(x, y); if (silo) return silo.group ? { kind: 'piece', group: silo.group } : null;
    const at = view.pick(x, y), group = at && nearestBuilt(sim.structures, at.x, at.z, 1);
    if (!group) return null;
    const own = sim.water.springs.find(p => p.group === group);
    return own ? { kind: 'spring', spring: own, group } : { kind: 'piece', group };
  }
  takes(x, y) { return !!(this.thing = this.find(x, y)); }
  // Where a thing is now, and how big a ring to draw round it.
  spot({ kind, driver, spring, group }) {
    if (kind === 'machine') { const p = driver.machine.pose(); return { x: p.x, z: p.z, ring: driver.machine.girth }; }
    if (kind === 'spring') return { x: spring.x, z: spring.z, ring: 1.4 };
    const a = about(this.parts(group)); return { ...a, ring: KIT[a.id].round ? 1.6 : 3 };
  }
  parts(group) { return this.input.sim.structures.filter(p => p.group === group); }
  turn() {
    const { grip, thing } = this; if (!grip) return say('Hold something first, then E turns it.');
    if (thing.kind === 'machine') grip.heading += TURN; else if (thing.kind === 'piece') { grip.turn = (grip.turn + 1) % 4; this.shown = null; }
  }

  act() {
    const { pointer, view } = this.input, { held, spot } = pointer;
    if (!held) { // let go, or a second finger came down
      this.grip = null; this.shown = null;
      this.thing = spot && this.find(spot.x, spot.y);
    } else if (this.thing && this.stroke !== held) this.grab();
    this.stroke = held;
    view.grabbing(this.grip ? 'grabbing' : this.thing ? 'grab' : '');
    if (!this.thing) { this.cursor = null; return; }
    if (this.grip) this.drag();
    const at = this.grip?.to ?? this.spot(this.thing); this.ring = this.spot(this.thing).ring; this.cursor = { x: at.x, z: at.z };
  }
  grab() {
    const { thing } = this, at = this.target(), now = this.spot(thing);
    if (thing.kind === 'machine') this.input.mark();
    this.grip = { off: at ? { x: now.x - at.x, z: now.z - at.z } : { x: 0, z: 0 }, to: { x: now.x, z: now.z }, heading: thing.driver?.machine.pose().heading, turn: now.turn };
  }
  drag() {
    const { thing, grip } = this, at = this.target();
    if (at) grip.to = { x: at.x + grip.off.x, z: at.z + grip.off.z };
    if (thing.kind === 'spring') this.pull(thing, grip.to);
  }
  // A hose goes along at once, with its water running.
  pull({ spring, group }, { x, z }) {
    const { sim } = this.input, { pieces, error } = plan(sim, 'hose', x, z, 0, [], group ?? null), [to] = pieces;
    if (error || to.x === spring.x && to.z === spring.z) return;
    this.markHold();
    if (group) sim.move(group, pieces); else sim.water.move(spring, to.x, to.z);
  }
  // Where a machine is being held, for its step(). Null if this one is not.
  carrying(machine) { const { grip, thing } = this; return grip && thing.kind === 'machine' && thing.driver.machine === machine ? { ...grip.to, heading: grip.heading } : null; }

  planned() {
    const { grip, thing } = this; if (!grip || thing.kind !== 'piece') return null;
    const { sim, machines } = this.input, { to, turn } = grip, x = Math.round(to.x * 4) / 4, z = Math.round(to.z * 4) / 4, s = this.shown;
    if (!s || s.x !== x || s.z !== z || this.age++ >= PATIENCE) {
      this.age = 0; const { id } = about(this.parts(thing.group)), { pieces, error } = plan(sim, id, x, z, turn, Object.values(machines).map(m => m.pose()), thing.group);
      this.shown = { x, z, pieces, error, ok: !error };
    }
    return this.shown;
  }
  released() {
    const { thing, grip, input } = this; if (!grip) return;
    if (thing.kind === 'piece') {
      const now = about(this.parts(thing.group)); this.age = PATIENCE;
      if (Math.hypot(grip.to.x - now.x, grip.to.z - now.z) > 0.25 || grip.turn !== now.turn) {
        const { pieces, error } = this.planned();
        if (error) say(error); else { input.mark(); input.sim.move(thing.group, pieces); say(`${KIT[now.id].name} moved.`); }
      }
    }
    this.grip = this.shown = null;
  }
  // Another tool was chosen.
  left() { this.released(); this.thing = this.cursor = null; this.input.view.grabbing(''); }
}
