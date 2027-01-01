// Keeps the player's world between visits, one save for each map. Knows nothing about the page or where saves are stored.
import { N } from '../sim.js';

// Raise this when an older save could no longer be loaded. Saves with another number are ignored.
const FORMAT = 1;
const PAUSE = 2000;    // ms without play before it saves
const LONGEST = 20000; // ms it goes without saving while the player keeps busy

export class Keeper {
  // parts: things with save() and load(), by name, in the order to load them.
  // store: read(id), write(id, record) and remove(id), all async, which copy what they are given.
  constructor(parts, store) {
    this.parts = parts; this.store = store;
    this.id = null;        // the map being played
    this.worked = false;   // whether the player has done anything here worth keeping
    this.since = null;     // when the oldest change that is not saved was made
    this.last = 0;         // when the newest was
    this.played = null;    // when the player last did something that is not saved
    this.missing = [];     // parts that the last record loaded did not have, such as a machine added since
    this.failed = () => {}; // called once, if saving does not work here
  }
  // The player did something.
  touch(now) { this.worked = true; this.since ??= now; this.last = this.played = now; }
  // The world is changing by itself: water running, soil sliding or falling. Only matters once the player has begun.
  // It does not put off saving what the player did: a spring can run for minutes.
  stir(now) { if (this.worked) { this.since ??= now; this.last = now; } }
  // Call often. Saves if it is time to.
  async tick(now) {
    if (this.since === null) return;
    const quiet = now - (this.played ?? this.last); // since the player stopped. If that is saved already, since the world came to rest
    if (quiet > PAUSE || now - this.since > LONGEST) await this.save();
  }
  // Nothing is waiting to be saved.
  clear() { this.since = this.played = null; }
  // The page is closing or going out of sight, or another map is opening.
  async leave() { if (this.worked) await this.save(); }

  // The copy is taken before this returns, so play can go on while it is written.
  async save() {
    const parts = {}; for (const name in this.parts) parts[name] = this.parts[name].save();
    this.clear();
    await this.attempt(() => this.store.write(this.id, { format: FORMAT, cells: N, parts }));
  }
  read(id) { return this.attempt(() => this.store.read(id)); }
  // Load a record. False if there is none or it is no good. The world may then be half loaded, so build the map again.
  // Whoever calls this puts whatever is `missing` somewhere.
  restore(record) {
    if (record?.format !== FORMAT || record.cells !== N) return false;
    this.missing = Object.keys(this.parts).filter(name => name !== 'sim' && !(name in record.parts));
    try { for (const name in this.parts) if (!this.missing.includes(name)) this.parts[name].load(record.parts[name]); } catch { return false; }
    this.worked = true; this.clear();
    return true;
  }
  // The map is new again, so there is nothing to keep.
  async forget() { this.worked = false; this.clear(); await this.attempt(() => this.store.remove(this.id)); }

  async attempt(fn) {
    try { return await fn(); } catch { if (!this.told) { this.told = true; this.failed(); } }
  }
}
