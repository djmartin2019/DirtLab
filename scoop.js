// The soil side of the excavator's bucket. excavator.js decides where it goes.
import { N, C, AREA } from './ground.js';
import { FEEL } from './feel.js';

export class Scoop {
  constructor(sim) {
    this.sim = sim;
    this.load = 0; // m3
  }
  // Take up to `volume` of the soil above `floor` in a patch. Clay comes up slower.
  dig(x, z, heading, length, width, floor, volume) {
    const { sim } = this; let above = 0;
    sim.patch(x, z, heading, length, width, k => { above += Math.max(0, Math.min(sim.ground[k] - floor, sim.loose[k] + sim.packed[k])) * AREA; });
    if (above <= 0 || volume <= 0) return;
    const share = Math.min(1, volume / above);
    sim.patch(x, z, heading, length, width, k => {
      const want = (sim.ground[k] - floor) * share;
      if (want <= 0) return;
      const l = Math.min(want, sim.loose[k]), d = Math.min(want - l, sim.packed[k] - sim.clay[k]), c = Math.min((want - l - d) * FEEL.clay.dig, sim.clay[k]);
      if (l + d + c <= 0) return;
      sim.take(k, l, d + c);
      this.load += (l + d + c) * AREA;
    });
  }
  // Tip up to `volume` out at a point. It falls from there.
  tip(x, y, z, volume) {
    const { sim } = this, v = Math.min(volume, this.load), keep = q => Math.min((N - 2) * C, Math.max(C, q)), n = 4;
    if (v <= 0) return;
    this.load -= v;
    for (let i = 0; i < n; i++) sim.parcels.push({ x: keep(x + sim.rand() - 0.5), z: keep(z + sim.rand() - 0.5), y: y + sim.rand() * 0.4, vy: 0, vol: v / n });
  }
}
