import test from 'node:test';
import assert from 'node:assert';
import { closeness, mixAt, Ears } from './mix.js';
import { flat, DT } from './sim.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';
import { Excavator } from './excavator.js';
import { FEEL } from './feel.js';

await loadPhysics();
const { bench, follow, dist } = FEEL.camera;
const start = () => { const s = flat(), dozer = new Dozer(s, { x: 16, z: 20, heading: 0 }), excavator = new Excavator(s, { x: 30, z: 45, heading: 0 }); return { s, dozer, excavator, ears: new Ears(s, { dozer, excavator }) }; };
// Run for some seconds and give back the last thing heard.
function run(w, seconds, { dozer = {}, excavator = {}, each } = {}) {
  let heard;
  for (let i = 0; i < seconds / DT; i++) { w.dozer.step(dozer); w.excavator.step(excavator); w.s.step(); heard = w.ears.listen(DT); each?.(heard, i); }
  return heard;
}

test('zoom: the park fades and the work comes up, smoothly, all the way in', () => {
  let last = null;
  for (let i = 0; i <= 200; i++) {
    const m = mixAt(bench.dist * (dist[0] / bench.dist) ** (i / 200));
    if (last) { assert.ok(m.park <= last.park && m.work >= last.work && m.clear >= last.clear); assert.ok(last.park - m.park < 0.03 && m.work - last.work < 0.03, 'a jump'); }
    last = m;
  }
  const far = mixAt(bench.dist), near = mixAt(follow.dist);
  assert.ok(far.park > far.work * 4, 'the park leads from the bench'); assert.ok(near.work > near.park * 3, 'the machine leads on the job');
  assert.ok(far.work > 0 && near.park > 0, 'neither is ever quite gone');
  assert.ok(closeness(dist[1]) > 0.1 && closeness(dist[1]) < 0.6, 'the overview is in between');
});
test('engines: idle when parked, work harder driving, and hardest pushing a load', () => {
  const w = start(), idle = run(w, 2).dozer.effort;
  assert.ok(idle < 0.05, `idle ${idle}`);
  const driving = run(w, 2, { dozer: { drive: 1 } }).dozer.effort; assert.ok(driving > 0.25, `driving ${driving}`);
  run(w, 2, { dozer: { blade: -1 } }); const pushing = run(w, 4, { dozer: { drive: 1 } }); assert.ok(w.s.blade.load > 1);
  assert.ok(pushing.dozer.effort > driving + 0.15, `pushing ${pushing.dozer.effort}`); assert.ok(pushing.soil > 0.1, 'soil is heard moving');
  assert.ok(pushing.excavator.effort < 0.05, 'the parked one stays idle');
});
test('rams: heard while the blade or the arm moves, and only then', () => {
  const w = start(); run(w, 2); assert.ok(run(w, 0.5).dozer.rams < 0.05);
  assert.ok(run(w, 0.5, { dozer: { blade: -1 } }).dozer.rams > 0.3);
  assert.ok(run(w, 1, { excavator: { aim: { x: 30, z: 51 } } }).excavator.rams > 0.3);
  assert.ok(run(w, 6).excavator.rams < 0.05);
});
test('soil: landings are reported where they happen, and add up to what fell', () => {
  const w = start(); w.s.bucket = 2; w.s.soilStart += 2; w.s.dump(30, 20, 1, 2); let fell = 0, loud = 0;
  run(w, 3, { each: h => { for (const l of h.landed) { fell += l.vol; assert.ok(Math.hypot(l.x - 30, l.z - 20) < 1.5); } loud = Math.max(loud, h.soil); } });
  assert.ok(Math.abs(fell - 2) < 1e-9, `${fell} m3`); assert.ok(loud > 0.15); assert.ok(run(w, 8).soil < 0.05, 'then quiet');
});
test('soil: digging by hand is heard, and stops when it stops', () => {
  const w = start(); let loud = 0;
  for (let i = 0; i < 40; i++) { w.s.dig(40, 20, 1.8, 0.05); loud = Math.max(loud, run(w, DT).soil); }
  assert.ok(loud > 0.1, `${loud}`); assert.ok(run(w, 8).soil < 0.05);
});
test('water: silent when still or absent, heard when it runs', () => {
  const w = start(); assert.strictEqual(run(w, 0.5).water, 0);
  let loud = 0; for (let i = 0; i < 60; i++) { w.s.water.pour(40, 20, 2, 0.02); w.s.step(); loud = Math.max(loud, w.ears.listen(DT).water); }
  assert.ok(loud > 0.1, `${loud}`);
});
test('undo: going back in time makes no noise, and listening changes nothing', () => {
  const w = start(); run(w, 1); const was = [w.s.save(), w.dozer.save(), w.excavator.save()];
  w.s.bucket = 3; w.s.soilStart += 3; w.s.dump(30, 20, 1, 3); run(w, 0.3, { dozer: { drive: 1 } });
  w.s.load(was[0]); w.dozer.load(was[1]); w.excavator.load(was[2]);
  const h = w.ears.listen(DT); assert.strictEqual(h.landed.length, 0); assert.ok(h.dozer.rams < 0.05);
  const a = start(), b = start(); run(a, 2, { dozer: { drive: 1, blade: -1 } });
  for (let i = 0; i < 2 / DT; i++) { b.dozer.step({ drive: 1, blade: -1 }); b.excavator.step({}); b.s.step(); }
  assert.deepStrictEqual(a.s.save(), b.s.save());
});
