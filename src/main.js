// Starts the lab and runs the loop: input, fixed ticks, drawing, and the soil ledger.
import { N, C, DT } from '../sim.js';
import { SCENARIOS, PIT } from '../scenarios.js';
import { loadPhysics } from '../tracked.js';
import { Dozer } from '../dozer.js';
import { Excavator } from '../excavator.js';
import { createView } from './view.js';
import { createInput } from './input.js';
import { createPanel } from './panel.js';

const $ = id => document.getElementById(id);
const say = text => { $('hint').textContent = text; };
const canvas = $('view');

if (document.createElement('canvas').getContext('webgl2')) loadPhysics().then(start).catch(e => { say('The lab could not start. See the console.'); throw e; });
else say('This needs WebGL 2, which this browser has turned off.');

function start() {
  const map = SCENARIOS.find(m => '#' + m.id === location.hash) || SCENARIOS[0];
  const sim = map.build(), dozer = new Dozer(sim, map.start), excavator = new Excavator(sim, map.digger), machines = { dozer, excavator };
  dozer.others = [excavator]; excavator.others = [dozer];
  const view = createView(canvas, sim, machines), input = createInput(canvas, sim, machines, view, say, map);
  createPanel(document.querySelector('main'), sim, machines, input.rates);

  let then = performance.now(), debt = 0, frame = 0, flooded = false, tipped = false, full = false, open = false, found = 0, loaded = false;
  function books() {
    const s = sim.soil();
    $('bucket').textContent = s.bucket.toFixed(1) + ' m³';
    $('air').textContent = s.air.toFixed(1) + ' m³';
    $('blade').textContent = s.blade.toFixed(1) + ' m³'; $('blade').parentNode.hidden = input.machine !== dozer && s.blade < 0.05;
    $('scoop').textContent = s.scoop.toFixed(1) + ' m³'; $('scoop').parentNode.hidden = input.machine !== excavator && s.scoop < 0.05;
    if (excavator.full && !loaded) say('Full. Point where you want it and press Space, or Empty bucket.');
    if (loaded && s.scoop === 0 && input.machine === excavator) say('Point where to dig and hold.');
    loaded = s.scoop > 0 && (loaded || excavator.full);
    $('machines').textContent = s.machines.toFixed(1) + ' m³'; $('machines').parentNode.hidden = !sim.machines.length;
    const { silos } = sim, nowOpen = silos.some(o => o.open), label = nowOpen ? 'Shut silo' : 'Open silo';
    $('gate').hidden = !silos.length; if ($('gate').textContent !== label) $('gate').textContent = label;
    const nowFull = silos.some(o => o.held > o.silo.capacity - 0.2);
    if (nowFull && !full) say('The silo is full. Press G to open it.');
    if (open && silos.length && !nowOpen && silos.every(o => o.held < 0.2)) say('Now level it with the blade and drive across. The tracks pack it down.');
    full = nowFull; open = nowOpen;
    $('soil').textContent = Math.round(s.ground).toLocaleString('en-US') + ' m³';
    $('drift').textContent = Math.abs(sim.soilDrift()).toFixed(3);
    const seen = sim.uncovered();
    if (seen && !found) say('Diamonds! There are more down here.');
    if (seen > found && seen === sim.gems.length) say('That is every diamond. What a hole!');
    found = seen;
    if (!flooded && input.map.id === 'yard' && sim.water.depth[Math.round(PIT.z / C) * N + Math.round(PIT.x / C)] > 0.15) {
      flooded = true; say('The pit is filling. Now dump soil in the ditch to dam it.');
    }
  }
  function watchTilt() { // say so once, each time it goes over
    const now = input.machine.tipped();
    if (now && !tipped) say('It is on its side. Press T or Flip.');
    if (!now && tipped) say('Back on its tracks.');
    tipped = now;
  }
  function loop(now) {
    const seconds = Math.min((now - then) / 1000, 0.1); then = now;
    debt = Math.min(debt + seconds, DT * 3);
    input.steerCamera(seconds); view.look(seconds, input.following);
    while (debt >= DT) { input.act(now); for (const m of [dozer, excavator]) m.step(input.controls(m)); sim.step(); debt -= DT; }
    view.draw(input.cursor, input.radius(), input.planned());
    if (frame++ % 6 === 0) { books(); watchTilt(); }
    requestAnimationFrame(loop);
  }
  window.lab = { sim, dozer, excavator, cam: view.cam }; // for poking at from the console
  requestAnimationFrame(loop);
}
