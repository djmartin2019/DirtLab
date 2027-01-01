// The prompt over a silo or the end of a hose: how it is, and a button to open it or turn it on. Shows for the one
// the mouse points at, or one that was tapped. G does the same as the button.
import { $, say } from './page.js';

const LINGER = { mouse: 500, touch: 4000 }; // ms it stays after the pointer leaves, so that the button can be reached

// What the prompt can be for. list: the sim's own, which change with every undo, so a place is remembered as { kind, x, z }.
// top: where the prompt sits. face: its text and button, and whether that can be pressed. use: press it.
const KINDS = {
  silo: {
    list: sim => sim.silos, spot: o => o.silo,
    top: o => ({ x: o.silo.x, y: o.silo.top, z: o.silo.z }),
    face: o => [`${o.held.toFixed(1)} of ${o.silo.capacity} m³`, o.open ? 'Close' : o.held > 0 ? 'Open' : 'Empty', o.open || o.held > 0],
    use: (sim, o) => sim.gate(o), refusal: 'This silo is empty. Push dirt onto a conveyor\'s grate to fill it.',
  },
  hose: {
    list: sim => sim.water.springs, spot: p => p,
    top: (p, view) => { const end = view.hoseEnd(p); return { x: end.x, y: end.y + 1, z: end.z }; },
    face: p => p.left > 0 ? ['Hose', p.off ? 'Turn on' : 'Turn off', true] : ['Hose', 'Run dry', false],
    use: (sim, p) => sim.tap(p), refusal: 'No more water comes out of this hose.',
  },
};

export class Prompt {
  constructor(input) {
    this.input = input;
    this.place = null;
    this.until = 0;
    $('prompt-button').onclick = () => { this.toggle(this.place); $('prompt-button').blur(); };
  }
  // The sim's own thing at a place, if it is still there.
  find(place) {
    if (!place) return null;
    const { list, spot } = KINDS[place.kind];
    return list(this.input.sim).find(o => spot(o).x === place.x && spot(o).z === place.z) ?? null;
  }
  at(x, y) {
    const { view } = this.input, silo = view.siloAt(x, y), found = silo ?? view.hoseAt(x, y);
    return found && { kind: silo ? 'silo' : 'hose', x: found.x, z: found.z };
  }
  // A finger came down. Returns whether it was on one of these, which is then not a place to dig.
  tap(x, y) {
    const place = this.at(x, y);
    if (place) { this.place = place; this.until = performance.now() + LINGER.touch; }
    return !!place;
  }
  // G: the one with the prompt, or the only one there is.
  key() {
    const all = Object.entries(KINDS).flatMap(([kind, { list, spot }]) => list(this.input.sim).map(o => ({ kind, x: spot(o).x, z: spot(o).z })));
    const place = this.find(this.place) ? this.place : all.length === 1 ? all[0] : null;
    if (place) this.toggle(place); else if (all.length) say('Point at a silo or the end of a hose first.');
  }
  toggle(place) {
    const o = this.find(place);
    if (!o) return;
    const { face, use, refusal } = KINDS[place.kind];
    if (!face(o)[2]) return say(refusal);
    this.input.mark(); use(this.input.sim, o);
    if (this.place) this.until = Math.max(this.until, performance.now() + LINGER.mouse);
  }
  // Once per frame, after the camera has moved.
  update(now) {
    const { pointer, view } = this.input, box = $('prompt'), { hover, down } = pointer;
    const place = hover && !down.size ? this.at(hover.x, hover.y) : null;
    if (place) { this.place = place; this.until = now + LINGER.mouse; }
    else if (box.matches(':hover')) this.until = Math.max(this.until, now + LINGER.mouse);
    const o = now < this.until ? this.find(this.place) : null;
    box.hidden = !o;
    if (!o) { this.place = null; return; }
    const { top, face } = KINDS[this.place.kind], [words, button, ready] = face(o);
    const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
    text('prompt-text', words); text('prompt-button', button); $('prompt-button').disabled = !ready;
    const p = top(o, view), at = view.toScreen(p.x, p.y, p.z), { offsetWidth: w, offsetHeight: h, parentNode: { clientWidth, clientHeight } } = box;
    const keep = (v, most) => Math.round(Math.max(8, Math.min(most - 8, v)));
    box.style.transform = `translate(${keep(at.x - w / 2, clientWidth - w)}px,${keep(at.y - h, clientHeight - h)}px)`;
  }
}
