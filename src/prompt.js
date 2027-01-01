// The prompt over a silo: how full it is, and a button to open or close it. Shows for the silo the mouse
// points at, or one that was tapped. G does the same as the button.
import { $, say } from './page.js';

const LINGER = { mouse: 500, touch: 4000 }; // ms it stays after the pointer leaves, so that the button can be reached

export class SiloPrompt {
  constructor(input) {
    this.input = input;
    this.place = null;  // the silo piece it is for. The sim's own Silo objects change with every undo
    this.until = 0;
    $('silo-gate').onclick = () => { this.toggle(this.silo); $('silo-gate').blur(); };
  }
  find(piece) { return piece && this.input.sim.silos.find(o => o.silo.x === piece.x && o.silo.z === piece.z); }
  get silo() { return this.find(this.place); }
  // A finger came down. Returns whether it was on a silo, which is then not a place to dig.
  tap(x, y) {
    const piece = this.input.view.siloAt(x, y);
    if (piece) { this.place = piece; this.until = performance.now() + LINGER.touch; }
    return !!piece;
  }
  // G: the silo with the prompt, or the only one there is.
  key() {
    const { silos } = this.input.sim, o = this.silo ?? (silos.length === 1 ? silos[0] : null);
    if (o) this.toggle(o); else if (silos.length) say('Point at a silo to open or close it.');
  }
  toggle(o) {
    if (!o) return;
    if (!o.open && o.held <= 0) return say('This silo is empty. Push dirt onto a conveyor\'s grate to fill it.');
    this.input.mark(); this.input.sim.gate(o);
    if (this.place) this.until = Math.max(this.until, performance.now() + LINGER.mouse);
  }
  // Once per frame, after the camera has moved.
  update(now) {
    const { pointer, view } = this.input, box = $('silo'), { hover, down } = pointer;
    const piece = hover && !down.size ? view.siloAt(hover.x, hover.y) : null;
    if (piece) { this.place = piece; this.until = now + LINGER.mouse; }
    else if (box.matches(':hover')) this.until = Math.max(this.until, now + LINGER.mouse);
    const o = now < this.until ? this.silo : null;
    box.hidden = !o;
    if (!o) { this.place = null; return; }
    const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
    text('silo-held', `${o.held.toFixed(1)} of ${o.silo.capacity} m³`);
    text('silo-gate', o.open ? 'Close' : o.held > 0 ? 'Open' : 'Empty'); $('silo-gate').disabled = !o.open && o.held <= 0;
    const at = view.toScreen(o.silo.x, o.silo.top, o.silo.z), { offsetWidth: w, offsetHeight: h, parentNode: { clientWidth, clientHeight } } = box;
    const keep = (v, most) => Math.round(Math.max(8, Math.min(most - 8, v)));
    box.style.transform = `translate(${keep(at.x - w / 2, clientWidth - w)}px,${keep(at.y - h, clientHeight - h)}px)`;
  }
}
