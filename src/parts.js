// What both machine models are made of: toy materials and rounded parts. Local +x is forward and +z is the right side;
// the origin is the centre of mass.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FEEL } from '../feel.js';

const SOIL = 0xc9905c, dust = { value: new THREE.Color(SOIL) }, { gloss, chips, sand: dusty } = FEEL.toys;

// Soil that something is carrying. One material, so that view.dress() can make it sand.
export const soilPaint = new THREE.MeshLambertMaterial({ color: SOIL });
export const soilColor = sand => { soilPaint.color.set(sand ? 0xd6c8ac : SOIL); dust.value.copy(soilPaint.color); };

// ---------- materials
// Materials that reflect surroundings(). Those made before it are given them then.
const reflecting = []; let around = null;
export const shiny = m => { reflecting.push(m); m.envMap = around; return m; };
// chip: how easily the edges wear through, to the colour in under. dirty: how much soil clings.
function toy({ color, roughness, metalness = 0, chip = 0, under = 0x77746e, dirty = 1, shine = 1 }) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: shine });
  const own = { dust, chip: { value: chip * chips }, under: { value: new THREE.Color(under) }, dirty: { value: dirty * dusty } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 worn; varying vec2 vWorn; varying vec3 vAt; varying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorn=worn; vAt=position; vUp=normalize(mat3(modelMatrix)*objectNormal).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 dust, under; uniform float chip, dirty; varying vec2 vWorn; varying vec3 vAt; varying float vUp;
float hash3(vec3 p){p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float lumps(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float rub=lumps(vAt*5.+3.)*.65+lumps(vAt*23.)*.35, bare=smoothstep(.0,.05,chip*vWorn.x*1.15+.12*step(.01,chip)*vWorn.x-rub);  // paint worn through on the edges
  float fine=lumps(vAt*31.), cling=smoothstep(.45,.95,lumps(vAt*3.1+9.)*.5+fine*.25+vWorn.y*.45+max(vUp,0.)*.22-.12)*dirty; // soil low down, and on ledges
  cling=clamp(cling,0.,.85);
  diffuseColor.rgb=mix(mix(diffuseColor.rgb*(.94+.1*rub),under,bare),dust*(.75+.35*fine),cling);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor=mix(mix(roughnessFactor+.12*rub,.5,bare),1.,cling);');
  };
  m.customProgramCacheKey = () => 'toy';
  return shiny(m);
}
export const plastic = color => toy({ color, roughness: 0.38, dirty: 0.16 }); // moulded, in a child's colours
export const BRASS = toy({ color: 0xc9973a, roughness: 0.3, metalness: 0.9, dirty: 0.4 });
export const PAINT = toy({ color: 0xffaa00, roughness: 1 - gloss, chip: 1, dirty: 0.8 });  // enamel on pressed steel
export const PLASTIC = toy({ color: 0x1d1d20, roughness: 0.55, dirty: 0.7 });
export const RUBBER = toy({ color: 0x242426, roughness: 0.85, dirty: 1.25, shine: 0.5 });
export const STEEL = toy({ color: 0x6d6e72, roughness: 0.45, metalness: 0.55, chip: 1, under: 0xb9b8b4 });
export const CHROME = toy({ color: 0xe4e6e8, roughness: 0.16, metalness: 1, dirty: 0.15 });
export const GLASS = toy({ color: 0x14252e, roughness: 0.08, dirty: 0.35 });
export const LAMP = toy({ color: 0xfff3d0, roughness: 0.2, dirty: 0.2 });
export const AMBER = toy({ color: 0xff7a12, roughness: 0.2, dirty: 0.2 });

// What the shiny parts reflect: a bright sky, a soft sun, a dark line of trees and the ground.
export function surroundings(renderer) {
  const g = new THREE.SphereGeometry(10, 48, 32), p = g.getAttribute('position'), rgb = new Float32Array(p.count * 3), c = new THREE.Color(), v = new THREE.Vector3();
  const { x, y, z } = FEEL.photo.sun, sun = new THREE.Vector3(x, y, z).normalize();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    if (v.y > 0.16) c.setRGB(0.62, 0.78, 1).multiplyScalar(0.75 + 0.5 * v.y); else if (v.y > 0) c.setRGB(0.1, 0.13, 0.06); else c.setRGB(0.34, 0.28, 0.18);
    const near = Math.max(0, (v.dot(sun) - 0.86) / 0.14); c.r += 5 * near; c.g += 4.3 * near; c.b += 3.2 * near;
    c.toArray(rgb, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })), maker = new THREE.PMREMGenerator(renderer);
  const { texture } = maker.fromScene(new THREE.Scene().add(sky), 0.02);
  around = texture; for (const m of reflecting) { m.envMap = texture; m.needsUpdate = true; }
  maker.dispose(); g.dispose(); sky.material.dispose();
}

// ---------- shapes
// Collects the parts of one rigid piece, then bake() makes one mesh for each material.
export class Moulding {
  parts = new Map();
  // edges: a geometry whose normals still line up with the axes, so that slanted ones are its rounded edges.
  add(material, geometry, { edges = false, turn } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, n = g.getAttribute('normal'), worn = new Float32Array(n.count * 2);
    if (edges) for (let i = 0; i < n.count; i++) worn[i * 2] = Math.min(1, (1 - Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))) * 3.4);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setAttribute('worn', new THREE.BufferAttribute(worn, 2));
    if (turn) g.applyMatrix4(turn);
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g); return this;
  }
  // A block with rounded edges. tilt: about the z axis, around its own centre.
  block(material, [x, y, z], [w, h, d], round = 0.06, tilt = 0) {
    return this.add(material, new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.01, h / 2.01, d / 2.01)), { edges: true, turn: new THREE.Matrix4().makeRotationZ(tilt).setPosition(x, y, z) });
  }
  // A round part with softened rims, along an axis: 'x', 'y' or 'z'.
  round(material, [x, y, z], r, l, axis = 'y', sides = 24) {
    const b = Math.min(r * 0.25, l * 0.3, 0.05), half = l / 2, g = new THREE.LatheGeometry([[0, -half], [r - b, -half], [r - b * 0.3, -half + b * 0.3], [r, -half + b], [r, half - b], [r - b * 0.3, half - b * 0.3], [r - b, half], [0, half]].map(p => new THREE.Vector2(...p)), sides);
    if (axis === 'x') g.rotateZ(-Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(material, g.translate(x, y, z));
  }
  // An outline in x and y, as thick as `wide` along z, with rounded edges.
  slab(material, outline, wide, round = 0.05, z = 0) {
    const shape = Array.isArray(outline) ? new THREE.Shape(outline.map(p => new THREE.Vector2(...p))) : outline;
    const g = new THREE.ExtrudeGeometry(shape, { depth: wide - round * 2, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: 2, curveSegments: 10 });
    return this.add(material, g.translate(0, 0, z - wide / 2 + round));
  }
  // The head of a toy's screw, facing out along z. side: 1 or -1.
  screw([x, y, z], side, r = 0.055) {
    this.round(STEEL, [x, y, z], r, 0.03, 'z', 14);
    for (const [w, h] of [[r * 1.3, 0.018], [0.018, r * 1.3]]) this.add(PLASTIC, new THREE.BoxGeometry(w, h, 0.01).translate(x, y, z + side * 0.016));
    return this;
  }
  // low: [clean, dirty], the heights between which soil builds up.
  bake(parent, low = null) {
    for (const [material, list] of this.parts) {
      const g = mergeGeometries(list), p = g.getAttribute('position'), worn = g.getAttribute('worn');
      for (let i = 0; i < p.count; i++) worn.setY(i, low ? THREE.MathUtils.clamp((p.getY(i) - low[0]) / (low[1] - low[0]), 0, 1) : 0.4);
      parent.add(solid(new THREE.Mesh(g, material)));
    }
    return parent;
  }
}
const solid = m => { m.renderOrder = 2; m.castShadow = m.receiveShadow = true; return m; };

// A hydraulic ram: a barrel with a bright rod that slides out of it. Its place() takes both ends, in the parent's space.
export function createRam(parent, r, length) {
  const ram = new THREE.Group(), rod = new THREE.Group(), barrel = new THREE.Group(); parent.add(ram); ram.add(rod, barrel);
  new Moulding().round(CHROME, [0, 0, 0.5], r * 0.55, 1, 'z', 14).bake(rod);
  new Moulding().round(PLASTIC, [0, 0, length / 2], r, length, 'z', 18).round(STEEL, [0, 0, length - 0.04], r * 1.15, 0.1, 'z', 18).bake(barrel);
  const ends = new Moulding().round(STEEL, [0, 0, 0], r * 1.25, r * 2.6, 'x', 14).bake(new THREE.Group()); ram.add(ends);
  const way = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
  return (from, to) => {
    way.subVectors(to, from); const l = way.length();
    ram.position.copy(from); ram.quaternion.setFromUnitVectors(z, way.divideScalar(l));
    rod.scale.z = l; barrel.scale.z = Math.min(1, (l - 0.05) / length);
  };
}

// Puts a machine's body where the machine is, turned the way it is. The returned function takes a pose() each frame, and gives
// how far each side has rolled since the last one, as { -1: left, 1: right } in metres.
export function createStand(body, gauge) {
  let last = null;
  return p => {
    body.position.set(p.x, p.y, p.z);
    body.quaternion.copy(p.rotation);
    const was = last ?? p; last = p;
    const ahead = (p.x - was.x) * Math.cos(p.heading) + (p.z - was.z) * Math.sin(p.heading), turned = p.heading - was.heading;
    if (Math.abs(ahead) >= 1) return { [-1]: 0, 1: 0 }; // a jump is an undo or reset
    return { [-1]: ahead + turned * gauge / 2, 1: ahead - turned * gauge / 2 };
  };
}

// Two rubber tracks whose links and wheels roll as the machine moves. Sizes come from the machine's entry in FEEL.
export function createTracks(body, { length, gauge, trackWidth, ride }) {
  const wheel = 0.36, half = length / 2 - wheel, count = Math.round(length * 7.4), y = wheel - ride, wheels = [], links = [];
  const still = new Moulding(), loop = r => { const s = new THREE.Shape(); s.moveTo(-half, -r); s.lineTo(half, -r); s.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2); s.lineTo(-half, r); s.absarc(-half, 0, r, Math.PI / 2, Math.PI * 1.5); return s; };
  for (const side of [-1, 1]) {
    const z = side * gauge / 2, out = z + side * trackWidth / 2, belt = new Moulding().slab(RUBBER, loop(wheel - 0.02), trackWidth - 0.04, 0.04, z);
    for (const [m, list] of belt.parts) for (const g of list) still.add(m, g.translate(0, y, 0));
    still.block(PAINT, [0, y, out], [half * 2 - 0.5, 0.26, 0.1], 0.05);                              // track frame
    for (const k of [-1, 0, 1]) still.round(PLASTIC, [k * half * 0.5, y - 0.2, out], 0.11, 0.08, 'z', 18); // rollers
    for (const k of [-1, 1]) still.screw([k * half * 0.45, y + 0.03, out + side * 0.055], side);
    for (const x of [-half, half]) {
      const g = new THREE.Group(); g.position.set(x, y, out); body.add(g); wheels.push({ g, side });
      const m = new Moulding().round(PAINT, [0, 0, 0], 0.25, 0.1, 'z', 26).round(PLASTIC, [0, 0, side * 0.04], 0.1, 0.08, 'z', 18);
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; m.round(PLASTIC, [Math.cos(a) * 0.17, Math.sin(a) * 0.17, side * 0.045], 0.032, 0.03, 'z', 10); }
      m.bake(g);
    }
    for (let i = 0; i < count; i++) links.push({ side, z, at: i / count });
  }
  still.bake(body, [0.1, -ride]);
  const cleat = new RoundedBoxGeometry(0.1, 0.09, trackWidth + 0.02, 2, 0.025); cleat.deleteAttribute('uv');
  cleat.setAttribute('worn', new THREE.BufferAttribute(new Float32Array(cleat.getAttribute('position').count * 2).fill(0.7), 2));
  const tread = solid(new THREE.InstancedMesh(cleat, RUBBER, links.length)); tread.frustumCulled = false; body.add(tread);

  // Where a track link sits, given how far round the loop it is (0 to 1).
  const spot = new THREE.Object3D(), { position, rotation } = spot;
  function setLink(i, { z, at }, metres) {
    const r = wheel - 0.02, round = Math.PI * wheel, all = 4 * half + 2 * round;
    let d = (((at * all + metres) % all) + all) % all, x, h, tilt = 0;
    if (d < 2 * half) { x = -half + d; h = r; }                                 // along the top, forward
    else if ((d -= 2 * half) < round) { const a = d / wheel; x = half + Math.sin(a) * r; h = Math.cos(a) * r; tilt = -a; }
    else if ((d -= round) < 2 * half) { x = half - d; h = -r; }                 // along the ground, back
    else { const a = (d - 2 * half) / wheel; x = -half - Math.sin(a) * r; h = -Math.cos(a) * r; tilt = Math.PI - a; }
    position.set(x, y + h, z); rotation.z = tilt; spot.updateMatrix(); tread.setMatrixAt(i, spot.matrix);
  }
  const rolled = { [-1]: 0, 1: 0 }, stand = createStand(body, gauge);
  // Move the body to a pose, and the links by however far that was.
  function place(p) {
    const moved = stand(p); for (const side of [-1, 1]) rolled[side] += moved[side];
    links.forEach((l, i) => setLink(i, l, rolled[l.side])); tread.instanceMatrix.needsUpdate = true;
    for (const { g, side } of wheels) g.rotation.z = -rolled[side] / wheel;
  }
  return { place, wheel };
}
