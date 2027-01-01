// Being in a machine: its keys, its own buttons, what it tells the player, and its sliders.
// Everything on the page that differs between machines belongs here. CLAUDE.md lists what else a new one needs.
import { FEEL } from '../feel.js';
import { $, say } from './page.js';

class Driver {
  tool = 'dig';  // the tool to pick up on getting in
  own = [];      // ids of controls that only show while in this machine
  keys = {};     // by what the key types, or by its place on the keyboard, such as KeyF
  rides = 'tracks'; // what it stands on
  sliders = [];  // [setting in the machine's tune, label]. Limits are in RANGES
  constructor(input) { this.input = input; }
  get machine() { return this.input.machines[this.id]; }
  // What the machine should do this tick. keys: { drive, turn, lift }, each -1, 0 or 1.
  controls({ drive, turn }) { return { drive, turn }; }
  refresh() {}   // the machine may have changed, by an undo
  arrive() { this.refresh(); } // a different world has been put in place
  watch() {}     // a few times a second, whether or not the player is in it
}

class DozerDriver extends Driver {
  id = 'dozer'; name = 'Bulldozer'; start = 'start'; gauge = 'blade';
  help = '<b>F</b> blade down, <b>R</b> blade up, <b>B</b> change blade, <b>Q</b> swing it';
  own = ['blade-type'];
  sliders = [['speed', 'Dozer speed (m/s)'], ['turnRate', 'Dozer turn rate'], ['loadDrag', 'Drag of load (N/m³)'], ['packing', 'Track packing']];
  blades = Object.keys(FEEL.blades);
  keys = {
    KeyF: () => { if (!this.input.sim.blade.down) this.input.mark(); }, // each push can be undone
    b: () => this.fit(this.blades[(this.blades.indexOf(this.machine.bladeId) + 1) % this.blades.length]),
    q: () => { if (this.machine.spec.angle) this.machine.swing(); else say('Only the angled blade swings. Press B to change blade.'); },
  };
  constructor(input) {
    super(input);
    const menu = $('blade-type');
    for (const id of this.blades) menu.add(new Option(FEEL.blades[id].name, id));
    menu.onchange = () => { this.fit(menu.value); menu.blur(); };
  }
  fit(id) { this.input.mark(); this.machine.fit(id); this.refresh(); say(FEEL.blades[id].hint); }
  refresh() { $('blade-type').value = this.machine.bladeId; }
  controls({ drive, turn, lift }) { return { drive, turn, blade: lift }; }
}

class ExcavatorDriver extends Driver {
  id = 'excavator'; name = 'Excavator'; start = 'digger'; gauge = 'scoop';
  help = '<b>Hold</b> to dig, <b>Space</b> to empty the bucket';
  tool = 'arm';
  own = ['t-arm', 'empty'];
  sliders = [['capacity', 'Bucket size (m³)'], ['digRate', 'Bucket dig rate (m³/s)'], ['swingRate', 'Swing rate (rad/s)']];
  keys = { ' ': () => this.empty() };
  constructor(input) {
    super(input);
    this.wasFull = false; // and has not been emptied since
    $('empty').onclick = () => this.empty();
  }
  controls({ drive, turn }) { const { tool, pointer } = this.input; return { drive, turn, aim: tool.aim, dig: !!tool.aim && !!pointer.held }; }
  empty() {
    if (this.input.sim.scoop.load <= 0) return say('The bucket is empty. Point where to dig and hold.');
    this.input.mark(); this.machine.empty();
  }
  arrive() { this.wasFull = this.machine.full; } // nothing new, so nothing to say
  watch() {
    const { load } = this.input.sim.scoop, { full } = this.machine;
    if (full && !this.wasFull) say('Full. Point at the ground or the truck and press Space, or Empty bucket.');
    if (this.wasFull && load === 0 && this.input.driver === this) say('Point where to dig and hold.');
    this.wasFull = load > 0 && (this.wasFull || full);
  }
}

class TruckDriver extends Driver {
  id = 'truck'; name = 'Dump truck'; start = 'truck'; rides = 'wheels'; gauge = 'bed';
  help = 'Hold <b>Space</b> to tip the bed. It steers with its front wheels, so it needs room to turn';
  tool = 'look';
  own = ['tip'];
  keys = { ' ': () => this.tipping() };
  sliders = [['speed', 'Truck speed (m/s)'], ['lock', 'Truck steering (rad)'], ['heavy', 'Weight of a full load']];
  constructor(input) {
    super(input);
    const button = $('tip'), { held } = input;
    button.onpointerdown = e => { button.setPointerCapture(e.pointerId); held.add('tip'); this.tipping(); };
    button.onpointerup = button.onlostpointercapture = () => held.delete('tip');
  }
  tipping() { if (this.input.sim.bed.load > 0) this.input.mark(); else say('The bed is empty. Fill it with the excavator or a silo.'); }
  controls({ drive, turn }) { const { held } = this.input; return { drive, turn, tip: held.has('Space') || held.has('tip') }; }
  get full() { return this.input.sim.bed.load > FEEL.truck.bed.capacity - 0.05; }
  arrive() { this.wasFull = this.full; } // nothing new, so nothing to say
  watch() {
    const { full } = this, empty = this.input.sim.bed.load === 0;
    if (this.wasFull && empty && this.input.driver === this) say('Empty. Let go to bring the bed down.');
    if (full && !this.wasFull) say('The truck is full. Drive it somewhere, then hold Space or Tip bed to empty it.');
    this.wasFull = !empty && (this.wasFull || full);
  }
}

export const DRIVERS = [DozerDriver, ExcavatorDriver, TruckDriver];
