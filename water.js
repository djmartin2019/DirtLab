// The water on the ground: how deep it is in each column, and how it flows. No rendering, no DOM.
import * as grid from './ground.js';
import { FEEL } from './feel.js';
import { hoseStart } from './hose.js';

const { N, C, AREA, DT } = grid; // local copies: flow() takes about 30% longer on imported ones
const G = 9.81;

export class Water {
  constructor(land) {
    const f = () => new Float64Array(N * N);
    this.land = land;                // a Ground
    this.depth = f();                // metres
    this.fx = f(); this.fy = f();    // flux to the right and down, m3/s
    this.springs = [];               // places water keeps coming from: {x, z, r, rate: m3/s, left: m3, off, group}. A player's hose has no rate of its own, and uses hoseRate
    this.drains = [];                // places it goes: {x, z, r, y: height of the drain, group}
    this.expected = 0;               // what volume() should be. Only pour() adds to it, and only drain() takes away
    this.hoseRate = FEEL.sim.hoseRate; this.drainRate = FEEL.sim.drainRate; // m3/s
    this.damp = FEEL.sim.waterDamp;
  }
  volume() { let s = 0; for (let i = 0; i < N * N; i++) s += this.depth[i]; return s * AREA; }
  drift() { return this.volume() - this.expected; }

  pour(x, z, r, depth) {
    let added = 0;
    this.land.brush(x, z, r, (k, w) => { this.depth[k] += depth * w; added += depth * w * AREA; });
    this.expected += added; // new water enters the books
    return added;
  }
  runSprings() {
    for (const p of this.springs) if (p.left > 0 && !p.off) {
      const v = Math.min(p.left, (p.rate ?? this.hoseRate) * DT);
      p.left = Math.max(0, p.left - this.pour(p.x, p.z, p.r, v / (Math.PI * p.r * p.r / 2))); // the brush averages half its depth
      if (p.left < 1e-3) p.left = 0;
    }
  }
  // Take up to `most` m3 of the water standing over a drain. Soil heaped on it plugs it. Returns what went.
  drain(p, most) {
    const { land, depth } = this, open = [];
    p.y = Math.min(p.y, land.heightAt(p.x, p.z)); // it sinks if the ground goes from under it
    let over = 0, gone = 0;
    land.brush(p.x, p.z, p.r, k => { if (depth[k] > 0 && land.ground[k] < p.y + FEEL.drain.plug) { open.push(k); over += depth[k] * AREA; } });
    const share = Math.min(1, most / over);
    for (const k of open) { const d = depth[k] * share; depth[k] -= d; gone += d * AREA; }
    this.expected -= gone; // and out of the books
    return gone;
  }
  // Take a spring or a drain somewhere else, as it is.
  move(p, x, z, y = p.y) { if (this.springs.includes(p)) p.from ??= hoseStart(p); p.x = x; p.z = z; if (y !== undefined) p.y = y; }
  // "Virtual pipes": neighbours exchange water in proportion to the difference in surface height.
  flow() {
    const { depth: w, fx, fy } = this, g = this.land.ground, a = DT * G * C, damp = this.damp;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, h = g[k] + w[k];
      if (i < N - 1) { const e = k + 1; fx[k] = w[k] + w[e] > 0 ? fx[k] * damp + a * (h - g[e] - w[e]) : 0; }
      if (j < N - 1) { const e = k + N; fy[k] = w[k] + w[e] > 0 ? fy[k] * damp + a * (h - g[e] - w[e]) : 0; }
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
    for (let k = 0; k < N * N; k++) if (w[k] < 0) { this.expected -= w[k] * AREA; w[k] = 0; } // rounding only, about 1e-18
  }
  step() {
    if (this.springs.length) this.runSprings();
    for (const p of this.drains) this.drain(p, this.drainRate * DT);
    this.flow();
  }

  save() { return { depth: this.depth.slice(), fx: this.fx.slice(), fy: this.fy.slice(), springs: this.springs.map(p => ({ ...p })), drains: this.drains.map(p => ({ ...p })), expected: this.expected }; }
  load(c) {
    for (const k of ['depth', 'fx', 'fy']) this[k].set(c[k]);
    this.springs = c.springs.map(p => ({ ...p })); this.drains = (c.drains ?? []).map(p => ({ ...p })); // older saves have none
    this.expected = c.expected;
  }
}
