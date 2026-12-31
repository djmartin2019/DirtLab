// The dozer's model. Local +x is forward and +z is its right side; the origin is the centre of mass.
import * as THREE from 'three';
import { FEEL } from '../feel.js';
import { YELLOW, DARK, STEEL, GLASS, SOIL, part, box, createTracks } from './parts.js';

export function createDozer(scene, sim, dozer) {
  // ---------- body
  const { gauge, trackWidth, ride } = FEEL.dozer, inner = gauge - trackWidth;
  const body = new THREE.Group(); scene.add(body);
  const tracks = createTracks(body, FEEL.dozer);
  box(body, YELLOW, [0.1, 0.25, 0], [2.5, 0.75, inner - 0.05]);        // hull
  box(body, YELLOW, [0.85, 0.75, 0], [1.2, 0.5, inner * 0.75]);        // engine hood
  box(body, DARK, [1.47, 0.62, 0], [0.06, 0.62, inner * 0.65]);        // grille
  part(body, new THREE.CylinderGeometry(0.05, 0.05, 0.55, 10).translate(0.9, 1.25, 0.3), DARK); // exhaust
  box(body, GLASS, [-0.35, 1.1, 0], [1.0, 0.95, inner * 0.8]);         // cab
  for (const x of [-0.85, 0.15]) for (const z of [-1, 1]) box(body, YELLOW, [x, 1.1, z * inner * 0.4], [0.09, 0.97, 0.09]);
  box(body, YELLOW, [-0.35, 1.62, 0], [1.25, 0.1, inner * 0.95]);      // roof
  box(body, DARK, [-1.2, 0.45, 0], [0.35, 0.5, inner * 0.8]);          // rear block

  // ---------- blades, only the fitted one showing, with the soil it carries drawn as a wedge in front
  const blade = new THREE.Group(); scene.add(blade);
  const fitted = {};
  for (const [id, { width, height, fill }] of Object.entries(FEEL.blades)) {
    const g = fitted[id] = new THREE.Group(); blade.add(g);
    const wing = id === 'u' ? 0.6 : 0, flat = width - wing * 2; // the U-blade's ends turn forward
    const plate = (parent, w) => {
      box(parent, YELLOW, [-0.07, height * 0.575, 0], [0.14, height * 0.85, w]);
      box(parent, STEEL, [-0.07, height * 0.075, 0], [0.18, height * 0.15, w]);
    };
    plate(g, flat);
    if (wing) for (const side of [-1, 1]) {
      const end = new THREE.Group(); g.add(end); plate(end, wing * 1.15);
      end.position.set(wing * 0.27, 0, side * (flat / 2 + wing / 2)); end.rotation.y = side * 0.5;
    }
    if (id === 'trench') for (const z of [-0.3, 0, 0.3]) box(g, STEEL, [0.08, 0.06, z], [0.3, 0.1, 0.1]); // teeth
    const slope = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(2 * fill, 0), new THREE.Vector2(0, 1)]);
    g.carried = part(g, new THREE.ExtrudeGeometry(slope, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5), SOIL);
  }

  // ---------- push arms, stretched each frame from the track frames to the blade
  const arms = [-1, 1].map(side => {
    const m = part(body, new THREE.BoxGeometry(0.1, 0.16, 1).translate(0, 0, 0.5), YELLOW);
    m.position.set(-0.2, tracks.wheel - ride, side * (gauge / 2 + trackWidth / 2 + 0.08));
    return { m, side };
  });

  const target = new THREE.Vector3(), from = new THREE.Vector3();
  function place() {
    const b = sim.blade;
    tracks.place(dozer.pose());
    blade.position.set(b.x, b.edge, b.z); blade.rotation.y = -b.heading;
    for (const id in fitted) fitted[id].visible = id === dozer.bladeId;
    const { carried } = fitted[dozer.bladeId], h = b.height * Math.sqrt(b.load / b.capacity); // the wedge's volume is the load
    carried.visible = h > 0.02; carried.scale.set(h || 1, h || 1, b.width);

    body.updateMatrixWorld(); blade.updateMatrixWorld();
    for (const { m, side } of arms) {
      blade.localToWorld(target.set(-0.1, b.height * 0.3, side * Math.min(Math.abs(m.position.z), b.width / 2 - 0.1))); // straight ahead, or in to a narrow blade
      m.lookAt(target);
      m.scale.z = body.localToWorld(from.copy(m.position)).distanceTo(target);
    }
  }
  return { place };
}
