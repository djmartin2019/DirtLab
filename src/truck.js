// The dump truck's model: a big pressed-steel bed on four fat tyres. Local +x is forward and +z is its right side; the
// origin is the centre of mass.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FEEL } from '../feel.js';
import { createHeap, bedHeap } from './heap.js';
import { PAINT, PLASTIC, RUBBER, STEEL, GLASS, LAMP, AMBER, Moulding, createRam } from './parts.js';

// The bed from the side: low and sloped up at the back, high in front where it meets the lip over the cab.
const BED = [[-3, 1.15], [-2.45, 0.72], [0.3, 0.72], [0.78, 1.15], [0.78, 2.42], [-0.35, 2.05], [-3, 1.9]];
const HINGE = FEEL.truck.bed.hinge, TILT = FEEL.truck.bed.tilt;

function tyre(wheel, r, wide, side) {
  const m = new Moulding(), half = wide / 2, profile = [[r * 0.52, -half * 0.8], [r * 0.6, -half], [r * 0.82, -half], [r * 0.93, -half * 0.84], [r * 0.95, -half * 0.5], [r * 0.95, half * 0.5], [r * 0.93, half * 0.84], [r * 0.82, half], [r * 0.6, half], [r * 0.52, half * 0.8]];
  m.add(RUBBER, new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 40).rotateX(Math.PI / 2));
  const at = new THREE.Matrix4(), skew = new THREE.Matrix4();
  for (let i = 0; i < 18; i++) for (const s of [-1, 1]) { // tread blocks, slanted toward the middle and wrapped over the shoulder
    const a = (i + (s > 0 ? 0.5 : 0)) / 18 * Math.PI * 2;
    const g = new RoundedBoxGeometry(0.11, 0.13, half * 1.02, 2, 0.03).applyMatrix4(skew.makeRotationX(s * 0.38)).translate(r * 0.945, 0, s * half * 0.52);
    m.add(RUBBER, g, { edges: true, turn: at.makeRotationZ(a) });
  }
  m.round(PLASTIC, [0, 0, 0], r * 0.54, wide * 0.5, 'z', 32);
  m.round(PAINT, [0, 0, side * wide * 0.27], r * 0.5, 0.09, 'z', 32).round(PAINT, [0, 0, side * wide * 0.36], r * 0.2, 0.2, 'z', 24).round(STEEL, [0, 0, side * wide * 0.5], r * 0.08, 0.06, 'z', 14);
  for (let i = 0; i < 5; i++) m.add(PAINT, new RoundedBoxGeometry(r * 0.34, 0.11, 0.1, 2, 0.03).translate(r * 0.3, 0, side * wide * 0.35), { edges: true, turn: new THREE.Matrix4().makeRotationZ(i / 5 * Math.PI * 2) });
  m.bake(wheel);
}

export function createTruck(scene, sim, truck, light) {
  const { wheelbase, gauge, trackWidth, ride, wheel: r } = FEEL.truck, axle = r - ride;
  const body = new THREE.Group(); scene.add(body);
  const m = new Moulding();
  // ---------- frame and nose
  m.block(PLASTIC, [-0.1, -0.05, 0], [5.3, 0.5, 1.2], 0.1);                  // frame
  m.block(PLASTIC, [0, -0.1, 0], [1.2, 0.62, 1.9], 0.12);                    // tanks between the wheels
  m.block(PAINT, [1.95, 0.72, 0], [1.9, 0.8, 2.36], 0.16);                  // hood
  for (let i = 0; i < 5; i++) m.block(PAINT, [2.5, 1.135, -0.5 + i * 0.25], [0.62, 0.05, 0.1], 0.022); // ribs pressed into it
  m.block(PLASTIC, [2.87, 0.66, 0], [0.14, 0.74, 1.66], 0.05);              // grille
  for (let i = 0; i < 5; i++) m.block(STEEL, [2.95, 0.4 + i * 0.13, 0], [0.04, 0.05, 1.46], 0.02);
  m.block(PLASTIC, [2.92, 0.02, 0], [0.42, 0.44, 2.7], 0.11);               // bumper
  for (const s of [-1, 1]) {
    m.round(PLASTIC, [2.88, 0.72, s * 1.0], 0.17, 0.14, 'x'); m.round(LAMP, [2.96, 0.72, s * 1.0], 0.13, 0.04, 'x');
    m.block(PLASTIC, [wheelbase / 2, 0.66, s * 1.3], [1.9, 0.13, 0.62], 0.06); // mudguards
    m.block(PLASTIC, [wheelbase / 2 + 0.94, 0.46, s * 1.3], [0.13, 0.5, 0.62], 0.055, 0.35); m.block(PLASTIC, [wheelbase / 2 - 0.94, 0.46, s * 1.3], [0.13, 0.5, 0.62], 0.055, -0.35);
    for (const x of [1.35, 2.45]) m.screw([x, 0.92, s * 1.185], s);
    for (let i = 0; i < 2; i++) m.block(STEEL, [0.66, -0.12 + i * 0.36, s * 1.08], [0.44, 0.06, 0.26], 0.025); // steps
  }
  // ---------- cab
  m.block(GLASS, [1.62, 1.55, 0], [1.02, 0.86, 1.78], 0.08);
  m.block(PLASTIC, [1.62, 1.2, 0], [1.16, 0.2, 1.92], 0.07);
  for (const x of [1.1, 2.14]) for (const z of [-0.88, 0.88]) m.block(PLASTIC, [x, 1.55, z], [0.15, 0.92, 0.15], 0.06);
  for (const z of [-0.9, 0.9]) m.block(PLASTIC, [1.66, 1.55, z], [0.1, 0.9, 0.08], 0.03);
  m.block(PLASTIC, [1.62, 2.02, 0], [1.26, 0.16, 2], 0.075);
  m.round(PLASTIC, [2.3, 1.16, 0.95], 0.13, 0.1); m.round(AMBER, [2.3, 1.26, 0.95], 0.1, 0.14); // beacon, on the hood: the bed covers the roof
  m.round(PLASTIC, [0.98, 1.5, 1.16], 0.085, 1); m.round(STEEL, [0.98, 2.02, 1.16], 0.105, 0.09); // exhaust
  // ---------- axles
  for (const x of [-wheelbase / 2, wheelbase / 2]) m.round(STEEL, [x, axle, 0], 0.13, gauge - 0.2, 'z', 18);
  m.add(STEEL, new THREE.TorusGeometry(0.13, 0.038, 8, 20).rotateX(Math.PI / 2).translate(3.2, 0, 0)); // where a string would tie
  m.bake(body, [0.7, -ride]);

  // ---------- the bed: one piece that turns about its hinge
  const bed = new THREE.Group(), b = new Moulding(); body.add(bed); bed.position.set(HINGE.x, HINGE.y, 0);
  const wide = 2.9, off = [-HINGE.x, -HINGE.y], wall = 0.1, put = ([x, y]) => [x + off[0], y + off[1]];
  for (const s of [-1, 1]) {
    b.slab(PAINT, BED.map(put), wall, 0.03, s * (wide / 2 - wall / 2));
    for (const [x, low, high] of [[-2.35, 0.95, 1.8], [-1.45, 0.86, 1.82], [-0.55, 0.86, 1.84], [0.35, 0.98, 2.12]]) b.block(PAINT, [...put([x, (low + high) / 2]), s * (wide / 2 + 0.03)], [0.16, high - low, 0.12], 0.05); // pressed ribs
  }
  const along = ([x0, y0], [x1, y1], thick, w = wide) => { const l = Math.hypot(x1 - x0, y1 - y0); b.block(PAINT, [...put([(x0 + x1) / 2, (y0 + y1) / 2]), 0], [l + thick * 0.6, thick, w], thick * 0.45, Math.atan2(y1 - y0, x1 - x0)); };
  for (let i = 0; i < 4; i++) along(BED[i], BED[i + 1], wall);              // tail, floor and front
  for (const s of [-1, 1]) for (const [p, q] of [[BED[4], BED[5]], [BED[5], BED[6]]]) { // rolled rim
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]); b.block(PAINT, [...put([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]), s * (wide / 2 - 0.03)], [l + 0.08, 0.13, 0.2], 0.06, Math.atan2(p[1] - q[1], p[0] - q[0]));
  }
  along([0.74, 2.38], [2.5, 2.5], 0.12, wide);                               // the lip that keeps soil off the cab
  for (const z of [-1, -0.35, 0.35, 1]) b.block(PAINT, [...put([1.62, 2.52]), z], [1.5, 0.06, 0.14], 0.026, 0.07);
  for (const z of [-0.5, 0.5]) b.block(PLASTIC, [...put([-0.9, 0.56]), z], [3.1, 0.24, 0.16], 0.05); // beams under it
  for (const s of [-1, 1]) b.screw([...put([-2.72, 1.55]), s * (wide / 2 + 0.01)], s, 0.07);
  b.round(STEEL, [0, 0, 0], 0.12, 1.5, 'z', 18);
  b.bake(bed, [1, -0.1]);

  // ---------- the two rams that raise it
  const rams = [-1, 1].map(s => ({ ram: createRam(body, 0.1, 0.95), from: new THREE.Vector3(-0.75, 0.02, s * 0.78), to: new THREE.Vector3(...put([0.25, 0.6]), s * 0.78) })), end = new THREE.Vector3();

  // ---------- the soil in it, and a light round the rim for when it is pointed at
  const { capacity, back, front, half, floor } = FEEL.truck.bed, long = front - back;
  const soil = createHeap(bed, bedHeap(long, half * 2 - 0.05), light), glow = new THREE.Group(), bright = new THREE.MeshBasicMaterial({ color: 0xfffbe0 }); bed.add(glow);
  const strip = (w, d, x, y, z, tilt = 0) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d).rotateZ(tilt), bright); g.position.set(...put([x, y]), z); g.renderOrder = 2; glow.add(g); };
  for (const s of [-1, 1]) for (const [p, q] of [[BED[4], BED[5]], [BED[5], BED[6]]]) strip(Math.hypot(q[0] - p[0], q[1] - p[1]), 0.1, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 0.09, s * (wide / 2 - 0.03), Math.atan2(p[1] - q[1], p[0] - q[0]));
  strip(0.1, wide, BED[0][0], BED[0][1] + 0.09, 0);
  function heap() {
    const { load, level } = sim.bed, full = load / capacity, edge = Math.max(floor + 0.03, level - 0.1 - 0.2 * full), up = Math.min(1, (edge - 0.72) / 0.43); // the ends slope, so there is more room higher up
    soil.visible = load > 0.02; if (!soil.visible) return;
    const from = -2.4 - 0.5 * up, to = 0.28 + 0.42 * up, spread = Math.min(1, 0.55 + load * 0.3); // a little soil does not reach the sides
    const left = 1 - Math.min(1, sim.bed.tilt / TILT * 1.6) * (1 - full) * 0.7, mid = from + (to - from) * left / 2; // tipped, what is left lies at the tail
    soil.position.set(...put([mid, edge]), 0); soil.scale.set((to - from) / long * spread * left, 0.12 + 0.5 * Math.min(1, load / 3), spread);
  }

  // ---------- wheels: the front two turn on a post as well as rolling
  const wheels = [-1, 1].flatMap(end => [-1, 1].map(s => {
    const post = new THREE.Group(), g = new THREE.Group(); post.position.set(end * wheelbase / 2, axle, s * gauge / 2); body.add(post); post.add(g);
    tyre(g, r, trackWidth, s); return { post, g, side: s, front: end > 0, rolled: 0 };
  }));

  let last = null;
  function place() {
    const p = truck.pose(), sag = 0.1 * sim.bed.load / capacity; body.position.set(p.x, p.y, p.z); // a load presses it down on its axles body.quaternion.copy(p.rotation);
    if (last) {
      const ahead = (p.x - last.x) * Math.cos(p.heading) + (p.z - last.z) * Math.sin(p.heading), turned = p.heading - last.heading;
      if (Math.abs(ahead) < 1) for (const w of wheels) w.rolled += (ahead - w.side * turned * gauge / 2) / (w.front ? Math.cos(truck.steer) : 1); // a jump is an undo or reset
    }
    last = p; heap(); body.translateY(-sag); for (const w of wheels) w.post.position.y = axle + sag;
    bed.rotation.z = sim.bed.tilt; bed.updateMatrix(); for (const { ram, from, to } of rams) ram(from, end.copy(to).applyMatrix4(bed.matrix));
    for (const w of wheels) { w.g.rotation.z = -w.rolled / r; if (w.front) w.post.rotation.y = truck.steer; }
  }
  const mouth = new THREE.Vector3();
  return { place, light(on) { glow.visible = on; }, stack: () => body.localToWorld(mouth.set(0.98, 2.1, 1.16)) };
}
