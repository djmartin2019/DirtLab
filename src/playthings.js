// The child's things: the spade, bucket and watering can that are the hand tools, the hose that feeds a spring, and what
// was left lying about. All plastic, all only drawn. Toy metres at 1:25, so a 20 cm bucket is 5 m tall.
import * as THREE from 'three';
import { HOSE, hosePath } from '../hose.js';
import { Moulding, plastic, soilPaint, BRASS } from './parts.js';

const RED = plastic(0xd8372a), BLUE = plastic(0x2468c4), WHITE = plastic(0xf0ebdd), TEAL = plastic(0x12a39a), YELLOW = plastic(0xf4c21c), PINK = plastic(0xe0559a), GREEN = plastic(0x2f7d3c), FOIL = plastic(0xd9dcdf);
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), lathe = (points, sides = 40) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), sides);
const tube = (points, r, sides = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 28, r, sides);

// Point down, standing on its tip, with its hollow side toward +z.
export function spade() {
  const s = new THREE.Shape(); s.moveTo(-1.3, 4); s.lineTo(1.3, 4); s.lineTo(1.25, 1.5); s.quadraticCurveTo(0.9, 0.3, 0, 0); s.quadraticCurveTo(-0.9, 0.3, -1.25, 1.5); s.closePath();
  const flat = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 10 });
  const m = new Moulding().add(BLUE, flat);
  for (const x of [-1.25, 1.25]) m.block(BLUE, [x, 2.8, 0.22], [0.16, 2.5, 0.42], 0.07);                 // turned-up sides
  m.block(BLUE, [0, 3, 0.14], [0.3, 2, 0.24], 0.1).round(BLUE, [0, 6, 0.08], 0.36, 4.4).round(WHITE, [0, 8.1, 0.08], 0.5, 0.3);
  m.add(BLUE, new THREE.TorusGeometry(0.95, 0.27, 12, 28), { turn: at(0, 9.1, 0.08) });
  return m.bake(new THREE.Group(), [5, 0]);
}
// Standing up, with its mouth 5 up and 2.8 across. fill(0 to 1) shows soil in it.
export function bucket() {
  const g = new THREE.Group(), inside = y => 1.72 + y * 0.17;
  const m = new Moulding().add(RED, lathe([[0, 0], [1.75, 0], [1.9, 0.12], [2.5, 4.5], [2.78, 4.56], [2.8, 4.95], [2.66, 5], [2.5, 4.85], [1.72, 0.3], [0, 0.3]]));
  for (const y of [1.3, 1.6]) m.add(RED, new THREE.TorusGeometry(1.92 + y * 0.135, 0.06, 6, 40).rotateX(Math.PI / 2), { turn: at(0, y, 0) });
  for (const s of [-1, 1]) m.round(WHITE, [0, 4.55, s * 2.75], 0.3, 0.3, 'z');
  m.add(WHITE, new THREE.TorusGeometry(2.78, 0.13, 8, 40, Math.PI).rotateY(Math.PI / 2).rotateZ(-1.25), { turn: at(0, 4.55, 0) }); // the handle, fallen to one side
  m.bake(g, [4, 0]);
  const soil = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2), soilPaint); soil.renderOrder = 2; soil.receiveShadow = true; g.add(soil);
  g.fill = full => { const y = 0.5 + full * 3.9, r = inside(y); soil.visible = full > 0.01; soil.position.y = y; soil.scale.set(r, 0.25 + full * 0.9, r); };
  g.fill(0);
  return g;
}
export const ROSE = new THREE.Vector3(-5.2, 5.1, 0); // where the water comes out of the can
// Standing up, its spout toward -x.
export function can() {
  const m = new Moulding().add(TEAL, lathe([[0, 0], [2.1, 0], [2.3, 0.2], [2.2, 3.9], [2.0, 4.15], [1.3, 4.2], [1.25, 4.05], [1.9, 3.8], [0, 3.7]]));
  m.add(TEAL, tube([[-1.9, 0.9, 0], [-3.1, 1.7, 0], [-4.2, 3.6, 0], [-5, 4.85, 0]], 0.36, 14));
  m.add(WHITE, lathe([[0.3, -0.5], [0.95, 0.15], [0.95, 0.3], [0, 0.36]], 24), { turn: at(ROSE.x, ROSE.y, 0).multiply(new THREE.Matrix4().makeRotationZ(0.65)) });
  m.add(TEAL, tube([[-1.2, 4, 0], [-0.9, 5.6, 0], [0.9, 6, 0], [2.6, 4.6, 0], [2.3, 1.6, 0]], 0.28, 12));
  return m.bake(new THREE.Group(), [4, 0]);
}

// The hand tools where somebody dropped them in the grass. spot: x and z from the map's corner, and how far above the grass.
export function handTools() {
  const lay = (g, x, y, z, rx, ry, rz) => { g.rotation.set(rx, ry, rz); g.spot = new THREE.Vector3(x, y, z); return g; };
  return { bucket: lay(bucket(), 17, 2.6, -9, 0.35, 0.6, 1.45), spade: lay(spade(), 27, 0.5, -5.5, -1.5, 0, 1.9), can: lay(can(), 50, 0, -9, 0, 0.7, 0) };
}

// ---------- what was left lying about. box: see scenarios.js. wide: the sand, in metres
export function leftBehind(group, { lawn, top }, wide) {
  const put = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.position.set(x, y, z); g.rotation.set(rx, ry, rz); group.add(g); return g; };
  const sieve = new Moulding().add(YELLOW, lathe([[1.7, 0], [2.1, 1.3], [2.3, 1.35], [2.3, 1.55], [2, 1.5], [1.55, 0.05]])).block(YELLOW, [3, 1.42, 0], [1.7, 0.22, 0.6], 0.1);
  for (let i = -5; i <= 5; i++) { const x = i * 0.3, l = 2 * Math.sqrt(1.7 ** 2 - x * x); sieve.block(YELLOW, [x, 0.08, 0], [0.09, 0.1, l], 0.03).block(YELLOW, [0, 0.08, x], [l, 0.1, 0.09], 0.03); }
  put(sieve.bake(new THREE.Group(), [1, 0]), wide + 6.5, lawn + 0.35, 14, 0.12, 2.2, 0.05);

  const ring = r => Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 + 0.3, q = r * (i % 2 ? 0.5 : 1); return [Math.cos(a) * q, Math.sin(a) * q]; }); // a star mould, upside down on the boards
  const star = new Moulding().add(PINK, new THREE.ExtrudeGeometry(new THREE.Shape(ring(1.25).map(p => new THREE.Vector2(...p))), { depth: 0.7, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 }).rotateX(-Math.PI / 2)).round(PINK, [0, 0.95, 0], 0.3, 0.35);
  put(star.bake(new THREE.Group()), 9, top + 0.15, -0.65);

  const juice = new Moulding().block(PINK, [0, 1.3, 0], [1.6, 2.6, 1.05], 0.07).block(WHITE, [0, 1.35, 0], [1.64, 0.9, 1.09], 0.05).round(FOIL, [0.45, 2.62, 0], 0.13, 0.03).add(WHITE, tube([[0.45, 1.8, 0], [0.45, 3.1, 0], [0.5, 3.4, 0], [1.05, 3.75, 0]], 0.09, 8));
  for (const [x, y, r] of [[-0.3, 1.4, 0.3], [0.1, 1.28, 0.3]]) juice.round(RED, [x, y, 0], r, 1.14, 'z');  // two cherries, and no brand
  juice.block(GREEN, [-0.05, 1.72, 0], [0.4, 0.1, 1.13], 0.04, 0.4);
  put(juice.bake(new THREE.Group()), wide - 9, top, -0.62, 0, 0.35, 0);

  const sole = new THREE.Shape(); sole.moveTo(-1.8, 0); sole.bezierCurveTo(-1.9, 0.85, -0.5, 0.55, 0.3, 0.7); sole.bezierCurveTo(2.2, 1.05, 2.2, -0.75, 0.5, -0.72); sole.bezierCurveTo(-0.5, -0.6, -1.9, -0.85, -1.8, 0);
  const layer = (h, depth) => new THREE.ExtrudeGeometry(sole, { depth, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 12 }).rotateX(-Math.PI / 2).translate(0, h, 0);
  const shoe = new Moulding().add(WHITE, layer(0.05, 0.32)), upper = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  shoe.add(BLUE, upper.clone().scale(1.75, 0.95, 0.74), { turn: at(0.1, 0.4, 0) }).add(WHITE, upper.clone().scale(0.5, 0.5, 0.66), { turn: at(1.5, 0.42, 0) });
  shoe.add(BLUE, lathe([[0.72, 0], [0.7, 1], [0.78, 1.15], [0.68, 1.2], [0.58, 1], [0.58, 0.1], [0, 0.1]], 28).scale(1.35, 1, 1), { turn: at(-0.8, 0.42, 0) });
  for (const x of [0.3, 0.7]) shoe.block(WHITE, [x, 1.36 - x * 0.2, 0], [0.2, 0.1, 1.05], 0.045);        // straps
  put(shoe.bake(new THREE.Group(), [1, 0]), -7, lawn + 0.1, 41, 0, 2.3, 0.05);
}

// ---------- the tool in the player's hand. It leans away to the right, so that it does not cover the work.
export function createHand(scene) {
  const own = { spade: spade(), bucket: bucket(), can: can() }, root = new THREE.Group(), lean = new THREE.Group(); scene.add(root); root.add(lean);
  for (const g of Object.values(own)) lean.add(g);
  own.bucket.position.set(2.8, -5, 0); own.can.position.copy(ROSE).negate(); // each turns about the point that matters: tip, lip and rose
  const now = { work: 0, beat: 0, y: 0, shown: null }, rose = new THREE.Vector3();

  // held: { prop, x, z, radius, busy, amount } or null. floor: height of the ground there. yaw: of the camera.
  function place(seconds, held, floor, yaw) {
    root.visible = !!held; if (!held) { now.shown = null; return; }
    const { prop, x, z, radius, busy, amount } = held, k = t => 1 - Math.exp(-seconds * t);
    if (now.shown !== prop) Object.assign(now, { shown: prop, work: 0, y: floor });
    for (const id in own) own[id].visible = id === prop;
    now.work += ((busy ? 1 : 0) - now.work) * k(9); now.y += (floor - now.y) * k(14); now.beat = busy ? now.beat + seconds * 13 : 0;
    const w = now.work, size = Math.min(1.35, Math.max(0.42, radius / { spade: 2.1, bucket: 2.7, can: 2.6 }[prop])), chop = Math.sin(now.beat) * w;
    root.rotation.y = yaw; lean.scale.setScalar(size);
    if (prop === 'spade') { root.position.set(x, now.y + 0.7 - w * 1.1 + chop * 0.35, z); lean.rotation.set(0.5 + chop * 0.14, 0, -0.5); }
    if (prop === 'bucket') { root.position.set(x, now.y + Math.max(4.7, 5 * size + 0.8 - w * 0.6), z); lean.rotation.set(0, 0, w * 1.95); own.bucket.fill(amount); }
    if (prop === 'can') { root.position.set(x, now.y + 5.1 * size + 0.9, z); lean.rotation.set(0, 0, w * 0.75); }
    root.updateMatrixWorld();
  }
  // Water leaving the can: { x, y, z, vx, vy, vz, wide, rate } or null.
  function jet() {
    if (now.shown !== 'can' || now.work < 0.6) return null;
    lean.getWorldPosition(rose); return { x: rose.x, y: rose.y, z: rose.z, vx: 0, vy: -1, vz: 0, wide: 1.5 * lean.scale.x, rate: 190 };
  }
  return { place, jet };
}

// ---------- a garden hose for each spring, lying on whatever the ground is now
// outside(x, z): height of the lawn beyond the map, where the hose comes from.
export function createHoses(scene, sim, outside) {
  let hoses = [], count = 0, stale = true;
  const nozzle = () => new Moulding().round(BRASS, [0.3, 0, 0], 0.36, 0.9, 'x').round(BRASS, [0.95, 0, 0], 0.25, 0.6, 'x').round(GREEN, [-0.25, 0, 0], 0.42, 0.4, 'x').bake(new THREE.Group());
  const X = new THREE.Vector3(1, 0, 0), way = new THREE.Vector3();
  function lay(h) {
    const path = hosePath(sim, h.spring).map(p => ({ ...p, y: Math.max(p.y, sim.heightAt(p.x, p.z) + depthAt(p.x, p.z) + HOSE * 0.5) })); // it floats
    const [a, b] = path, ox = a.x < 0.01 ? -1 : a.x > 63.7 ? 1 : 0, oz = ox ? 0 : a.z < 0.01 ? -1 : 1, sx = (a.x - b.x) * 3, sz = (a.z - b.z) * 3; // on out over the grass, curving away
    const tail = Array.from({ length: 22 }, (_, i) => { const d = (22 - i) ** 1.6, bend = Math.sin(d * 0.07) * 9 * Math.min(1, d / 20), x = a.x + ox * d + (oz ? bend + sx * Math.min(1, d / 6) : 0), z = a.z + oz * d + (ox ? bend + sz * Math.min(1, d / 6) : 0); return { x, y: outside(x, z) + HOSE, z }; });
    path.unshift(...tail);
    const mark = path.reduce((s, p) => s + Math.round(p.y * 25) * 31 % 9973, 0); if (mark === h.mark) return;
    h.mark = mark; const last = path.length - 1; for (let i = 0; i < 6; i++) path[last - i].y += 0.9 * (1 - i / 6) ** 2; // the end is propped up
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(p.x, p.y, p.z))), 220, HOSE, 10).toNonIndexed(); g.deleteAttribute('uv');
    g.setAttribute('worn', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2).fill(0.3), 2));
    h.tube.geometry.dispose(); h.tube.geometry = g; h.end = path[last];
    way.set(h.spring.x - h.end.x, 0.1, h.spring.z - h.end.z).normalize(); h.nozzle.position.set(h.end.x, h.end.y, h.end.z); h.nozzle.quaternion.setFromUnitVectors(X, way); h.way = way.clone();
  }
  const depthAt = (x, z) => sim.water.depth[Math.round(z * 4) * 256 + Math.round(x * 4)];
  function place() {
    const list = sim.water.springs;
    if (list.length !== hoses.length || stale) {
      stale = false; for (const h of hoses) { scene.remove(h.tube, h.nozzle); h.tube.geometry.dispose(); h.nozzle.traverse(o => o.geometry?.dispose()); }
      hoses = list.map(spring => { const tube = new THREE.Mesh(new THREE.BufferGeometry(), GREEN); tube.renderOrder = 2; tube.castShadow = tube.receiveShadow = true; tube.frustumCulled = false; const h = { spring: { ...spring }, tube, nozzle: nozzle(), mark: null }; scene.add(tube, h.nozzle); return h; });
      count = 0;
    }
    const due = count++ % 20 === 0;
    hoses.forEach((h, i) => { const p = list[i], moved = h.spring.x !== p.x || h.spring.z !== p.z; h.spring = { ...p }; if (moved) h.mark = null; if (due || moved) lay(h); });
  }
  // Water leaving each running hose, as in createHand().
  function jets() {
    return hoses.filter((h, i) => sim.water.springs[i]?.left > 0 && !sim.water.springs[i].off).map(({ end, way: w }) => ({ x: end.x + w.x * 1.2, y: end.y + 0.1, z: end.z + w.z * 1.2, vx: w.x * 2.6, vy: 1, vz: w.z * 2.6, wide: 0.12, rate: 110 }));
  }
  // Where the hose of a spring ends, once it has been drawn.
  const end = ({ x, z }) => hoses.find(h => h.spring.x === x && h.spring.z === z)?.end;
  return { place, jets, end, forget() { stale = true; } }; // forget: the lawn has changed
}
