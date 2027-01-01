// Mouse and touch on the canvas. One finger or the left button holds the tool. Everything else moves the camera.
import { FEEL } from '../feel.js';

export class Pointer {
  // holds(event): whether this press uses the current tool. released(): called as a hold ends, while it still counts.
  constructor(canvas, rig, { holds, released }) {
    this.held = null;  // the hold in progress: { x, y, at: when it began }
    this.hover = null; // where the mouse is, if there is one
    this.down = new Map();
    this.rig = rig; this.released = released;
    const { down } = this;
    const on = (type, fn, options) => canvas.addEventListener(type, fn, options);
    on('contextmenu', e => e.preventDefault());
    on('wheel', e => { e.preventDefault(); rig.zoom(Math.exp(e.deltaY * FEEL.camera.zoomPerWheel)); }, { passive: false });
    on('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size > 1) this.held = null;
      else if (e.button === 0 && holds(e)) this.held = { x: e.clientX, y: e.clientY, at: performance.now() };
    });
    on('pointermove', e => { if (down.size && e.pointerType === 'mouse' && !e.buttons) this.drop(); this.move(e); }); // the release went somewhere else
    on('pointerup', e => { if (this.held) this.released(); this.lift(e); });
    on('pointercancel', e => this.lift(e));
    on('lostpointercapture', e => { if (down.has(e.pointerId)) this.lift(e); });
    on('pointerleave', () => { this.hover = null; });
  }
  // The point on the screen the player means, or null.
  get spot() { return this.held || this.hover; }
  // Whether a hand is on the camera.
  get steering() { return this.down.size > 0 && !this.held; }
  // Let go of everything. A screenshot or another window can swallow the release, and a camera still held never gets behind the machine.
  drop() { if (this.held) this.released(); this.down.clear(); this.held = null; }
  lift(e) { this.down.delete(e.pointerId); this.held = null; }
  move(e) {
    const { rig, down, held } = this, x = e.clientX, y = e.clientY;
    this.hover = e.pointerType === 'mouse' ? { x, y } : null;
    const p = down.get(e.pointerId);
    if (!p) return;
    const dx = x - p.x, dy = y - p.y;
    if (down.size === 2) {
      const o = [...down].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(p.x - o.x, p.y - o.y), after = Math.hypot(x - o.x, y - o.y);
      if (after > 10) rig.zoom(before / after);
      rig.turn(dx / 2, dy / 2);
    } else if (held) { held.x = x; held.y = y; }
    else rig.turn(dx, dy);
    p.x = x; p.y = y;
  }
}
