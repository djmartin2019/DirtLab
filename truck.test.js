import test from 'node:test';
import assert from 'node:assert';
import { flat, N, C } from './sim.js';
import { SCENARIOS } from './scenarios.js';
import { FEEL } from './feel.js';
import { loadPhysics } from './tracked.js';
import { Dozer } from './dozer.js';
import { Excavator } from './excavator.js';
import { Truck } from './truck.js';
import { Keeper } from './src/keeper.js';
import { Ears } from './mix.js';

await loadPhysics();
const T = FEEL.truck, W = (N - 1) * C;
const run = (s, t, seconds, keys = {}, each = () => {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) { t.step(keys); s.step(); each(i); } };
const balanced = s => i => assert.ok(Math.abs(s.soilDrift()) < 1e-6, `tick ${i}: drift ${s.soilDrift()}`);
const start = (s, x = 20, z = 32, heading = 0) => { const t = new Truck(s, { x, z, heading }); run(s, t, 1.5); return t; };
const all = (m, s) => { const list = { dozer: new Dozer(s, m.start), excavator: new Excavator(s, m.digger), truck: new Truck(s, m.truck) }; for (const o of Object.values(list)) o.others = Object.values(list).filter(p => p !== o); return list; };

test('truck: settles level on its four wheels and stays put', () => {
  const s = flat(), t = start(s), a = t.pose(); run(s, t, 3); const b = t.pose();
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) < 0.01, 'crept'); assert.ok(t.up().y > 0.999);
  assert.ok(Math.abs(t.trackHeight() - 4) < 0.06, `wheels at ${t.trackHeight()}`);
});
test('truck: reaches its speed, stops, and backs up', () => {
  const s = flat(), t = start(s, 12);
  run(s, t, 4, { drive: 1 }); assert.ok(Math.abs(t.speed() - T.speed) < 0.2, `speed ${t.speed()}`);
  run(s, t, 1.5); assert.ok(Math.abs(t.speed()) < 0.05, `still rolling at ${t.speed()}`);
  run(s, t, 2, { drive: -1 }); assert.ok(t.speed() < -1.5, `speed ${t.speed()}`);
});
test('truck: cannot turn on the spot, and drives round in the circle its front wheels ask for', () => {
  const s = flat(), t = start(s, 32, 40), h = t.pose().heading;
  run(s, t, 2, { turn: 1 }); assert.ok(Math.abs(t.pose().heading - h) < 0.02, 'turned while standing');
  run(s, t, 2, { drive: 1, turn: 1 }); const a = t.pose().heading, seen = [];
  run(s, t, 4, { drive: 1, turn: 1 }, () => seen.push(t.pose()));
  const turned = a - t.pose().heading, gone = seen.slice(1).reduce((l, p, i) => l + Math.hypot(p.x - seen[i].x, p.z - seen[i].z), 0), radius = gone / turned, asked = Math.hypot(T.wheelbase / Math.tan(T.lock), T.wheelbase / 2);
  assert.ok(turned > 0, 'left turns toward -z'); assert.ok(Math.abs(radius - asked) < asked * 0.15, `radius ${radius}, asked ${asked}`);
  assert.ok(t.up().y > 0.99, 'leans over');
});
test('truck: backing up with the wheels turned left swings its nose right, like a car', () => {
  const s = flat(), t = start(s, 32), h = t.pose().heading; run(s, t, 2, { drive: -1, turn: 1 }); assert.ok(t.pose().heading > h + 0.2);
});
test('truck: holds still on a slope and can climb it', () => {
  const s = flat(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) s.packed[j * N + i] = 3 + Math.max(0, i * C - 15) * 0.3; s.open();
  const t = start(s, 25), x = t.pose().x;
  run(s, t, 4); assert.ok(Math.abs(t.pose().x - x) < 0.15, `slid ${t.pose().x - x}`);
  run(s, t, 4, { drive: 1 }); assert.ok(t.pose().x > x + 4, `climbed ${t.pose().x - x}`);
});
test('truck: its tyres pack loose soil in two lanes and keep the books', () => {
  const s = flat(); s.loose.fill(0.3); s.turf.fill(0); s.open();
  const t = start(s, 12, 32.125); run(s, t, 5, { drive: 1 }, balanced(s));
  const loose = z => { let v = 0, n = 0; for (let x = 18; x < 24; x += C) { v += s.loose[Math.round(z / C) * N + Math.round(x / C)]; n++; } return v / n; };
  for (const side of [-1, 1]) assert.ok(loose(32.125 + side * T.gauge / 2) < 0.27, `lane ${loose(32.125 + side * T.gauge / 2)}`);
  assert.ok(loose(32.125) > 0.29, 'nothing between the wheels'); 
});
test('truck: rough driving stays upright, on the map, and balanced', () => {
  for (const id of ['yard', 'hillside']) {
    const m = SCENARIOS.find(o => o.id === id), s = m.build(), t = new Truck(s, m.truck), each = balanced(s);
    for (let leg = 0; leg < 20; leg++) run(s, t, 2, { drive: leg % 5 === 4 ? -1 : 1, turn: [0, 0.4, 0, -1, 0.7, 0][leg % 6] }, i => {
      each(i); const p = t.pose(); assert.ok(p.x > 0 && p.z > 0 && p.x < W && p.z < W && Number.isFinite(p.y), `${id} leg ${leg}: ${JSON.stringify(p)}`); assert.ok(t.up().y > 0.3, `${id} leg ${leg}: tipped over, ${t.up().y}`);
    });
  }
});
test('truck: a saved one goes on exactly as it would have', () => {
  const s = flat(), t = start(s); run(s, t, 2, { drive: 1, turn: 1 });
  const world = s.save(), kept = t.save(), on = () => { run(s, t, 2, { drive: 1, turn: -0.5 }); return [t.pose(), t.steer]; }, a = on();
  s.load(world); t.load(kept); assert.deepStrictEqual(on(), a);
});

for (const m of SCENARIOS) test(`truck ${m.id}: starts on dry, level ground, clear of the others, and can drive off`, () => {
  const s = m.build(), list = all(m, s), { truck } = list, each = balanced(s), step = (n, keys = {}) => { for (let i = 0; i < n; i++) { for (const o of Object.values(list)) o.step(o === truck ? keys : {}); s.step(); each(i); } };
  for (const o of truck.others) { const p = o.pose(); assert.ok(Math.hypot(p.x - m.truck.x, p.z - m.truck.z) > truck.girth + o.girth + 0.5, 'too close'); }
  assert.ok(s.water.depth[Math.round(m.truck.z / C) * N + Math.round(m.truck.x / C)] < 0.01, 'in water');
  step(120); const a = truck.pose(); assert.ok(Math.hypot(a.x - m.truck.x, a.z - m.truck.z) < 0.2, 'moved by itself'); assert.ok(truck.up().y > 0.98, `leaning ${truck.up().y}`);
  step(150, { drive: 1 }); const b = truck.pose(); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 5, `only went ${Math.hypot(a.x - b.x, a.z - b.z)}`);
});

test('truck: a world saved before there was one still opens, and says it is missing', async () => {
  const m = SCENARIOS.find(o => o.id === 'yard'), s = m.build(), { dozer, excavator } = all(m, s); let kept;
  s.dig(50, 10, 3, 1); const old = new Keeper({ sim: s, dozer, excavator }, { write: async (id, r) => { kept = structuredClone(r); } }); await old.save();
  const s2 = m.build(), now = all(m, s2), keeper = new Keeper({ sim: s2, ...now }, {});
  assert.ok(keeper.restore(kept)); assert.deepStrictEqual(keeper.missing, ['truck']); assert.deepStrictEqual(s2.ground, s.ground);
  delete kept.parts.sim; assert.strictEqual(keeper.restore(kept), false, 'but not without the land');
});
test('truck: it can be heard, and does not take the sound of the blade', () => {
  const m = SCENARIOS.find(o => o.id === 'yard'), s = m.build(), list = all(m, s), ears = new Ears(s, list); s.blade.load = 1; s.soilStart += 1; let heard;
  for (let i = 0; i < 150; i++) { for (const o of Object.values(list)) o.step({}); s.step(); ears.listen(1 / 60); } // settle first
  for (let i = 0; i < 90; i++) { for (const o of Object.values(list)) o.step(o === list.truck ? { drive: 1, turn: 1 } : {}); s.step(); heard = ears.listen(1 / 60); }
  for (const v of Object.values(heard.truck)) assert.ok(Number.isFinite(v)); assert.ok(heard.truck.roll > 0.5 && heard.truck.effort > 0.2); assert.ok(heard.dozer.roll < 0.05);
});
test('truck: three machines stay inside the frame budget', () => {
  const m = SCENARIOS.find(o => o.id === 'works'), s = m.build(), list = all(m, s), times = [];
  for (let i = 0; i < 300; i++) { const t = performance.now(); for (const o of Object.values(list)) o.step({ drive: 1, turn: 0.3 }); s.step(); times.push(performance.now() - t); }
  times.sort((a, b) => a - b); console.log('  ms per tick, median', times[150].toFixed(2)); assert.ok(times[150] < 8);
});
