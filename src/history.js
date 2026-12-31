// Undo. Knows nothing about the page. parts: things with save() and load(), in the order to load them.
export class History {
  constructor(parts, { limit = 8, changed = () => {} } = {}) { Object.assign(this, { parts, limit, changed, steps: [] }); }
  get empty() { return !this.steps.length; }
  get next() { return this.steps.at(-1)?.note; } // what back() would return
  // Remember how everything is now. note: anything to hand back when it is undone.
  mark(note) {
    this.steps.push({ note, saved: this.parts.map(p => p.save()) });
    if (this.steps.length > this.limit) this.steps.shift();
    this.changed();
  }
  // Go back one step. Returns its note, or undefined if there was nothing to undo.
  back() {
    const step = this.steps.pop();
    if (step) this.parts.forEach((p, i) => p.load(step.saved[i]));
    this.changed();
    return step?.note;
  }
}
