// What the pointer does. Each tool is a class, and the page shows a button for it with the id t-<id>.
import { FEEL } from '../feel.js';
import { $, say } from './page.js';

const SETTLE = 70; // ms before a press counts, so that a second finger can join

export class Tool {
  static holds = true;       // holding the button uses it, instead of turning the camera
  static prop = null;        // the plaything that does it, see playthings.js
  static loads = false;      // it can drop soil in the truck, so the truck can be pointed at
  static taps = true;        // tapping a silo or a hose shows its button, instead of using the tool there
  static bar = null;         // id of the row of controls it needs, if any
  constructor(input) {
    this.input = input;
    this.cursor = null;      // where to draw the ring, or null
    this.aim = null;         // where the machine should reach, or null
    this.keys = {};          // extra keys while it is chosen
  }
  get radius() { return 0; } // of the ring
  get holds() { return this.constructor.holds; }
  get bar() { return this.constructor.bar; }
  // What to draw in the player's hand: see createHand() in playthings.js. Nothing while driving, unless it is in use.
  get hand() {
    const { prop } = this.constructor, { pointer, rig, sim } = this.input, busy = !!pointer.held && this.works;
    if (pointer.held && !pointer.hover && performance.now() - pointer.held.at < SETTLE) return null; // it may be the start of a pinch
    return prop && this.cursor && (pointer.held || !rig.following) ? { prop, ...this.cursor, radius: this.radius, busy, amount: 1 - Math.exp(-sim.bucket / 25) } : null;
  }
  get works() { return true; } // whether holding does anything now
  hint() { return ''; }
  chosen() { say(this.hint()); }
  left() {}                  // another tool was chosen
  takes(x, y) { return true; } // whether a press at a place on the page is for it, and not for the camera
  act() {}                   // once per simulation tick, before the step
  released() {}              // the hold just ended
  planned() { return null; } // pieces to preview: see view.draw()
  // The ground under the pointer, or null.
  target() { const p = this.input.pointer.spot; return p && this.input.view.pick(p.x, p.y, this.constructor.loads); }
  // Make a hold undoable, once.
  markHold() { const { held } = this.input.pointer; if (!held.marked) { this.input.mark(); held.marked = true; } }
}

// Tools that paint along the pointer's path.
class Brush extends Tool {
  static bar = 'size';
  get radius() { return +$('size').value; }
  act(now) {
    const { held } = this.input.pointer, at = this.cursor = this.target();
    if (held !== this.stroke) { this.stroke = held; this.last = null; }
    if (!held || !at || now - held.at < SETTLE) return;
    this.markHold();
    const r = this.radius, from = this.last || at, steps = Math.max(1, Math.ceil(Math.hypot(at.x - from.x, at.z - from.z) / (r * 0.4)));
    for (let i = 1; i <= steps; i++) this.dab(from.x + (at.x - from.x) * i / steps, from.z + (at.z - from.z) * i / steps, r, steps);
    this.last = at;
  }
}
class Dig extends Brush {
  static prop = 'spade';
  hint() { return 'Hold to dig with the spade. Steep banks will crumble.'; }
  dab(x, z, r, steps) { this.input.sim.dig(x, z, r, this.input.rates.dig / Math.sqrt(steps)); }
}
class Dump extends Brush {
  static loads = true;
  static prop = 'bucket';
  get works() { return this.input.sim.bucket > 0; }
  hint() { const { sim } = this.input; return sim.bucket > 0.05 ? `Hold to drop soil. Piles settle at about ${sim.tune.reposeDeg}°.` : 'The bucket is empty. Dig first.'; }
  dab(x, z, r, steps) {
    const { sim, rates } = this.input;
    sim.dump(x, z, r, rates.dump * r * r / steps);
    if (sim.bucket <= 0) say('The bucket is empty. Dig first.');
  }
}
class Pour extends Brush {
  static prop = 'can';
  hint() { return 'Hold to pour from the watering can. Water runs to the lowest ground.'; }
  dab(x, z, r, steps) { this.input.sim.water.pour(x, z, r, this.input.rates.pour / steps); }
}
class Look extends Tool {
  static holds = false;
  static bar = 'size'; // of no use here, but the page would jump about without it
  hint() { return 'Drag to turn. Two fingers turn and zoom with any tool.'; }
}
// Points the excavator's bucket. The excavator does the digging itself.
class Bucket extends Tool {
  static loads = true;
  get radius() { return FEEL.excavator.bucket.width / 2; }
  hint() { return 'Point where to dig and hold. Space empties the bucket, on the ground or in the truck.'; }
  act() {
    this.aim = this.target();
    const { machines, pointer, sim } = this.input, at = this.cursor = this.aim && machines.excavator.nearest(this.aim); // where the bucket will really go
    if (at && this.aim.bed) at.bed = !!sim.bed.mouth(at.x, at.z); // not if the truck is too far off
    if (pointer.held && !at?.bed) this.markHold();
  }
}

export const TOOLS = { dig: Dig, dump: Dump, water: Pour, look: Look, arm: Bucket };
