// Starts the lab and runs the loop: input, fixed ticks, drawing, and the soil ledger.
import { N, C, DT, PIT } from '../sim.js';
import { SCENARIOS } from '../scenarios.js';
import { loadPhysics, Dozer } from '../vehicle.js';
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
  const sim = map.build(), dozer = new Dozer(sim, map.start);
  const view = createView(canvas, sim, dozer), input = createInput(canvas, sim, dozer, view, say, map);
  createPanel(document.querySelector('main'), sim, dozer, input.rates);

  let then = performance.now(), debt = 0, frame = 0, flooded = false, tipped = false, full = false, open = false, found = 0;
  function books() {
    const s = sim.soil();
    $('bucket').textContent = s.bucket.toFixed(1) + ' m³';
    $('air').textContent = s.air.toFixed(1) + ' m³';
    $('blade').textContent = s.blade.toFixed(1) + ' m³';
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
    if (!flooded && input.map.id === 'yard' && sim.water[Math.round(PIT.z / C) * N + Math.round(PIT.x / C)] > 0.15) {
      flooded = true; say('The pit is filling. Now dump soil in the ditch to dam it.');
    }
  }
  function watchDozer() { // say so once, each time it goes over
    if (dozer.tipped() && !tipped) say('The dozer is on its side. Press T or Flip.');
    if (!dozer.tipped() && tipped) say('Back on its tracks.');
    tipped = dozer.tipped();
  }
  function loop(now) {
    const seconds = Math.min((now - then) / 1000, 0.1); then = now;
    debt = Math.min(debt + seconds, DT * 3);
    input.steerCamera(seconds); view.look(seconds, input.following);
    while (debt >= DT) { input.act(now); dozer.step(input.driving()); sim.step(); debt -= DT; }
    view.draw(input.cursor, input.radius(), input.planned());
    if (frame++ % 6 === 0) { books(); watchDozer(); }
    requestAnimationFrame(loop);
  }
  window.lab = { sim, dozer, cam: view.cam }; // for poking at from the console
  requestAnimationFrame(loop);
}
