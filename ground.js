// The soil: columns of rock (fixed), packed soil and loose soil, in metres. No rendering, no DOM.
// It knows how soil slides, packs, and is taken or added. It does not know what is moving it.
import { FEEL } from './feel.js';

// These are exported as copies at the end of this file. Exporting them directly makes the inner
// loops about a quarter slower in V8.
const N = 256;            // cells per side
const C = 0.25;           // cell size, metres
const AREA = C * C;
const DT = 1 / 60;        // fixed tick
export const LOOSE_TAN = Math.tan(FEEL.sim.reposeDeg * Math.PI / 180); // default angle of repose
const PACKED_TAN = 2.2;   // cut banks steeper than about 65 degrees crumble
const PACKED_RATE = 0.04;
const FIRM_TAN = Math.tan(FEEL.firmDeg * Math.PI / 180); // loose soil under track marks

// `ground` is saved too: recomputing it can differ from the running value by rounding.
const LAYERS = ['rock', 'packed', 'loose', 'ground', 'turf', 'tread', 'clay'];
const FIXED = ['seam', 'gems', 'standing']; // never change while playing, so saves share them

export class Ground {
  constructor() {
    const f = () => new Float64Array(N * N);
    this.rock = f(); this.packed = f(); this.loose = f();
    this.ground = f();    // cached rock + packed + loose
    this.clay = f();      // how much of `packed`, from its bottom up, is clay nobody has dug yet. Never more than packed
    this.seam = null;     // height of the top of the clay before any digging, per column, for drawing the bands in a wall. Fixed, like rock
    this.standing = false; // true: firm soil holds at any steepness, so cut walls never crumble. Loose soil still slides
    this.gems = [];       // diamonds set in the rock: {x, y, z, size}. Fixed: soil only covers or uncovers them
    this.turf = new Uint8Array(N * N);
    this.tread = new Uint8Array(N * N); // track marks, 0 to 255. Above 64 the soil also holds a steeper slope
    this.awake = true;    // something may still slide
    this.slumpRate = FEEL.sim.slumpRate; this.looseTan = LOOSE_TAN; // flat fields: slip() reads these constantly
  }
  saveGround() {
    const c = {}; for (const k of LAYERS) c[k] = this[k].slice();
    for (const k of FIXED) c[k] = this[k];
    return { ...c, awake: this.awake };
  }
  loadGround(c) {
    for (const k of LAYERS) this[k].set(c[k]);
    for (const k of FIXED) this[k] = c[k];
    this.awake = c.awake;
  }

  // ---------- reading it
  refresh() {
    for (let i = 0; i < N * N; i++) this.ground[i] = this.rock[i] + this.packed[i] + this.loose[i];
  }
  groundVolume() { let s = 0; for (let i = 0; i < N * N; i++) s += this.packed[i] + this.loose[i]; return s * AREA; }
  heightAt(x, z) {
    const i = Math.min(N - 1, Math.max(0, Math.round(x / C))), j = Math.min(N - 1, Math.max(0, Math.round(z / C)));
    return this.ground[j * N + i];
  }

  firmAt(x, z) { // heightAt without the loose soil
    const k = Math.min(N - 1, Math.max(0, Math.round(z / C))) * N + Math.min(N - 1, Math.max(0, Math.round(x / C)));
    return this.rock[k] + this.packed[k];
  }
  // Like heightAt, but sloping smoothly between columns.
  surfaceAt(x, z) {
    const g = this.ground, u = Math.min(N - 1, Math.max(0, x / C)), v = Math.min(N - 1, Math.max(0, z / C));
    const i = Math.min(N - 2, Math.floor(u)), j = Math.min(N - 2, Math.floor(v)), a = u - i, b = v - j, k = j * N + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + N] * (1 - a) + g[k + N + 1] * a) * b;
  }
  highest(x, z, heading, length, width) { let top = -Infinity; this.patch(x, z, heading, length, width, k => { top = Math.max(top, this.ground[k]); }); return top; }
  uncovered() { return this.gems.filter(g => this.heightAt(g.x, g.z) < g.y + g.size * 0.5).length; }

  // ---------- visiting columns
  brush(x, z, r, fn) {
    const x0 = Math.max(0, Math.floor((x - r) / C)), x1 = Math.min(N - 1, Math.ceil((x + r) / C));
    const z0 = Math.max(0, Math.floor((z - r) / C)), z1 = Math.min(N - 1, Math.ceil((z + r) / C));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const dx = i * C - x, dz = j * C - z, q = (dx * dx + dz * dz) / (r * r);
      if (q < 1) fn(j * N + i, 1 - q);
    }
  }
  // A patch is a rectangle on the ground, `length` along its heading.
  patch(x, z, heading, length, width, fn) {
    const cos = Math.cos(heading), sin = Math.sin(heading), r = (length + width) / 2;
    const i0 = Math.max(0, Math.floor((x - r) / C)), i1 = Math.min(N - 1, Math.ceil((x + r) / C));
    const j0 = Math.max(0, Math.floor((z - r) / C)), j1 = Math.min(N - 1, Math.ceil((z + r) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * C - x, dz = j * C - z;
      if (Math.abs(dx * cos + dz * sin) <= length / 2 && Math.abs(dz * cos - dx * sin) <= width / 2) fn(j * N + i);
    }
  }

  // ---------- changing it. The caller keeps the books: what it takes or adds must go to or come from somewhere.
  bare(k) { this.turf[k] = 0; this.tread[k] = 0; } // the surface here is freshly moved soil
  // Take l metres of loose and p of packed soil off a column.
  take(k, l, p) {
    this.loose[k] -= l; this.packed[k] -= p;
    if (this.clay[k] > this.packed[k]) this.clay[k] = this.packed[k];
    this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
    if (l + p > 0) this.bare(k);
    this.awake = true;
  }
  // Add loose soil at a point. It is shared between the four nearest columns, so which side of a column
  // the point falls on makes no difference. Off the map, it lands on the border. The caller must have
  // taken the volume from somewhere.
  place(px, pz, volume) {
    const x = Math.min(N - 1, Math.max(0, px / C)), i = Math.min(N - 2, Math.floor(x)), u = x - i;
    const z = Math.min(N - 1, Math.max(0, pz / C)), j = Math.min(N - 2, Math.floor(z)), v = z - j;
    const k = j * N + i, d = volume / AREA;
    const add = (n, h) => { if (h > 0) { this.loose[n] += h; this.ground[n] += h; this.bare(n); } };
    add(k, d * (1 - u) * (1 - v)); add(k + 1, d * u * (1 - v)); add(k + N, d * (1 - u) * v); add(k + N + 1, d * u * v);
    this.awake = true;
  }
  // Press a patch of ground under a track: up to `depth` metres of loose soil turn to packed, and a share
  // of that squeezes out past the nearer side. Volume is kept: packing makes soil firm, not smaller.
  tamp(x, z, heading, length, width, depth, squeeze, mark) {
    const cos = Math.cos(heading), sin = Math.sin(heading), r = (length + width) / 2;
    const i0 = Math.max(0, Math.floor((x - r) / C)), i1 = Math.min(N - 1, Math.ceil((x + r) / C));
    const j0 = Math.max(0, Math.floor((z - r) / C)), j1 = Math.min(N - 1, Math.ceil((z + r) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * C - x, dz = j * C - z, ahead = dx * cos + dz * sin, side = dz * cos - dx * sin, k = j * N + i;
      if (ahead <= -length / 2 || ahead > length / 2 || side <= -width / 2 || side > width / 2 || !this.loose[k]) continue;
      const take = Math.min(this.loose[k], depth), out = take * squeeze;
      this.loose[k] -= take; this.packed[k] += take - out;
      this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
      this.tread[k] = Math.min(255, this.tread[k] + mark);
      const past = (side < 0 ? -1 : 1) * (width / 2 + C);
      this.place(x + cos * ahead - sin * past, z + sin * ahead + cos * past, out * AREA);
    }
  }

  // ---------- sliding
  // Compare one pair of columns and move soil downhill if the step is too steep.
  slip(a, b, len) {
    const g = this.ground;
    let d = g[a] - g[b];
    if (d < 0) { const t = a; a = b; b = t; d = -d; }
    if (d <= this.looseTan * len + 1e-4) return 0;
    return this.slide(a, b, len, d);
  }
  // The rare half of slip(), kept apart so that the common half stays small enough for V8 to inline.
  slide(a, b, len, d) {
    const g = this.ground;
    let lim = this.looseTan * len;
    if (this.tread[a] > 64) { // pressed by tracks: holds a steeper slope
      lim = Math.max(lim, FIRM_TAN * len);
      if (d <= lim + 1e-4) return 0;
    }
    let m = Math.min(this.loose[a], (d - lim) * this.slumpRate);
    this.loose[a] -= m;
    if (this.loose[a] < 1e-9 && !this.standing) {
      const over = d - m * 2 - PACKED_TAN * len;
      if (over > 0) { const c = Math.min(this.packed[a], over * PACKED_RATE); this.packed[a] -= c; if (this.clay[a] > this.packed[a]) this.clay[a] = this.packed[a]; m += c; }
    }
    if (m < 1e-7) { this.loose[a] += m; return 0; }
    this.loose[b] += m; g[a] -= m; g[b] += m;
    this.turf[a] = 0; this.turf[b] = 0;
    if (m > 1e-3) { // sliding soil wears marks away: 5 cm of it hides them
      const wear = m * 5100;
      this.tread[a] = Math.max(0, this.tread[a] - wear); this.tread[b] = Math.max(0, this.tread[b] - wear);
    }
    return m;
  }
  slump(flip) {
    let moved = 0; const D = C * Math.SQRT2;
    for (let n = 0; n < N; n++) {
      const j = flip ? N - 1 - n : n;
      for (let o = 0; o < N; o++) {
        const i = flip ? N - 1 - o : o, k = j * N + i;
        if (i < N - 1) moved += this.slip(k, k + 1, C);
        if (j < N - 1) {
          moved += this.slip(k, k + N, C);
          if (i < N - 1) moved += this.slip(k, k + N + 1, D);
          if (i > 0) moved += this.slip(k, k + N - 1, D);
        }
      }
    }
    return moved;
  }
}

const cells = N, cellSize = C, cellArea = AREA, tick = DT;
export { cells as N, cellSize as C, cellArea as AREA, tick as DT };
