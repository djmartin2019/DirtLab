// Starts the lab and runs the loop: input, fixed ticks, drawing and the ledger.
import { DT } from '../sim.js';
import { SCENARIOS } from '../scenarios.js';
import { loadPhysics } from '../tracked.js';
import { Dozer } from '../dozer.js';
import { Excavator } from '../excavator.js';
import { Truck } from '../truck.js';
import { $, say } from './page.js';
import { createView } from './view.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { createPanel } from './panel.js';
import { Sound } from './sound.js';
import { Ears } from '../mix.js';
import { FEEL } from '../feel.js';

const canvas = $('view');

if (document.createElement('canvas').getContext('webgl2')) loadPhysics().then(start).catch(e => { say('The lab could not start. See the console.'); throw e; });
else say('This needs WebGL 2, which this browser has turned off.');

async function start() {
  const map = SCENARIOS.find(m => '#' + m.id === location.hash) || SCENARIOS[0], sim = map.build();
  const dozer = new Dozer(sim, map.start), excavator = new Excavator(sim, map.digger), truck = new Truck(sim, map.truck), machines = { dozer, excavator, truck };
  for (const m of Object.values(machines)) m.others = Object.values(machines).filter(o => o !== m);
  const view = createView(canvas, sim, machines), input = new Input(canvas, sim, machines, view, map), hud = new Hud(sim, input), ears = new Ears(sim, machines), sound = new Sound();
  createPanel(document.querySelector('main'), sim, input, sound); input.wireSound(sound);
  await input.begin();

  // How loud each thing is from where the camera looks, and on which side.
  function around() {
    const near = (x, z, far) => Math.exp(-Math.hypot(x - view.cam.x, z - view.cam.z) / (far + view.cam.dist * 0.4)), place = { belt: 0 };
    for (const id in machines) { const p = machines[id].pose(), own = machines[id] === input.machine; place[id] = { loud: (own ? 1 : FEEL.sound.other) * near(p.x, p.z, own ? 60 : 14), side: view.across(p) * 0.6 }; }
    for (const m of sim.machines) if (!m.stuck) place.belt = Math.max(place.belt, near(m.belt.grate.x, m.belt.grate.z, 8));
    return place;
  }
  let then = performance.now(), debt = 0, frame = 0;
  function loop(now) {
    const seconds = Math.min((now - then) / 1000, 0.1); then = now;
    debt = Math.min(debt + seconds, DT * 3);
    input.steerCamera(seconds); view.look(seconds, input.rig.following, input.subject); input.prompt.update(performance.now());
    while (debt >= DT) { input.tick(now); sim.step(); debt -= DT; }
    const { tool } = input, heard = ears.listen(seconds);
    view.hold(seconds, tool.hand); view.stir(seconds, heard); sound.update(heard, view.cam.dist, around());
    view.draw(tool.cursor, tool.radius, tool.planned());
    if (frame++ % 6 === 0) { hud.update(); input.keeper.tick(now); }
    requestAnimationFrame(loop);
  }
  window.lab = { sim, dozer, excavator, truck, cam: view.cam, view, input, keeper: input.keeper, ears, sound }; // for poking at from the console
  requestAnimationFrame(loop);
}
