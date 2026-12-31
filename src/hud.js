// What the page tells the player: the soil ledger, and a word when something happens.
import { N, C } from '../sim.js';
import { PIT } from '../scenarios.js';
import { $, say } from './page.js';

const show = (id, volume) => { $(id).textContent = volume.toFixed(1) + ' m³'; };

export class Hud {
  constructor(sim, input) {
    this.sim = sim; this.input = input;
    this.was = {}; // how each thing being watched was last time
  }
  // Whether something just became true, or just stopped being true.
  begins(name, now) { const before = this.was[name]; this.was[name] = now; return now && !before; }
  ends(name, now) { const before = this.was[name]; this.was[name] = now; return !now && !!before; }

  update() {
    this.ledger();
    for (const d of this.input.drivers) d.watch();
    this.watchSilos(); this.watchGround(); this.watchTilt();
  }
  ledger() {
    const { sim, input } = this, s = sim.soil();
    for (const id of ['bucket', 'air', 'machines']) show(id, s[id]);
    $('machines').parentNode.hidden = !sim.machines.length;
    for (const d of input.drivers) { show(d.gauge, s[d.gauge]); $(d.gauge).parentNode.hidden = input.driver !== d && s[d.gauge] < 0.05; }
    $('soil').textContent = Math.round(s.ground).toLocaleString('en-US') + ' m³';
    $('drift').textContent = Math.abs(s.total - sim.soilStart).toFixed(3);
  }
  watchSilos() {
    const { silos } = this.sim, open = silos.some(o => o.open), label = open ? 'Shut silo' : 'Open silo';
    $('gate').hidden = !silos.length; if ($('gate').textContent !== label) $('gate').textContent = label;
    if (this.begins('full', silos.some(o => o.held > o.silo.capacity - 0.2))) say('The silo is full. Press G to open it.');
    if (this.ends('open', open) && silos.length && silos.every(o => o.held < 0.2)) say('Now level it with the blade and drive across. The tracks pack it down.');
  }
  watchGround() {
    const { sim, input } = this, { gems } = sim, found = sim.uncovered();
    if (this.begins('diamond', found > 0)) say('Diamonds! There are more down here.');
    if (this.begins('diamonds', found > 0 && found === gems.length)) say('That is every diamond. What a hole!');
    const flooded = this.was.flooded || input.map.id === 'yard' && sim.water.depth[Math.round(PIT.z / C) * N + Math.round(PIT.x / C)] > 0.15;
    if (this.begins('flooded', flooded)) say('The pit is filling. Now dump soil in the ditch to dam it.'); // only the first time
  }
  watchTilt() {
    const { id, machine } = this.input.driver, over = machine.tipped(), name = 'tipped ' + id;
    if (this.was[name] && !over) say('Back on its tracks.');
    if (this.begins(name, over)) say('It is on its side. Press T or Flip.');
  }
}
