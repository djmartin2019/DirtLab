// The player's controls. Holds the current tool, machine and map, and sends keys and buttons to them.
import { SCENARIOS } from '../scenarios.js';
import { FEEL } from '../feel.js';
import { $, say } from './page.js';
import { History } from './history.js';
import { CameraRig } from './rig.js';
import { Pointer } from './pointer.js';
import { TOOLS } from './tools.js';
import { Prompt } from './prompt.js';
import { Build } from './build.js';
import { Move } from './move.js';
import { DRIVERS } from './drivers.js';
import { Keeper } from './keeper.js';
import { BrowserStore } from './store.js';

const HOLD = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF', 'Space']);
const SURE = 3000; // ms to press Reset again
const BARS = { size: $('size').parentNode, kit: $('kit') };

export class Input {
  // machines: by name, such as { dozer, excavator }
  constructor(canvas, sim, machines, view, map) {
    Object.assign(this, { sim, machines, view, map });
    this.rates = { ...FEEL.brush }; // the tuning panel changes this copy
    this.held = new Set();          // keys that do something for as long as they are down
    this.history = new History([sim, ...Object.values(machines)], { changed: () => { $('undo').disabled = this.history.empty; } });
    this.keeper = new Keeper({ sim, ...machines }, new BrowserStore());
    this.keeper.failed = () => say('This browser is not letting the lab save. Your world will be gone when you close the page.');
    this.visit = 0;                 // goes up each time a different world is put in place
    this.rig = new CameraRig(view);
    this.pointer = new Pointer(canvas, this.rig, { holds: e => this.tool.holds && !(e.pointerType === 'touch' && this.tool.constructor.taps && this.prompt.tap(e.clientX, e.clientY)) && this.tool.takes(e.clientX, e.clientY), released: () => this.tool.released() });
    this.prompt = new Prompt(this);
    this.tools = {};
    for (const [id, Kind] of Object.entries({ ...TOOLS, build: Build, move: Move })) this.tools[id] = new Kind(this);
    this.tool = this.tools.dig;
    this.drivers = DRIVERS.map(Kind => new Kind(this));
    this.driver = this.drivers[0];
    this.keys = {
      x: () => this.board(this.drivers[(this.drivers.indexOf(this.driver) + 1) % this.drivers.length]),
      t: () => this.flip(),
      g: () => this.prompt.key(),
      c: () => this.rig.overview(),
      v: () => { const { photo } = view; photo.on = !photo.on; document.body.classList.toggle('plain', !photo.on); say(photo.on ? 'Photo look.' : 'Plain look.'); },
    };
    ['dig', 'dump', 'water', 'look', 'build', 'arm', 'move'].forEach((id, i) => { this.keys[i + 1] = () => { if (!$('t-' + id).hidden) this.choose(id); }; });
    this.wirePage();
    this.showDriver();
  }
  get machine() { return this.driver.machine; }

  wirePage() {
    for (const d of this.drivers) $('machine').add(new Option(d.name, d.id));
    for (const m of SCENARIOS) $('map').add(new Option(m.name, m.id));
    $('machine').onchange = () => { this.board(this.drivers.find(d => d.id === $('machine').value)); $('machine').blur(); };
    $('map').onchange = () => { this.openMap(SCENARIOS.find(m => m.id === $('map').value)); $('map').blur(); };
    $('tools').addEventListener('click', e => { if (e.target.dataset.t) this.choose(e.target.dataset.t); });
    $('undo').onclick = () => this.undo();
    $('reset').onclick = () => this.reset();
    $('flip').onclick = () => this.flip();
    addEventListener('keydown', e => this.keydown(e));
    addEventListener('keyup', e => this.held.delete(e.code));
    addEventListener('blur', () => { this.held.clear(); this.pointer.drop(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.keeper.leave(); });
    addEventListener('pagehide', () => this.keeper.leave());
  }
  wireSound(sound) {
    const show = () => { $('sound').textContent = sound.on ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', sound.on); };
    const flip = this.keys.m = () => { sound.toggle(); show(); };
    $('sound').onclick = () => { flip(); $('sound').blur(); };
    show();
  }
  keydown(e) {
    if (e.target.closest?.('.lil-gui')) return; // typing a number in the tuning panel
    if (e.target.tagName === 'SELECT' && e.key.length === 1) { e.preventDefault(); e.target.blur(); } // letters drive; they must not pick from a list
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this.undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (HOLD.has(e.code)) {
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
    this.tool.left();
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

  // ---------- undo and maps. Changing map can be undone like anything else.
  mark() { this.history.mark(this.map); this.keeper.touch(performance.now()); }
  undo() {
    const map = this.history.next;
    if (!map) return;
    this.visit++; // so that a map still being fetched does not open over this
    if (map !== this.map) this.keeper.leave();
    this.history.back();
    for (const d of this.drivers) d.refresh();
    if (map !== this.map) { this.showMap(map); this.rig.arrive(map); }
    this.keeper.touch(performance.now());
  }
  showMap(map) {
    this.map = map; this.view.dress(map); this.keeper.id = map.id; $('map').value = map.id; history.replaceState(null, '', '#' + map.id); say(map.hint); // the address remembers it
  }
  // Go to a map, as the player left it. The one being left is kept.
  async openMap(map) {
    const visit = ++this.visit, record = await this.keeper.read(map.id);
    if (visit !== this.visit) return; // they have gone somewhere else since
    this.keeper.leave(); this.history.mark(this.map);
    this.enter(map, record);
  }
  // The first map, as the page opens.
  async begin() { this.enter(this.map, await this.keeper.read(this.map.id), !matchMedia('(prefers-reduced-motion:reduce)').matches); }
  // Put a map in place: from a saved record if there is a good one, or new. opening: show the park first.
  enter(map, record, opening = false) {
    this.visit++;
    const kept = this.keeper.restore(record);
    if (!kept) {
      this.keeper.worked = false; this.keeper.clear();
      this.sim.load(map.build().save());
      for (const d of this.drivers) d.machine.place(map[d.start]);
    }
    else for (const d of this.drivers) if (this.keeper.missing.includes(d.id)) d.machine.place(map[d.start]); // saved before there was one
    for (const d of this.drivers) d.arrive();
    this.showMap(map); this.rig.arrive(map, opening);
    if (kept) say('Welcome back. Everything is as you left it.');
  }
  // Start the map over. It takes two presses, because this also throws away what was kept.
  reset() {
    const button = $('reset'), calm = () => { clearTimeout(this.sure); this.sure = null; button.textContent = 'Reset'; };
    if (!this.sure) { button.textContent = 'Sure?'; say('Press again to start this map over.'); this.sure = setTimeout(calm, SURE); return; }
    calm();
    this.history.mark(this.map); this.keeper.forget();
    this.enter(this.map);
  }

  // ---------- called by the loop
  get driving() { const axis = (plus, minus) => this.held.has(plus) - this.held.has(minus); return { drive: axis('KeyW', 'KeyS'), turn: axis('KeyA', 'KeyD'), lift: axis('KeyR', 'KeyF') }; }
  // What the camera focuses on: the ground under the tool, or else the machine. While driving, a mouse left lying somewhere does not pull focus.
  get subject() { return (!this.rig.following || this.pointer.held) && this.tool.cursor || this.machine.pose(); }
  // Once per frame.
  steerCamera(seconds) { const { drive, turn } = this.driving; this.rig.steer(this.machine, drive || turn, !this.pointer.steering, seconds); }
  // Once per simulation tick, before the sim's own. The machine nobody is in just stands there.
  tick(now) {
    this.tool.act(now);
    for (const d of this.drivers) { const carry = this.tool === this.tools.move && this.tool.carrying(d.machine); d.machine.step(carry ? { carry } : d === this.driver ? d.controls(this.driving) : {}); }
    if (this.held.size || this.pointer.held) this.keeper.touch(now);
    else if (this.sim.awake || this.sim.parcels.length) this.keeper.stir(now);
  }
}
