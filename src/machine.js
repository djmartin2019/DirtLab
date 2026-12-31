// The dozer's model. Local +x is forward and +z is its right side; the origin is the centre of mass.
import * as THREE from 'three';
import { FEEL } from '../feel.js';

const YELLOW = 0xffc414, DARK = 0x2b2b2d, STEEL = 0x55565a, GLASS = 0x20343f, SOIL = 0xc9905c;

export function createMachine(scene, sim, dozer) {
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.6); sun.position.set(-0.8, 0.75, -0.4);
  scene.add(sun, new THREE.HemisphereLight(0xcfe6ff, 0x8a7a60, 1.6)); // the land has its own lighting in its shader

  const part = (parent, geometry, color) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color })); m.renderOrder = 2; parent.add(m); return m;
  };
  const box = (parent, color, [x, y, z], [w, h, d]) => part(parent, new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

  // ---------- body
  const { length, gauge, trackWidth, ride } = FEEL.dozer;
  const body = new THREE.Group(); scene.add(body);
  const wheel = 0.36, half = length / 2 - wheel, inner = gauge - trackWidth, links = [];
  for (const side of [-1, 1]) {
    const z = side * gauge / 2, y = wheel - ride;
    box(body, DARK, [0, y, z], [half * 2, wheel * 2, trackWidth]);
    for (const x of [-half, half]) part(body, new THREE.CylinderGeometry(wheel, wheel, trackWidth, 20).rotateX(Math.PI / 2).translate(x, y, z), DARK);
    box(body, YELLOW, [0, y, z + side * trackWidth * 0.5], [half * 1.7, 0.2, 0.06]); // track frame
    for (let i = 0; i < 18; i++) { const m = box(body, STEEL, [0, 0, 0], [0.07, 0.05, trackWidth + 0.02]); links.push({ m, side, y, z, at: i / 18 }); }
  }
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
    m.position.set(-0.2, wheel - ride, side * (gauge / 2 + trackWidth / 2 + 0.08));
    return { m, side };
  });

  const target = new THREE.Vector3(), from = new THREE.Vector3(), rolled = { [-1]: 0, 1: 0 };
  let last = null;
  // Where a track link sits, given how far round the loop it is (0 to 1).
  function setLink({ m, y, z, at }, metres) {
    const round = Math.PI * wheel, loop = 4 * half + 2 * round;
    let d = (((at * loop + metres) % loop) + loop) % loop, x, h, tilt = 0;
    if (d < 2 * half) { x = -half + d; h = wheel; }                                 // along the top, forward
    else if ((d -= 2 * half) < round) { const a = d / wheel; x = half + Math.sin(a) * wheel; h = Math.cos(a) * wheel; tilt = -a; }
    else if ((d -= round) < 2 * half) { x = half - d; h = -wheel; }                 // along the ground, back
    else { const a = (d - 2 * half) / wheel; x = -half - Math.sin(a) * wheel; h = -Math.cos(a) * wheel; tilt = Math.PI - a; }
    m.position.set(x, y + h, z); m.rotation.z = tilt;
  }

  function place() {
    const p = dozer.pose(), b = sim.blade;
    body.position.set(p.x, p.y, p.z); body.quaternion.copy(p.rotation);
    if (last) {
      const ahead = (p.x - last.x) * Math.cos(p.heading) + (p.z - last.z) * Math.sin(p.heading), turned = p.heading - last.heading;
      if (Math.abs(ahead) < 1) for (const side of [-1, 1]) rolled[side] += ahead - side * turned * gauge / 2; // a jump is an undo or reset
    }
    last = p;
    for (const l of links) setLink(l, rolled[l.side]);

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
