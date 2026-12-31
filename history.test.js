import test from 'node:test';
import assert from 'node:assert';
import { History } from './src/history.js';

const thing = () => ({ n: 0, save() { return this.n; }, load(n) { this.n = n; } });

test('undo: goes back a step at a time, for every part, and hands back the note', () => {
  const a = thing(), b = thing(), h = new History([a, b]);
  h.mark('first'); a.n = 1; b.n = 10; h.mark('second'); a.n = 2;
  assert.strictEqual(h.next, 'second'); assert.strictEqual(h.back(), 'second'); assert.deepStrictEqual([a.n, b.n], [1, 10]);
  assert.strictEqual(h.back(), 'first'); assert.deepStrictEqual([a.n, b.n], [0, 0]);
  assert.ok(h.empty); assert.strictEqual(h.back(), undefined); assert.strictEqual(a.n, 0);
});

test('undo: keeps only the newest steps, loads parts in order, and says when it changes', () => {
  const order = [], part = id => ({ save: () => id, load: v => order.push(v) }); let changes = 0;
  const h = new History([part('sim'), part('dozer')], { limit: 3, changed: () => changes++ });
  for (let i = 0; i < 5; i++) h.mark(i);
  assert.strictEqual(h.steps.length, 3); assert.strictEqual(h.back(), 4); assert.deepStrictEqual(order, ['sim', 'dozer']); assert.strictEqual(changes, 6);
});
