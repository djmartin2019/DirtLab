// Dirt and water simulation. No rendering, no DOM: runs the same in a page or in Node.
// Each cell is a column: rock (fixed) + packed soil + loose soil + water, all in metres.
(function (root) {
  const N = 256;            // cells per side
  const C = 0.25;           // cell size, metres
  const AREA = C * C;
  const DT = 1 / 60;        // fixed tick
  const G = 9.81;
  const LOOSE_TAN = Math.tan(34 * Math.PI / 180); // angle of repose for loose soil
  const PACKED_TAN = 2.2;   // cut banks steeper than about 65 degrees crumble
  const LOOSE_RATE = 0.22;  // share of the excess moved per pair, per pass
  const PACKED_RATE = 0.04;
  const WATER_DAMP = 0.996;

  class Sim {
    constructor() {
      const f = () => new Float64Array(N * N);
      this.rock = f(); this.packed = f(); this.loose = f(); this.water = f();
      this.ground = f();    // cached rock + packed + loose
      this.fx = f(); this.fy = f(); // water flux to the right and down, m3/s
      this.turf = new Uint8Array(N * N);
      this.bucket = 0;
      this.parcels = [];    // soil in the air: {x,y,z,vx,vz,vy,vol}
      this.awake = true;
      this.ticks = 0;
      this.seed = 1;
    }
    rand() { // seeded, so runs are repeatable
      let t = (this.seed += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    refresh() {
      for (let i = 0; i < N * N; i++) this.ground[i] = this.rock[i] + this.packed[i] + this.loose[i];
    }
    // Call after building a scene: these totals are what every later tick must match.
    open() {
      this.refresh();
      this.soilStart = this.soil().total;
      this.waterStart = this.waterVolume();
      return this;
    }
    soil() {
      let s = 0, air = 0;
      for (let i = 0; i < N * N; i++) s += this.packed[i] + this.loose[i];
      for (const p of this.parcels) air += p.vol;
      s *= AREA;
      return { ground: s, bucket: this.bucket, air, total: s + this.bucket + air };
    }
    waterVolume() { let s = 0; for (let i = 0; i < N * N; i++) s += this.water[i]; return s * AREA; }
    soilDrift() { return this.soil().total - this.soilStart; }
    waterDrift() { return this.waterVolume() - this.waterStart; }

    brush(x, z, r, fn) {
      const x0 = Math.max(0, Math.floor((x - r) / C)), x1 = Math.min(N - 1, Math.ceil((x + r) / C));
      const z0 = Math.max(0, Math.floor((z - r) / C)), z1 = Math.min(N - 1, Math.ceil((z + r) / C));
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const dx = i * C - x, dz = j * C - z, q = (dx * dx + dz * dz) / (r * r);
        if (q < 1) fn(j * N + i, 1 - q);
      }
    }
    dig(x, z, r, depth) {
      this.brush(x, z, r, (k, w) => {
        let want = depth * w;
        const a = Math.min(want, this.loose[k]); this.loose[k] -= a; want -= a;
        const b = Math.min(want, this.packed[k]); this.packed[k] -= b;
        this.ground[k] = this.rock[k] + this.packed[k] + this.loose[k];
        this.bucket += (a + b) * AREA;
        if (a + b > 0) this.turf[k] = 0;
      });
      this.awake = true;
    }
    // Soil leaves the bucket as falling parcels, so it is "in the air" until it lands.
    dump(x, z, r, volume) {
      const v = Math.min(volume, this.bucket);
      if (v <= 0) return 0;
      const n = 6; this.bucket -= v;
      for (let i = 0; i < n; i++) {
        const a = this.rand() * 6.2832, d = Math.sqrt(this.rand()) * r * 0.55;
        const px = Math.min((N - 2) * C, Math.max(C, x + Math.cos(a) * d));
        const pz = Math.min((N - 2) * C, Math.max(C, z + Math.sin(a) * d));
        this.parcels.push({ x: px, z: pz, y: this.heightAt(px, pz) + 3 + this.rand() * 1.5, vy: -1, vol: v / n });
      }
      return v;
    }
    pour(x, z, r, depth) {
      let added = 0;
      this.brush(x, z, r, (k, w) => { this.water[k] += depth * w; added += depth * w * AREA; });
      this.waterStart += added; // new water enters the books
    }
    heightAt(x, z) {
      const i = Math.min(N - 1, Math.max(0, Math.round(x / C))), j = Math.min(N - 1, Math.max(0, Math.round(z / C)));
      return this.ground[j * N + i];
    }

    fall() {
      let keep = 0;
      for (const p of this.parcels) {
        p.vy -= G * DT; p.y += p.vy * DT;
        if (p.y > this.heightAt(p.x, p.z)) { this.parcels[keep++] = p; continue; }
        const ci = Math.round(p.x / C), cj = Math.round(p.z / C), d = p.vol / AREA / 9;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const k = (cj + b) * N + ci + a;
          this.loose[k] += d; this.ground[k] += d; this.turf[k] = 0;
        }
        this.awake = true;
      }
      this.parcels.length = keep;
    }
    // Compare one pair of columns and move soil downhill if the step is too steep.
    slip(a, b, len) {
      const g = this.ground;
      let d = g[a] - g[b];
      if (d < 0) { const t = a; a = b; b = t; d = -d; }
      const lim = LOOSE_TAN * len;
      if (d <= lim + 1e-4) return 0;
      let m = Math.min(this.loose[a], (d - lim) * LOOSE_RATE);
      this.loose[a] -= m;
      if (this.loose[a] < 1e-9) {
        const over = d - m * 2 - PACKED_TAN * len;
        if (over > 0) { const c = Math.min(this.packed[a], over * PACKED_RATE); this.packed[a] -= c; m += c; }
      }
      if (m < 1e-7) { this.loose[a] += m; return 0; }
      this.loose[b] += m; g[a] -= m; g[b] += m;
      this.turf[a] = 0; this.turf[b] = 0;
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
    // "Virtual pipes": neighbours exchange water in proportion to the difference in surface height.
    flow() {
      const { ground: g, water: w, fx, fy } = this, a = DT * G * C;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * N + i, h = g[k] + w[k];
        if (i < N - 1) { const e = k + 1; fx[k] = w[k] + w[e] > 0 ? fx[k] * WATER_DAMP + a * (h - g[e] - w[e]) : 0; }
        if (j < N - 1) { const e = k + N; fy[k] = w[k] + w[e] > 0 ? fy[k] * WATER_DAMP + a * (h - g[e] - w[e]) : 0; }
      }
      // A cell cannot give away more water than it holds.
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * N + i;
        const l = i ? fx[k - 1] : 0, u = j ? fy[k - N] : 0;
        const out = (Math.max(0, fx[k]) + Math.max(0, fy[k]) + Math.max(0, -l) + Math.max(0, -u)) * DT;
        const has = w[k] * AREA;
        if (out > has) {
          const s = has / out;
          if (fx[k] > 0) fx[k] *= s; if (fy[k] > 0) fy[k] *= s;
          if (l < 0) fx[k - 1] *= s; if (u < 0) fy[k - N] *= s;
        }
      }
      const q = DT / AREA;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = j * N + i;
        if (i < N - 1 && fx[k]) { const d = fx[k] * q; w[k] -= d; w[k + 1] += d; }
        if (j < N - 1 && fy[k]) { const d = fy[k] * q; w[k] -= d; w[k + N] += d; }
      }
      for (let k = 0; k < N * N; k++) if (w[k] < 0) { this.waterStart -= w[k] * AREA; w[k] = 0; } // rounding only, about 1e-18
    }
    step() {
      this.ticks++;
      if (this.parcels.length) this.fall();
      if (this.awake) this.awake = this.slump(this.ticks & 1) > 1e-5;
      this.flow();
    }

    save() {
      const c = {}; for (const k of ['packed', 'loose', 'water', 'fx', 'fy', 'turf']) c[k] = this[k].slice();
      c.parcels = this.parcels.map(p => ({ ...p }));
      c.bucket = this.bucket; c.soilStart = this.soilStart; c.waterStart = this.waterStart;
      return c;
    }
    load(c) {
      for (const k of ['packed', 'loose', 'water', 'fx', 'fy', 'turf']) this[k].set(c[k]);
      this.parcels = c.parcels.map(p => ({ ...p }));
      this.bucket = c.bucket; this.soilStart = c.soilStart; this.waterStart = c.waterStart;
      this.refresh(); this.awake = true;
    }
  }

  function flat(height = 4, rock = 1) {
    const s = new Sim(); s.rock.fill(rock); s.packed.fill(height - rock); s.turf.fill(1);
    return s.open();
  }
  // A pond on a hill, a pit below, and a ditch between them that stops just short of the water.
  const POND = { x: 19, z: 20, r: 7.5, level: 6.5 }, PIT = { x: 44, z: 42, r: 9 };
  function yard() {
    const s = new Sim(), smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    const L = Math.hypot(PIT.x - POND.x, PIT.z - POND.z), ux = (PIT.x - POND.x) / L, uz = (PIT.z - POND.z) / L;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * C, z = j * C, k = j * N + i;
      const bumps = 0.22 * Math.sin(x * 0.31 + 1) * Math.cos(z * 0.27) + 0.12 * Math.sin(x * 0.7 + z * 0.55);
      let h = 4 + bumps;
      const rp = Math.hypot(x - POND.x, z - POND.z), rq = Math.hypot(x - PIT.x, z - PIT.z);
      h += (7.1 - h) * smooth((17 - rp) / 6);
      h -= 3 * smooth((POND.r + 1 - rp) / 4.5);
      h -= 2.7 * smooth((PIT.r + 1 - rq) / 4);
      const t = (x - POND.x) * ux + (z - POND.z) * uz, off = Math.abs((x - POND.x) * uz - (z - POND.z) * ux);
      if (t > 11.2 && t < L - 4) h = Math.min(h, 4.3 - (t - 11.2) * 0.06 + Math.max(0, off - 0.9) * 1.3);
      s.rock[k] = 0.9 + 0.35 * Math.sin(x * 0.18) * Math.sin(z * 0.21 + 2);
      s.packed[k] = Math.max(0, h - s.rock[k]);
      s.turf[k] = t > 10.6 && t < L && off < 2.4 || rq < PIT.r - 0.5 ? 0 : 1;
      if (rp < POND.r + 2) s.water[k] = Math.max(0, POND.level - h);
      const pile = 2.6 - Math.hypot(x - 47, z - 21) * 0.62;
      if (pile > 0) { s.loose[k] = pile; s.turf[k] = 0; }
    }
    return s.open();
  }

  const api = { Sim, flat, yard, N, C, AREA, DT, LOOSE_TAN, POND, PIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DirtSim = api;
})(typeof self !== 'undefined' ? self : globalThis);
