// The excavator's model: tracks, a house that turns on them, and an arm in the house's own plane.
import * as THREE from 'three';
import { FEEL } from '../feel.js';
import { solveArm } from '../excavator.js';
import { createHeap, bucketHeap } from './heap.js';
import { YELLOW, DARK, STEEL, GLASS, part, box, createTracks } from './parts.js';

const TIP_OUT = 2; // radians the bucket turns to empty

export function createExcavator(scene, sim, excavator, light) {
  const { boom, stick, foot, wrist, capacity, bucket: { length, width } } = FEEL.excavator;
  const body = new THREE.Group(), house = new THREE.Group(); scene.add(body); body.add(house);
  const tracks = createTracks(body, FEEL.excavator);
  box(body, DARK, [0, -0.1, 0], [1.9, 0.45, 1.9]);                                       // undercarriage
  part(body, new THREE.CylinderGeometry(0.8, 0.8, 0.2, 24).translate(0, 0.2, 0), STEEL); // turntable

  box(house, YELLOW, [-0.35, 0.5, 0], [3, 0.4, 2.5]);         // deck
  box(house, YELLOW, [-1.2, 1.05, 0], [1.3, 0.75, 2.4]);      // engine
  box(house, DARK, [-1.88, 0.85, 0], [0.12, 0.9, 2.3]);       // counterweight
  box(house, GLASS, [0.35, 1.35, -0.8], [1.2, 1.3, 0.8]);     // cab, on the left
  for (const x of [-0.22, 0.92]) for (const z of [-1.18, -0.42]) box(house, YELLOW, [x, 1.35, z], [0.09, 1.32, 0.09]);
  box(house, YELLOW, [0.35, 2.04, -0.8], [1.35, 0.1, 0.95]);  // cab roof

  // Each length of arm starts at its own joint and runs along its local +x.
  const joint = (parent, l, thick, wide) => { const g = new THREE.Group(); parent.add(g); box(g, YELLOW, [l / 2, 0, 0], [l, thick, wide]); for (const x of [0, l]) part(g, new THREE.CylinderGeometry(thick * 0.45, thick * 0.45, wide + 0.12, 14).rotateX(Math.PI / 2).translate(x, 0, 0), DARK); return g; };
  const upper = joint(house, boom, 0.5, 0.4), lower = joint(house, stick, 0.36, 0.32);

  // The bucket hangs from the end of the arm, open at the top.
  const bucket = new THREE.Group(); house.add(bucket);
  const deep = wrist - 0.25, floor = -wrist, mid = floor + deep / 2;
  box(bucket, STEEL, [0, floor + 0.04, 0], [length, 0.08, width]);
  for (const s of [-1, 1]) { box(bucket, STEEL, [0, mid, s * (width / 2 - 0.03)], [length, deep, 0.06]); box(bucket, STEEL, [s * (length / 2 - 0.03), mid, 0], [0.06, deep, width]); }
  box(bucket, STEEL, [0, -0.13, 0], [0.18, 0.3, width]);      // hanger
  for (const z of [-0.36, -0.12, 0.12, 0.36]) box(bucket, DARK, [-length / 2 - 0.08, floor + 0.06, z * width], [0.24, 0.1, 0.12]); // teeth
  const soil = createHeap(bucket, bucketHeap(length - 0.1, width - 0.1), light);

  function place() {
    const { swing, r, y, curl } = excavator.arm, a = solveArm(r, y), full = Math.min(1, sim.scoop.load / capacity);
    tracks.place(excavator.pose());
    house.rotation.y = -swing;
    if (a) {
      upper.position.set(foot.x, foot.y, 0); upper.rotation.z = a.boom;
      lower.position.set(foot.x + Math.cos(a.boom) * boom, foot.y + Math.sin(a.boom) * boom, 0); lower.rotation.z = a.stick;
    }
    bucket.position.set(r, y + wrist, 0); bucket.rotation.z = curl * TIP_OUT;
    soil.visible = full > 0.02; soil.position.y = floor + 0.08 + full * (deep - 0.12); soil.scale.y = 0.06 + full * 0.34; // levels up, and heaps over the rim
  }
  return { place };
}
