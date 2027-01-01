// The soil side of the dump truck's bed: what it holds and what falls into it. truck.js says where it is.
import { N, C, DT } from './ground.js';
import { FEEL } from './feel.js';
import { rotate, undo } from './vector.js';

const B = FEEL.truck.bed, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), keep = v => clamp(v, C, (N - 2) * C);

export class Bed {
  constructor(sim) {
    this.sim = sim;
    this.load = 0;  // m3
    this.at = null; // where the truck is: { x, y, z, q }. Null if there is none
  }
  move({ x, y, z }, { x: a, y: b, z: c, w }) { this.at = { x, y, z, q: { x: a, y: b, z: c, w } }; }
  // To the truck's own directions and back. Its origin is the centre of mass.
  local(x, y, z) { const { at } = this; return rotate(undo(at.q), { x: x - at.x, y: y - at.y, z: z - at.z }); }
  world(x, y, z) { const { at } = this, v = rotate(at.q, { x, y, z }); return { x: at.x + v.x, y: at.y + v.y, z: at.z + v.z }; }
  get upright() { return !!this.at && rotate(this.at.q, { x: 0, y: 1, z: 0 }).y > B.holds; }
  // Height of the soil in it, or of the bare floor, in the truck's directions.
  get level() { return B.floor + this.load / B.area; }

  // Height a bucket has to be above to pass over the truck here, `room` metres from its edges. -Infinity where it is out of the way.
  top(x, z, room = 0) {
    if (!this.at) return -Infinity;
    const p = this.local(x, this.at.y + B.top, z);
    if (p.x < B.tail - room || p.x > B.nose + room || Math.abs(p.z) > B.wide + room) return -Infinity;
    return Math.max(...[-room, room].flatMap(a => [-room, room].map(b => this.world(clamp(p.x + a, B.tail, B.nose), B.top, clamp(p.z + b, -B.wide, B.wide)).y)));
  }
  // The place in the bed to drop soil, when pointed at the truck here. Null if that is not at the truck.
  mouth(x, z) {
    if (!this.upright || this.top(x, z) === -Infinity) return null;
    const p = this.local(x, this.at.y + B.top, z), q = this.world(clamp(p.x, B.back + 1, B.front - 1), B.top, clamp(p.z, -0.3, 0.3));
    return { x: q.x, z: q.z };
  }
  // Where a line of sight meets the truck's bed: { t, x, z }, or null. dir is one metre long.
  hit(eye, dir) {
    if (!this.upright) return null;
    const e = this.local(eye.x, eye.y, eye.z), d = rotate(undo(this.at.q), dir); let t = 0, out = Infinity;
    for (const [from, way, lo, hi] of [[e.x, d.x, B.tail, B.lip], [e.y, d.y, B.floor, B.top], [e.z, d.z, -B.half, B.half]]) {
      if (way === 0) { if (from < lo || from > hi) return null; continue; }
      const a = (lo - from) / way, b = (hi - from) / way; t = Math.max(t, Math.min(a, b)); out = Math.min(out, Math.max(a, b));
    }
    return t <= out ? { t, x: eye.x + dir.x * t, z: eye.z + dir.z * t } : null;
  }

  // Whether a falling parcel has just come down in the bed. If so its soil is in here now.
  catch(p, before) {
    if (!this.upright) return false;
    const q = this.local(p.x, p.y, p.z);
    if (q.x < B.back || q.x > B.lip || Math.abs(q.z) > B.half) return false;
    const floor = q.x > B.front ? B.top : this.level; // off the lip over the cab, soil runs back into the bed
    if (q.y > floor || this.local(p.x, before, p.z).y < B.floor) return false;
    this.load += p.vol; this.brim(); return true;
  }
  // What it cannot hold runs off both sides.
  brim() {
    const over = this.load - B.capacity; if (over <= 0) return;
    this.load = B.capacity;
    for (const side of [-1, 1]) this.let(B.back + this.sim.rand() * (B.front - B.back), B.side, side * (B.wide + 0.2), over / 2);
  }
  let(x, y, z, vol) { const p = this.world(x, y, z); this.sim.drop(keep(p.x), p.y, keep(p.z), vol); }
  // Everything out of the back at once.
  scatter() {
    const n = 40, v = this.load; this.load = 0; if (v <= 0 || !this.at) return;
    for (let i = 0; i < n; i++) this.let(B.tail - 0.5 - this.sim.rand() * 1.6, B.floor + this.sim.rand() * 1.2, (this.sim.rand() - 0.5) * 2 * B.half, v / n);
  }
  // One tick. On its side, it cannot hold anything.
  step() {
    if (!this.load || !this.at || this.upright) return;
    const v = Math.min(this.load, B.pour * DT); this.load -= v;
    this.let(B.back + this.sim.rand() * (B.front - B.back), B.side, (this.sim.rand() - 0.5) * 2 * B.half, v);
  }

  save() { return { load: this.load, at: this.at }; }
  restore(c) { this.load = c?.load ?? 0; this.at = c?.at ?? null; } // worlds saved before there was a truck have none
}
