// Starts the lab and runs the loop: input, fixed ticks, drawing and the ledger.
import { DT } from '../sim.js';
import { SCENARIOS } from '../scenarios.js';
import { loadPhysics } from '../tracked.js';
import { Dozer } from '../dozer.js';
import { Excavator } from '../excavator.js';
import { $, say } from './page.js';
import { createView } from './view.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { createPanel } from './panel.js';

const canvas = $('view');

if (document.createElement('canvas').getContext('webgl2')) loadPhysics().then(start).catch(e => { say('The lab could not start. See the console.'); throw e; });
else say('This needs WebGL 2, which this browser has turned off.');

async function start() {
  const map = SCENARIOS.find(m => '#' + m.id === location.hash) || SCENARIOS[0], sim = map.build();
  const dozer = new Dozer(sim, map.start), excavator = new Excavator(sim, map.digger), machines = { dozer, excavator };
  for (const m of Object.values(machines)) m.others = Object.values(machines).filter(o => o !== m);
  const view = createView(canvas, sim, machines), input = new Input(canvas, sim, machines, view, map), hud = new Hud(sim, input);
  createPanel(document.querySelector('main'), sim, input);
  await input.begin();

  let then = performance.now(), debt = 0, frame = 0;
  function loop(now) {
    const seconds = Math.min((now - then) / 1000, 0.1); then = now;
    debt = Math.min(debt + seconds, DT * 3);
    input.steerCamera(seconds); view.look(seconds, input.rig.following, input.subject); input.prompt.update(performance.now());
    while (debt >= DT) { input.tick(now); sim.step(); debt -= DT; }
    const { tool } = input;
    view.draw(tool.cursor, tool.radius, tool.planned());
    if (frame++ % 6 === 0) { hud.update(); input.keeper.tick(now); }
    requestAnimationFrame(loop);
  }
  window.lab = { sim, dozer, excavator, cam: view.cam, view, input, keeper: input.keeper }; // for poking at from the console
  requestAnimationFrame(loop);
}
