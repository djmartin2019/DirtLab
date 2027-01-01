import test from 'node:test';
import assert from 'node:assert';
import * as THREE from 'three';
import { flat } from './sim.js';
import { loadPhysics } from './vehicle.js';
import { rotate, undo } from './vector.js';
import { Dozer } from './dozer.js';
import { Excavator } from './excavator.js';
import { Truck } from './truck.js';
import { createDozer } from './src/dozer.js';
import { createExcavator } from './src/excavator.js';
import { createTruck } from './src/truck.js';

await loadPhysics();

// The exhaust is fixed to the machine, so seen from the machine it must stay put wherever that drives.
for (const [name, Machine, create] of [['dozer', Dozer, createDozer], ['excavator', Excavator, createExcavator], ['truck', Truck, createTruck]])
  test(`models: the ${name} is drawn facing the way it drives`, () => {
    const s = flat(), m = new Machine(s, { x: 32, z: 32, heading: 1 }), model = create(new THREE.Scene(), s, m);
    const run = (n, keys) => { for (let i = 0; i < n; i++) { m.step(keys); s.step(); model.place(); } };
    const exhaust = () => { const p = m.pose(), { x, y, z } = model.stack(); return rotate(undo(p.rotation), { x: x - p.x, y: y - p.y, z: z - p.z }); };
    run(60, {}); const from = m.pose().heading, a = exhaust(); assert.ok(a.y > 0.5, 'above its centre');
    for (const keys of [{ drive: 1 }, { drive: 1, turn: 1 }, { drive: -1, turn: 1 }]) {
      run(90, keys); const b = exhaust();
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01, `${JSON.stringify(keys)}: exhaust at ${JSON.stringify(b)}, was ${JSON.stringify(a)}`);
      if (keys.drive > 0 && keys.turn) assert.ok(Math.abs(m.pose().heading - from) > 0.3, 'it never turned');
    }
  });
