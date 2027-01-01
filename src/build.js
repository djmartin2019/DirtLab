// The Build tool: choose a piece, turn it, and click where it goes. kit.js decides what fits.
import { KIT, plan, nearestBuilt } from '../kit.js';
import { $, say } from './page.js';
import { Tool } from './tools.js';

const PATIENCE = 20; // frames before it looks again at a spot, because the ground moves

export class Build extends Tool {
  static bar = 'kit';
  static taps = false;
  constructor(input) {
    super(input);
    this.piece = 'ramp';
    this.quarter = 3;   // turns, see kit.js. 3 points away from the viewer
    this.shown = null;  // the last plan, and the spot it was for
    this.age = 0;
    this.keys = { e: () => this.turn() };
    for (const id of [...Object.keys(KIT), 'remove']) $('kit').insertBefore(Object.assign(document.createElement('button'), { textContent: KIT[id]?.name ?? 'Remove', id: 'k-' + id, onclick: () => this.choose(id) }), $('turn'));
    $('turn').onclick = () => this.turn();
  }
  chosen() { this.choose(this.piece); }
  hint() {
    if (this.piece === 'remove') return 'Click a piece you placed to take it away. The map keeps its own.';
    const { hint, round } = KIT[this.piece];
    return hint + (matchMedia('(hover:none)').matches ? ' Drag to aim, let go to place.' : round ? '' : ' E turns it.');
  }
  choose(id) {
    this.piece = id; this.shown = null;
    for (const b of $('kit').children) if (b.id !== 'turn') b.setAttribute('aria-pressed', b.id === 'k-' + id);
    say(this.hint());
  }
  turn() { this.quarter = (this.quarter + 1) % 4; this.shown = null; }

  // What would be built, or removed, at the pointer: { pieces, ok, error, group }. Null when there is nothing to show.
  planned() {
    const { sim } = this.input, at = this.target();
    if (!at) return this.shown = null;
    const x = Math.round(at.x * 2) / 2, z = Math.round(at.z * 2) / 2, s = this.shown;
    if (!s || s.x !== x || s.z !== z || s.on !== sim.structures || this.age++ >= PATIENCE) {
      this.age = 0;
      this.shown = { x, z, on: sim.structures, ...(this.piece === 'remove' ? this.planRemoval(at) : this.planPiece(x, z)) };
    }
    return this.shown.pieces && this.shown;
  }
  planPiece(x, z) {
    const { sim, machines } = this.input, { pieces, error } = plan(sim, this.piece, x, z, this.quarter, Object.values(machines).map(m => m.pose()));
    return { pieces, error, ok: !error };
  }
  planRemoval({ x, z }) {
    const { structures } = this.input.sim, group = nearestBuilt(structures, x, z);
    return { group, ok: false, pieces: group && structures.filter(p => p.group === group) };
  }

  released() {
    const { input } = this;
    this.age = PATIENCE; const p = this.planned();
    if (this.piece === 'remove') { if (p) { input.mark(); input.sim.demolish(p.group); say('Removed. Undo brings it back.'); } else say('Nothing of yours there.'); }
    else if (p?.error) say(p.error);
    else if (p) { input.mark(); input.sim.build(p.pieces); say(`${KIT[this.piece].name} placed.`); }
    this.shown = null;
  }
}
