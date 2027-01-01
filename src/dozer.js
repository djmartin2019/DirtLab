// The dozer's model: a pressed-steel toy. Local +x is forward and +z is its right side; the origin is the centre of mass.
import * as THREE from 'three';
import { FEEL } from '../feel.js';
import { createHeap, bladeHeap } from './heap.js';
import { PAINT, PLASTIC, STEEL, GLASS, LAMP, AMBER, Moulding, createRam, createTracks } from './parts.js';

// The blade from the side: hollow in front, so that soil rolls up it.
function bladeProfile(height, thick) {
  const face = Array.from({ length: 9 }, (_, i) => [-0.02 - 0.1 * Math.sin(Math.PI * i / 8), height * (0.1 + 0.9 * i / 8)]);
  return [...face, ...face.map(([x, y]) => [x - thick, y]).reverse()];
}

export function createDozer(scene, sim, dozer, light) {
  // ---------- body
  const { gauge, trackWidth, ride } = FEEL.dozer, inner = gauge - trackWidth;
  const body = new THREE.Group(); scene.add(body);
  const tracks = createTracks(body, FEEL.dozer), m = new Moulding();
  m.block(PAINT, [0, 0.2, 0], [2.6, 0.7, inner - 0.06], 0.15);                 // hull
  m.block(PAINT, [0.8, 0.78, 0], [1.36, 0.66, 1.14], 0.24);                   // engine hood
  m.block(PAINT, [0.78, 1.11, 0], [1.1, 0.05, 0.3], 0.024);                   // the pressed ridge along it
  m.block(PLASTIC, [1.47, 0.68, 0], [0.1, 0.56, 0.86], 0.045);                // grille
  for (let i = 0; i < 5; i++) m.block(STEEL, [1.525, 0.49 + i * 0.095, 0], [0.04, 0.04, 0.72], 0.018);
  for (const z of [-0.43, 0.43]) { m.round(PLASTIC, [1.44, 1.0, z], 0.12, 0.16, 'x'); m.round(LAMP, [1.53, 1.0, z], 0.09, 0.04, 'x'); }
  m.round(PLASTIC, [0.95, 1.33, 0.32], 0.075, 0.5); m.round(STEEL, [0.95, 1.6, 0.32], 0.095, 0.08); // exhaust
  m.round(PLASTIC, [0.5, 1.2, -0.32], 0.11, 0.24);                            // air filter
  for (const side of [-1, 1]) {
    m.block(PAINT, [-0.35, 0.17, side * gauge / 2], [2.05, 0.15, trackWidth + 0.1], 0.07); // mudguards
    for (let i = 0; i < 4; i++) m.block(PLASTIC, [0.52 + i * 0.17, 0.78, side * 0.565], [0.08, 0.3, 0.04], 0.018, -0.25); // vents
    for (const x of [-1.05, 0.35]) m.screw([x, 0.4, side * (inner / 2 - 0.025)], side);
  }
  m.block(GLASS, [-0.38, 1.05, 0], [1.02, 1.0, 1.16], 0.08);                  // cab
  m.block(PAINT, [-0.38, 0.66, 0], [1.16, 0.34, 1.28], 0.08);
  for (const x of [-0.89, 0.13]) for (const z of [-0.58, 0.58]) m.block(PAINT, [x, 1.1, z], [0.18, 1.05, 0.18], 0.075);
  m.block(PAINT, [-0.38, 1.62, 0], [1.42, 0.24, 1.5], 0.115);                 // roof
  m.block(PAINT, [-0.38, 1.745, 0], [0.9, 0.05, 0.98], 0.024);
  m.round(PLASTIC, [-0.68, 1.78, 0], 0.13, 0.05); m.round(AMBER, [-0.68, 1.86, 0], 0.1, 0.14); // beacon
  m.block(PLASTIC, [-1.24, 0.42, 0], [0.34, 0.62, 1.16], 0.08);               // rear block
  m.add(STEEL, new THREE.TorusGeometry(0.12, 0.035, 8, 20).rotateX(Math.PI / 2).translate(-1.49, 0.2, 0)); // where a string would tie
  m.bake(body, [0.9, -0.5]);

  // ---------- blades, only the fitted one showing, with the soil it carries heaped in front
  const blade = new THREE.Group(); scene.add(blade);
  const fitted = {};
  for (const [id, { width, height, fill }] of Object.entries(FEEL.blades)) {
    const g = fitted[id] = new THREE.Group(); blade.add(g);
    const wing = id === 'u' ? 0.6 : 0, flat = width - wing * 2; // the U-blade's ends turn forward
    const plate = (parent, w, ribs) => {
      const p = new Moulding().slab(PAINT, bladeProfile(height, 0.1), w, 0.025);
      p.block(PAINT, [-0.08, height - 0.03, 0], [0.22, 0.13, w], 0.06);        // rolled top edge
      p.block(STEEL, [-0.07, height * 0.08, 0], [0.16, height * 0.16, w + 0.02], 0.03);
      for (let i = 0; i < Math.round(w / 0.5); i++) p.round(PLASTIC, [0.015, height * 0.09, (i + 0.5) / Math.round(w / 0.5) * w - w / 2], 0.035, 0.03, 'x', 10); // bolts
      if (ribs) for (const z of [-1, 1]) p.block(PAINT, [-0.25, height * 0.5, z * w * 0.3], [0.12, height * 0.7, 0.12], 0.04);
      p.bake(parent, [height * 0.9, 0]);
    };
    plate(g, flat, true);
    if (wing) for (const side of [-1, 1]) {
      const end = new THREE.Group(); g.add(end); plate(end, wing * 1.15, false);
      end.position.set(wing * 0.27, 0, side * (flat / 2 + wing / 2)); end.rotation.y = side * 0.5;
    }
    if (id === 'trench') { const t = new Moulding(); for (const z of [-0.36, 0, 0.36]) t.block(STEEL, [0.08, 0.06, z], [0.34, 0.1, 0.13], 0.035); t.bake(g); } // teeth
    g.carried = createHeap(g, bladeHeap(width, fill), light);
  }

  // ---------- push arms and lift rams, stretched each frame from the body to the blade
  const links = [-1, 1].map(side => {
    const arm = new THREE.Group(); body.add(arm); arm.position.set(-0.2, tracks.wheel - ride, side * (gauge / 2 + trackWidth / 2 + 0.14));
    new Moulding().block(PAINT, [0, 0, 0.5], [0.13, 0.2, 1], 0.045).bake(arm);
    const pin = new THREE.Group(); pin.position.copy(arm.position); body.add(pin); new Moulding().round(STEEL, [0, 0, 0], 0.13, 0.18, 'z', 18).bake(pin);
    return { side, arm, ram: createRam(body, 0.08, 0.72), root: new THREE.Vector3(0.95, 0.62, side * 0.66) };
  });

  const target = new THREE.Vector3(), from = new THREE.Vector3();
  function place() {
    const b = sim.blade;
    tracks.place(dozer.pose());
    blade.position.set(b.x, b.edge, b.z); blade.rotation.y = -b.heading;
    for (const id in fitted) fitted[id].visible = id === dozer.bladeId;
    const { carried } = fitted[dozer.bladeId], h = b.height * Math.sqrt(b.load / b.capacity); // the wedge's volume is the load
    carried.visible = h > 0.02; carried.scale.set(h || 1, h || 1, 1);

    body.updateMatrixWorld(); blade.updateMatrixWorld();
    for (const { side, arm, ram, root } of links) {
      blade.localToWorld(target.set(-0.16, b.height * 0.3, side * Math.min(Math.abs(arm.position.z), b.width / 2 - 0.1))); // straight ahead, or in to a narrow blade
      arm.lookAt(target);
      arm.scale.z = body.localToWorld(from.copy(arm.position)).distanceTo(target);
      ram(root, body.worldToLocal(blade.localToWorld(target.set(-0.24, b.height * 0.72, side * Math.min(0.62, b.width / 2 - 0.15)))));
    }
  }
  const mouth = new THREE.Vector3();
  return { place, stack: () => body.localToWorld(mouth.set(0.95, 1.7, 0.32)) }; // stack: where the exhaust comes out
}
