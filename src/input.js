// The player's controls. Holds the current tool, machine and map, and sends keys and buttons to them.
import { SCENARIOS } from '../scenarios.js';
import { FEEL } from '../feel.js';
import { $, say } from './page.js';
import { History } from './history.js';
import { CameraRig } from './rig.js';
import { Pointer } from './pointer.js';
import { TOOLS } from './tools.js';
import { Build } from './build.js';
import { DRIVERS } from './drivers.js';

const DRIVING = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF']);
const BARS = { size: $('size').parentNode, kit: $('kit') };

export class Input {
  // machines: by name, such as { dozer, excavator }
  constructor(canvas, sim, machines, view, map) {
    Object.assign(this, { sim, machines, view, map });
    this.rates = { ...FEEL.brush }; // the tuning panel changes this copy
    this.held = new Set();          // driving keys that are down
    this.history = new History([sim, ...Object.values(machines)], { changed: () => { $('undo').disabled = this.history.empty; } });
    this.rig = new CameraRig(view);
    this.pointer = new Pointer(canvas, this.rig, { holds: () => this.tool.holds, released: () => this.tool.released() });
    this.tools = {};
    for (const [id, Kind] of Object.entries({ ...TOOLS, build: Build })) this.tools[id] = new Kind(this);
    this.tool = this.tools.dig;
    this.drivers = DRIVERS.map(Kind => new Kind(this));
    this.driver = this.drivers[0];
    this.keys = {
      x: () => this.board(this.drivers[(this.drivers.indexOf(this.driver) + 1) % this.drivers.length]),
      t: () => this.flip(),
      g: () => { if (sim.silos.length) this.gate(); },
      c: () => this.rig.overview(this.map),
    };
    ['dig', 'dump', 'water', 'look', 'build', 'arm'].forEach((id, i) => { this.keys[i + 1] = () => { if (!$('t-' + id).hidden) this.choose(id); }; });
    this.wirePage();
    this.showDriver(); this.showMap(map); this.rig.overview(map);
  }
  get machine() { return this.driver.machine; }

  wirePage() {
    for (const d of this.drivers) $('machine').add(new Option(d.name, d.id));
    for (const m of SCENARIOS) $('map').add(new Option(m.name, m.id));
    $('machine').onchange = () => { this.board(this.drivers.find(d => d.id === $('machine').value)); $('machine').blur(); };
    $('map').onchange = () => { this.mark(); this.openMap(SCENARIOS.find(m => m.id === $('map').value)); $('map').blur(); };
    $('tools').addEventListener('click', e => { if (e.target.dataset.t) this.choose(e.target.dataset.t); });
    $('undo').onclick = () => this.undo();
    $('reset').onclick = () => { this.mark(); this.openMap(this.map); };
    $('flip').onclick = () => this.flip();
    $('gate').onclick = () => { this.gate(); $('gate').blur(); };
    addEventListener('keydown', e => this.keydown(e));
    addEventListener('keyup', e => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
  }
  keydown(e) {
    if (e.target.closest?.('.lil-gui')) return; // typing a number in the tuning panel
    if (e.target.tagName === 'SELECT' && e.key.length === 1) { e.preventDefault(); e.target.blur(); } // letters drive; they must not pick from a list
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this.undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (DRIVING.has(e.code)) {
      this.held.add(e.code);
      if (/Key[WASD]/.test(e.code) && !this.rig.following) this.rig.follow();
    }
    const keys = { ...this.keys, ...this.tool.keys, ...this.driver.keys }, action = keys[e.key] ?? keys[e.code];
    if (!action) return;
    if (e.key === ' ') { e.preventDefault(); if (e.target !== document.body) e.target.blur?.(); } // not a click on whichever button was used last
    if (!e.repeat) action();
  }

  // ---------- tools and machines
  choose(id) {
    this.tool = this.tools[id];
    for (const b of document.querySelectorAll('[data-t]')) b.setAttribute('aria-pressed', b.dataset.t === id);
    for (const name in BARS) BARS[name].hidden = name !== this.tool.bar;
    this.tool.chosen();
  }
  // Get into a machine.
  board(driver) {
    this.driver = driver;
    this.rig.follow(); this.showDriver();
    this.choose(driver.tool);
  }
  showDriver() {
    $('machine').value = this.driver.id; $('help').innerHTML = this.driver.help;
    for (const d of this.drivers) for (const id of d.own) $(id).hidden = d !== this.driver;
  }
  flip() { this.mark(); this.machine.flip(); }
  gate() {
    const { sim } = this;
    if (!sim.silos.some(o => o.held > 0)) return say('The silo is empty. Push dirt onto the grate to fill it.');
    this.mark(); sim.gate();
  }

  // ---------- undo and maps. Changing map can be undone like anything else.
  mark() { this.history.mark(this.map); }
  undo() {
    const map = this.history.back();
    if (!map) return;
    for (const d of this.drivers) d.refresh();
    if (map !== this.map) { this.showMap(map); this.rig.overview(map); }
  }
  showMap(map) { this.map = map; $('map').value = map.id; history.replaceState(null, '', '#' + map.id); say(map.hint); } // the address remembers it
  openMap(map) {
    this.sim.load(map.build().save());
    for (const d of this.drivers) d.machine.place(map[d.start]);
    this.showMap(map); this.rig.overview(map);
  }

  // ---------- called by the loop
  get driving() { const axis = (plus, minus) => this.held.has(plus) - this.held.has(minus); return { drive: axis('KeyW', 'KeyS'), turn: axis('KeyA', 'KeyD'), lift: axis('KeyR', 'KeyF') }; }
  // Once per frame.
  steerCamera(seconds) { const { drive, turn } = this.driving; this.rig.steer(this.machine, drive || turn, !this.pointer.steering, seconds); }
  // Once per simulation tick, before the sim's own. The machine nobody is in just stands there.
  tick(now) {
    this.tool.act(now);
    for (const d of this.drivers) d.machine.step(d === this.driver ? d.controls(this.driving) : {});
  }
}
