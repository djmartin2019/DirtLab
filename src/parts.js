// Pieces both machine models are made of. Local +x is forward and +z is the right side; the origin is the centre of mass.
import * as THREE from 'three';

export const YELLOW = 0xffc414, DARK = 0x2b2b2d, STEEL = 0x55565a, GLASS = 0x20343f, SOIL = 0xc9905c;

// Soil that something is carrying. One material, so that view.dress() can make it sand.
export const soilPaint = new THREE.MeshLambertMaterial({ color: SOIL });
export const soilColor = sand => soilPaint.color.set(sand ? 0xd6c8ac : SOIL);

export const part = (parent, geometry, color) => {
  const m = new THREE.Mesh(geometry, color.isMaterial ? color : new THREE.MeshLambertMaterial({ color })); m.renderOrder = 2; m.castShadow = m.receiveShadow = true; parent.add(m); return m;
};
export const box = (parent, color, [x, y, z], [w, h, d]) => part(parent, new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

// Two tracks whose links roll as the machine moves. Sizes come from the machine's entry in FEEL.
export function createTracks(body, { length, gauge, trackWidth, ride }) {
  const wheel = 0.36, half = length / 2 - wheel, links = [];
  for (const side of [-1, 1]) {
    const z = side * gauge / 2, y = wheel - ride;
    box(body, DARK, [0, y, z], [half * 2, wheel * 2, trackWidth]);
    for (const x of [-half, half]) part(body, new THREE.CylinderGeometry(wheel, wheel, trackWidth, 20).rotateX(Math.PI / 2).translate(x, y, z), DARK);
    box(body, YELLOW, [0, y, z + side * trackWidth * 0.5], [half * 1.7, 0.2, 0.06]); // track frame
    for (let i = 0; i < 18; i++) { const m = box(body, STEEL, [0, 0, 0], [0.07, 0.05, trackWidth + 0.02]); links.push({ m, side, y, z, at: i / 18 }); }
  }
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
  const rolled = { [-1]: 0, 1: 0 };
  let last = null;
  // Move the body to a pose, and the links by however far that was.
  function place(p) {
    body.position.set(p.x, p.y, p.z); body.quaternion.copy(p.rotation);
    if (last) {
      const ahead = (p.x - last.x) * Math.cos(p.heading) + (p.z - last.z) * Math.sin(p.heading), turned = p.heading - last.heading;
      if (Math.abs(ahead) < 1) for (const side of [-1, 1]) rolled[side] += ahead - side * turned * gauge / 2; // a jump is an undo or reset
    }
    last = p;
    for (const l of links) setLink(l, rolled[l.side]);
  }
  return { place, wheel };
}
