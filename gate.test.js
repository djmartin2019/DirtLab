// Opening one silo of several, and pointing at one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from './sim.js';
import { silo, siloOnRay } from './structures.js';

const bin = (x, z = 30) => silo(x, z, 3, 6, 8, 9, 10.3, 16);
function two() {
  const s = new Sim(); s.install([bin(20), bin(40)]);
  for (const o of s.silos) o.held = 5;
  return s.open();
}
const books = s => assert.ok(Math.abs(s.soil().total - s.soilStart) < 1e-6);

test('gate: opens one silo and leaves the others shut, then shuts itself when empty', () => {
  const s = two(), [a, b] = s.silos;
  s.gate(a); assert.ok(a.open && !b.open);
  for (let i = 0; i < 120; i++) { s.step(); books(s); }
  assert.equal(a.held, 0); assert.equal(a.open, false); assert.equal(b.held, 5);
});
test('gate: an open silo can be shut with soil still in it', () => {
  const s = two(), [a] = s.silos;
  s.gate(a); for (let i = 0; i < 10; i++) s.step();
  s.gate(a); const { held } = a; assert.ok(held > 0 && !a.open);
  s.step(); assert.equal(a.held, held); books(s);
});
test('gate: an empty silo does not open', () => { const s = new Sim(); s.install([bin(20)]); s.gate(s.silos[0]); assert.equal(s.silos[0].open, false); });

test('pointing: finds the nearest silo along the view, and only its bin', () => {
  const near = bin(20), far = bin(40), list = [far, near], east = { x: 1, y: 0, z: 0 };
  const hit = siloOnRay(list, { x: 0, y: 9.5, z: 30 }, east);
  assert.equal(hit.silo, near); assert.ok(Math.abs(hit.t - 18.5) < 1e-9);
  assert.equal(siloOnRay(list, { x: 30, y: 9.5, z: 30 }, east).silo, far, 'not the one behind');
  assert.equal(siloOnRay(list, { x: 0, y: 4, z: 30 }, east), null, 'under the bin is ground to dig');
  assert.equal(siloOnRay(list, { x: 0, y: 9.5, z: 50 }, east), null);
});
