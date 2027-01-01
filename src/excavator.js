// The excavator's model: tracks, a house that turns on them, and an arm in the house's own plane.
import * as THREE from 'three';
import { FEEL } from '../feel.js';
import { solveArm } from '../excavator.js';
import { createHeap, bucketHeap } from './heap.js';
import { PAINT, PLASTIC, STEEL, GLASS, LAMP, AMBER, Moulding, createRam, createTracks } from './parts.js';

const TIP_OUT = 2; // radians the bucket turns to empty
const BEND = 0.55; // metres the boom bows upward between its joints

export function createExcavator(scene, sim, excavator, light) {
  const { boom, stick, foot, wrist, capacity, bucket: { length, width } } = FEEL.excavator;
  const body = new THREE.Group(), house = new THREE.Group(); scene.add(body); body.add(house);
  const tracks = createTracks(body, FEEL.excavator);
  new Moulding().block(PLASTIC, [0, -0.1, 0], [2, 0.45, 1.9], 0.1).round(STEEL, [0, 0.2, 0], 0.85, 0.22, 'y', 32).bake(body, [0.4, -0.5]);

  const m = new Moulding();
  m.block(PAINT, [-0.35, 0.5, 0], [3.05, 0.42, 2.55], 0.17);                 // deck
  m.block(PAINT, [-1.12, 1.06, 0], [1.35, 0.84, 2.42], 0.25);               // engine
  m.block(PAINT, [-1.12, 1.49, 0.5], [0.9, 0.06, 0.9], 0.028);              // its hatch
  m.block(PLASTIC, [-1.82, 0.84, 0], [0.38, 0.86, 2.5], 0.18);             // counterweight
  m.round(PLASTIC, [-1.25, 1.66, -0.6], 0.09, 0.4); m.round(STEEL, [-1.25, 1.88, -0.6], 0.11, 0.08); // exhaust
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) m.block(PLASTIC, [-1.45 + i * 0.2, 1.1, side * 1.205], [0.09, 0.4, 0.04], 0.018, -0.25); // vents
    for (const x of [-1.5, 0.85]) m.screw([x, 0.5, side * 1.285], side);
  }
  m.block(PAINT, [0.5, 0.95, 0.82], [1.1, 0.55, 0.72], 0.18);               // tool box, on the right
  m.block(GLASS, [0.35, 1.36, -0.8], [1.2, 1.3, 0.82], 0.08);               // cab, on the left
  m.block(PAINT, [0.35, 0.84, -0.8], [1.36, 0.36, 0.98], 0.09);
  for (const x of [-0.25, 0.95]) for (const z of [-1.19, -0.41]) m.block(PAINT, [x, 1.36, z], [0.17, 1.32, 0.17], 0.07);
  m.block(PAINT, [0.35, 2.05, -0.8], [1.54, 0.24, 1.14], 0.115);               // cab roof
  m.round(PLASTIC, [0.0, 2.18, -0.8], 0.13, 0.05); m.round(AMBER, [0.0, 2.26, -0.8], 0.1, 0.14);
  m.round(PLASTIC, [1.05, 0.9, 0.82], 0.13, 0.14, 'x'); m.round(LAMP, [1.13, 0.9, 0.82], 0.1, 0.04, 'x');
  for (const z of [-0.29, 0.29]) m.block(PAINT, [foot.x + 0.02, foot.y, z], [0.5, 0.62, 0.12], 0.05); // the boom's hinge
  m.round(STEEL, [foot.x, foot.y, 0], 0.13, 0.84, 'z');
  m.bake(house, [1.3, 0.2]);

  // Each length of arm starts at its own joint and runs along its local +x.
  const bowed = (x, half) => { const t = x / boom; return [x, BEND * Math.sin(Math.PI * t) + half * (0.72 + 0.55 * Math.sin(Math.PI * t))]; };
  const steps = Array.from({ length: 13 }, (_, i) => -0.18 + (boom + 0.36) * i / 12), at = x => Math.min(boom, Math.max(0, x));
  const side = half => steps.map(x => [x, bowed(at(x), half)[1]]);
  const upper = new THREE.Group(), lower = new THREE.Group(); house.add(upper, lower);
  const a1 = new Moulding().slab(PAINT, [...side(-0.26), ...side(0.26).reverse()], 0.4, 0.07).round(STEEL, [boom, 0, 0], 0.15, 0.62, 'z');
  for (const s of [-1, 1]) { a1.block(PLASTIC, [boom * 0.5, BEND, s * 0.205], [1.5, 0.1, 0.03], 0.014); for (const x of [0.2, 0.8]) a1.screw([boom * x, bowed(boom * x, 0)[1], s * 0.205], s); }
  a1.block(PAINT, [boom * 0.52, BEND + 0.4, 0], [0.5, 0.3, 0.24], 0.06);    // where the stick's ram is fixed
  a1.round(STEEL, [boom * 0.42, BEND * 0.75, 0], 0.12, 0.84, 'z');               // and the boom's own
  a1.bake(upper);
  new Moulding().slab(PAINT, [[-0.75, -0.02], [-0.72, 0.2], [0.1, 0.3], [0.9, 0.27], [stick + 0.16, 0.15], [stick + 0.16, -0.15], [0.3, -0.24], [-0.1, -0.22]], 0.32, 0.06)
    .round(STEEL, [stick, 0, 0], 0.13, 0.5, 'z').block(PAINT, [0.75, 0.34, 0], [0.4, 0.22, 0.22], 0.05).screw([1.6, 0, 0.165], 1).screw([1.6, 0, -0.165], -1).bake(lower);

  // The bucket hangs from the end of the arm, open at the top.
  const bucket = new THREE.Group(); house.add(bucket);
  const deep = wrist - 0.25, floor = -wrist, mid = floor + deep / 2, b = new Moulding();
  b.block(STEEL, [0, floor + 0.05, 0], [length, 0.1, width], 0.04);
  for (const s of [-1, 1]) {
    b.block(STEEL, [0, mid, s * (width / 2 - 0.04)], [length, deep, 0.08], 0.035); b.block(STEEL, [s * (length / 2 - 0.04), mid, 0], [0.08, deep, width], 0.035);
    b.block(STEEL, [0, floor + deep, s * width / 2], [length + 0.06, 0.1, 0.11], 0.04);   // a thicker lip
    b.block(STEEL, [s * length / 2, floor + deep, 0], [0.11, 0.1, width + 0.06], 0.04);
    b.block(PAINT, [0.06, -0.13, s * 0.24], [0.5, 0.42, 0.1], 0.045);                     // ears that hold the pin
  }
  b.block(STEEL, [0, -0.28, 0], [0.16, 0.12, width], 0.05);
  for (const z of [-0.36, -0.12, 0.12, 0.36]) b.block(PLASTIC, [-length / 2 - 0.1, floor + 0.07, z * width], [0.3, 0.12, 0.16], 0.045); // teeth
  b.bake(bucket, [-0.2, floor]);
  const soil = createHeap(bucket, bucketHeap(length - 0.1, width - 0.1), light);

  // ---------- rams: two that raise the boom, one for the stick and one for the bucket
  const lifts = [-1, 1].map(s => ({ ram: createRam(house, 0.1, 1.35), from: new THREE.Vector3(1.05, 0.52, s * 0.3), to: new THREE.Vector3(boom * 0.42, BEND * 0.75, s * 0.3) }));
  const pull = createRam(house, 0.1, 1.5), curler = createRam(house, 0.085, 1.3);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), on = (group, v, x, y, z = 0) => v.set(x, y, z).applyMatrix4(group.matrix);

  function place() {
    const { swing, r, y, curl } = excavator.arm, a = solveArm(r, y), full = Math.min(1, sim.scoop.load / capacity);
    tracks.place(excavator.pose());
    house.rotation.y = -swing;
    if (a) {
      upper.position.set(foot.x, foot.y, 0); upper.rotation.z = a.boom;
      lower.position.set(foot.x + Math.cos(a.boom) * boom, foot.y + Math.sin(a.boom) * boom, 0); lower.rotation.z = a.stick;
    }
    bucket.position.set(r, y + wrist, 0); bucket.rotation.z = curl * TIP_OUT;
    for (const g of [upper, lower, bucket]) g.updateMatrix();
    for (const { ram, from, to } of lifts) ram(from, p.copy(to).applyMatrix4(upper.matrix));
    pull(on(upper, p, boom * 0.52, BEND + 0.5), on(lower, q, -0.64, 0.12));
    curler(on(lower, p, 0.75, 0.42), on(bucket, q, 0.3, -0.12));
    soil.visible = full > 0.02; soil.position.y = floor + 0.08 + full * (deep - 0.12); soil.scale.y = 0.06 + full * 0.34; // levels up, and heaps over the rim
  }
  const mouth = new THREE.Vector3();
  return { place, stack: () => house.localToWorld(mouth.set(-1.25, 1.98, -0.6)) }; // stack: where the exhaust comes out
}
