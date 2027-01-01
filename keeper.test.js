import test from 'node:test';
import assert from 'node:assert';
import { SCENARIOS } from './scenarios.js';
import { loadPhysics } from './vehicle.js';
import { Dozer } from './dozer.js';
import { Excavator } from './excavator.js';
import { plan } from './kit.js';
import { Keeper } from './src/keeper.js';

await loadPhysics();
// Stands in for the browser's database, which copies what it is given the same way.
const shelf = () => { const kept = new Map(); return { kept, writes: 0, async read(id) { return structuredClone(kept.get(id)); }, async write(id, r) { this.writes++; kept.set(id, structuredClone(r)); }, async remove(id) { kept.delete(id); } }; };
const world = (id, store) => {
  const map = SCENARIOS.find(m => m.id === id), sim = map.build(), dozer = new Dozer(sim, map.start), excavator = new Excavator(sim, map.digger);
  dozer.others = [excavator]; excavator.others = [dozer];
  const keeper = new Keeper({ sim, dozer, excavator }, store); keeper.id = id;
  return { map, sim, dozer, excavator, keeper };
};
const play = ({ sim, dozer, excavator }, ticks, from = 0) => {
  for (let i = from; i < from + ticks; i++) {
    const p = excavator.pose();
    if (i === 0) dozer.fit('angled');
    dozer.step({ drive: 1, blade: i < 260 ? -1 : 0 }); excavator.step({ aim: { x: p.x + Math.cos(p.heading) * 6, z: p.z + Math.sin(p.heading) * 6 }, dig: true }); sim.step();
  }
};
const state = ({ sim, dozer, excavator }) => { const { world: a, ...d } = dozer.save(), { world: b, ...e } = excavator.save(); return [sim.save(), d, e, dozer.pose(), excavator.pose()]; };

for (const id of ['bigdig', 'works']) test(`keep ${id}: a new page picks up exactly where the last one stopped, and plays on the same`, async () => {
  const store = shelf(), a = world(id, store);
  const piece = plan(a.sim, 'silo', 20, 50, 0, []); if (!piece.error) a.sim.build(piece.pieces);
  play(a, 300); assert.ok(a.sim.scoop.load > 0, 'a full bucket'); if (id === 'works') assert.ok(a.sim.blade.load > 0, 'a loaded blade');
  await a.keeper.save();
  const b = world(id, store); assert.ok(b.keeper.restore(await store.read(id)));
  assert.deepStrictEqual(state(b), state(a)); assert.ok(Math.abs(b.sim.soilDrift()) < 1e-6);
  play(a, 120, 300); play(b, 120, 300); assert.deepStrictEqual(state(b), state(a));
});

test('keep: a save that does not fit this version is refused, and leaves the world alone', async () => {
  const store = shelf(), a = world('yard', store); play(a, 30); await a.keeper.save(); const good = await store.read('yard');
  const b = world('yard', store), before = state(b);
  for (const bad of [undefined, null, {}, { ...good, format: -1 }, { ...good, cells: 512 }]) assert.strictEqual(b.keeper.restore(bad), false);
  assert.deepStrictEqual(state(b), before);
});
test('keep: a damaged save is refused without throwing', async () => {
  const store = shelf(), a = world('yard', store); await a.keeper.save(); const r = await store.read('yard');
  r.parts.dozer.world = new Uint8Array(10); assert.strictEqual(world('yard', store).keeper.restore(r), false);
});

test('keep: saves when the player pauses, at least every so often while busy, and not at all if nothing was touched', async () => {
  const store = shelf(), { keeper } = world('yard', store); let now = 0;
  const pass = async (ms, busy) => { for (const end = now + ms; now < end; now += 100) { if (busy) keeper.touch(now); else keeper.stir(now); await keeper.tick(now); } };
  await pass(30000, false); assert.strictEqual(store.writes, 0, 'soil settling by itself is not play');
  await pass(1000, true); assert.strictEqual(store.writes, 0); await pass(200, true);
  keeper.touch(now); const quiet = async ms => { for (const end = now + ms; now < end; now += 100) await keeper.tick(now); };
  await quiet(4000); assert.strictEqual(store.writes, 1, 'after a pause'); await quiet(60000); assert.strictEqual(store.writes, 1, 'once is enough');
  await pass(60000, true); assert.ok(store.writes >= 3 && store.writes <= 6, `${store.writes} saves in a busy minute`);
});
test('keep: what the player did is saved soon after they stop, even while water keeps moving', async () => {
  const store = shelf(), { keeper } = world('flood', store); let now = 0;
  const flowing = async ms => { for (const end = now + ms; now < end; now += 100) { keeper.stir(now); await keeper.tick(now); } };
  keeper.touch(now); await flowing(1500); assert.strictEqual(store.writes, 0, 'they may not have finished');
  await flowing(1500); assert.strictEqual(store.writes, 1, 'kept within 3 s');
  await flowing(60000); assert.ok(store.writes >= 3 && store.writes <= 5, `${store.writes} saves in a minute of only water`);
  const before = store.writes; for (const end = now + 5000; now < end; now += 100) await keeper.tick(now);
  assert.strictEqual(store.writes, before + 1, 'and once more when it comes to rest');
});
test('keep: leaving saves at once, starting over forgets, and a store that fails does not stop play', async () => {
  const store = shelf(), { keeper } = world('yard', store);
  await keeper.leave(); assert.strictEqual(store.writes, 0, 'nothing to keep yet');
  keeper.touch(0); await keeper.leave(); assert.ok(store.kept.has('yard'));
  await keeper.forget(); assert.ok(!store.kept.has('yard')); await keeper.leave(); assert.ok(!store.kept.has('yard'), 'a fresh map is not worth keeping');
  let told = 0; const broken = { write: async () => { throw new Error('full'); }, read: async () => { throw new Error('no'); }, remove: async () => { throw new Error('no'); } };
  const k = world('yard', broken).keeper; k.failed = () => told++; k.touch(0); await k.leave(); k.touch(1); await k.leave(); assert.strictEqual(await k.read('yard'), undefined); await k.forget(); assert.strictEqual(told, 1, 'say so once');
});
