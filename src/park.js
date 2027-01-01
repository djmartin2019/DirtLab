// The park beyond the sandbox: trees, a swing set, a slide and a bench. Scenery only, and usually out of focus, so the
// shapes are simple. Everything here is written in centimetres of the real park, then scaled to toy metres (1:25).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { N, C } from '../sim.js';

const CM = 0.25, MID = (N - 1) * C / 2; // one park centimetre is 0.25 toy metres
export const SHADE = 1600;             // toy metres across the picture of the park's shadows
const hash = n => { const s = Math.sin(n * 91.7 + 47.3) * 43758.5453; return s - Math.floor(s); };
const Y = new THREE.Vector3(0, 1, 0);

// Shapes are collected and merged, one mesh for the whole park. Colour is per corner.
class Pile {
  parts = [];
  add(geometry, color, matrix) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, n = g.getAttribute('position').count, rgb = new Float32Array(n * 3), c = new THREE.Color(color);
    if (!g.getAttribute('color')) { for (let i = 0; i < n; i++) c.toArray(rgb, i * 3); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); }
    g.deleteAttribute('uv'); if (matrix) g.applyMatrix4(matrix);
    this.parts.push(g);
  }
  // A round bar between two points, in centimetres.
  bar(a, b, r, color, matrix, r2 = r, sides = 8) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), l = from.distanceTo(to);
    const m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, to.sub(from).normalize()), new THREE.Vector3(1, 1, 1));
    this.add(new THREE.CylinderGeometry(r2, r, l, sides), color, m.premultiply(matrix));
  }
  box([x, y, z], [w, h, d], color, matrix, tilt = 0) { this.add(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), color, matrix); }
}

function tree(pile, place, seed) {
  const tall = 620 + hash(seed) * 420, trunk = 15 + hash(seed + 1) * 9, lean = (hash(seed + 2) - 0.5) * 60;
  pile.bar([0, -5, 0], [lean, tall * 0.55, 0], trunk, 0x5d4a38, place, trunk * 0.6, 10);
  for (let b = 0; b < 4; b++) { const a = b * 1.7 + seed, r = tall * 0.22; pile.bar([lean * 0.7, tall * 0.38, 0], [lean + Math.cos(a) * r, tall * 0.62, Math.sin(a) * r], trunk * 0.4, 0x5d4a38, place, 3, 6); }
  for (let b = 0; b < 15; b++) { // leaves, in rough balls: darker underneath
    const a = b * 2.4 + seed, ring = Math.sqrt((b + 0.5) / 15) * tall * 0.27, y = tall * (0.84 - 0.24 * (b / 15) + 0.1 * (hash(seed + b * 7) - 0.5)), r = tall * (0.12 + 0.06 * hash(seed + b * 3));
    const g = new THREE.IcosahedronGeometry(r, 4), p = g.getAttribute('position'), n = g.getAttribute('normal'), rgb = new Float32Array(p.count * 3), v = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).divideScalar(r);
      const q = Math.round(v.x * 50) * 3 + Math.round(v.y * 50) * 151 + Math.round(v.z * 50) * 7057 + b * 13, rough = hash(q % 9973); // the same at a corner that triangles share
      n.setXYZ(i, v.x + (rough - 0.5) * 0.9, v.y + 0.2, v.z + (hash(q % 7919) - 0.5) * 0.9);
      c.setHSL(0.235 + rough * 0.05, 0.46, 0.18 + 0.09 * (v.y + 1) + rough * 0.09).toArray(rgb, i * 3);
      const d = r * (0.84 + 0.34 * rough); p.setXYZ(i, v.x * d, v.y * d * 0.85, v.z * d);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.translate(lean + Math.cos(a) * ring, y, Math.sin(a) * ring);
    pile.add(g, 0, place);
  }
}

function swings(pile, place) { // two seats, one of them still a little twisted from the last go
  const RED = 0xb8402f, CHAIN = 0x8d9094;
  for (const x of [-170, 170]) for (const z of [-90, 90]) pile.bar([x * 1.1, -4, z], [x, 225, 0], 4.5, RED, place);
  pile.bar([-178, 225, 0], [178, 225, 0], 5, RED, place);
  for (const x of [-170, 170]) pile.bar([x * 1.055, 95, -52], [x * 1.055, 95, 52], 3, RED, place);
  for (const [x, back] of [[-75, 22], [75, -6]]) {
    const y = 48 + Math.abs(back) * 0.15;
    for (const d of [-22, 22]) pile.bar([x + d, 222, 0], [x + d, y, back], 1.1, CHAIN, place, 1.1, 5);
    pile.box([x, y, back], [48, 4, 17], 0x2c2c30, place);
  }
}

function slide(pile, place) { // steel, with a ladder and a platform
  const BLUE = 0x2f6da8, STEEL = 0xb9bec2, YELLOW = 0xe0b12f;
  for (const x of [-28, 28]) {
    pile.bar([x, -4, -95], [x, 250, -40], 3.2, YELLOW, place); pile.bar([x, -4, 25], [x, 250, 25], 3.2, YELLOW, place); pile.bar([x, 250, -40], [x, 250, 25], 3.2, YELLOW, place);
  }
  for (let s = 0; s < 7; s++) { const y = 22 + s * 25, z = -95 + (y / 250) * 55; pile.bar([-28, y, z], [28, y, z], 2.4, STEEL, place, 2.4, 6); }
  pile.box([0, 180, -10], [56, 5, 72], BLUE, place);
  const from = [180, 25], to = [28, 255], l = Math.hypot(from[0] - to[0], to[1] - from[1]), a = Math.atan2(from[0] - to[0], to[1] - from[1]), y = (from[0] + to[0]) / 2, z = (from[1] + to[1]) / 2;
  pile.box([0, y, z], [48, 3, l], STEEL, new THREE.Matrix4().copy(place).multiply(tiltAbout(y, z, a)));
  for (const x of [-25, 25]) pile.box([x, y + 7, z], [4, 15, l], BLUE, new THREE.Matrix4().copy(place).multiply(tiltAbout(y, z, a)));
  pile.box([0, 28, 285], [48, 3, 62], STEEL, place); for (const x of [-20, 20]) pile.bar([x, -4, 300], [x, 27, 300], 2.5, YELLOW, place);
}
const tiltAbout = (y, z, a) => new THREE.Matrix4().makeTranslation(0, y, z).multiply(new THREE.Matrix4().makeRotationX(a)).multiply(new THREE.Matrix4().makeTranslation(0, -y, -z));

function bench(pile, place) {
  const WOOD = 0x8c6a46, IRON = 0x33383a;
  for (let i = 0; i < 4; i++) pile.box([0, 45, -18 + i * 12], [160, 4, 10], WOOD, place);
  for (let i = 0; i < 3; i++) pile.box([0, 60 + i * 13, -27 - i * 3], [160, 10, 3.5], WOOD, place, -0.2);
  for (const x of [-62, 62]) { pile.box([x, 21, -20], [6, 46, 6], IRON, place); pile.box([x, 21, 16], [6, 46, 6], IRON, place); pile.box([x, 70, -31], [6, 56, 5], IRON, place, -0.2); }
}

// The park, standing on height 0 and centred on the land, so that a map can turn it. All places are centimetres from the
// middle of the land, and -z is away from the bench the player looks from.
// Its `elsewhere` is the sandbox, seen from the other maps.
export function createPark() {
  const at = (x, z, turn = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x * CM, 0, z * CM), new THREE.Quaternion().setFromAxisAngle(Y, turn), new THREE.Vector3(CM, CM, CM));
  const solid = pile => { const m = new THREE.Mesh(mergeGeometries(pile.parts), new THREE.MeshLambertMaterial({ vertexColors: true })); m.renderOrder = 2; m.frustumCulled = false; return m; };
  const pile = new Pile(), group = new THREE.Group();
  swings(pile, at(-330, -480, 0.35)); slide(pile, at(330, -470, -0.5)); bench(pile, at(-40, -760, 0.1));
  const trees = [[-900, -900], [-420, -1250], [60, -1500], [560, -1180], [980, -760], [1350, -1350], [-1400, -1500], [-1250, -250], [1300, 60], [-950, 700], [1050, 900], [300, -2000], [-700, -2100], [1000, -2200]];
  trees.forEach(([x, z], i) => tree(pile, at(x, z, i), i * 17 + 3));
  const box = new Pile(), place = at(-640, -130, 0.4);
  box.box([0, 9, 0], [256, 2, 256], 0xd9c7a0, place); box.add(new THREE.ConeGeometry(38, 20, 20), 0xd9c7a0, at(-660, -140).multiply(new THREE.Matrix4().makeTranslation(0, 18, 0)));
  for (const s of [-1, 1]) { box.box([0, 9, s * 130], [272, 20, 6], 0x86684a, place); box.box([s * 130, 9, 0], [6, 20, 256], 0x86684a, place); }
  box.bar([60, 10, 40], [60, 30, 40], 8, 0xd8372a, place, 11, 16);
  group.add(solid(pile)); group.elsewhere = solid(box); group.add(group.elsewhere);
  group.position.set(MID, 0, MID);
  return group;
}

// Takes a picture of where the park's shadows fall on the lawn, for each map it is turned for. It is far too wide for the
// shadow map that the machines use. sun: toward it, one metre long.
export function createShade(renderer) {
  const target = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: false }), sunny = { value: null }, level = { value: 0 };
  const flat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, uniforms: { sun: sunny, level },
    vertexShader: `precision highp float; in vec3 position; uniform mat4 modelMatrix; uniform vec3 sun; uniform float level; void main(){ vec3 p=(modelMatrix*vec4(position,1)).xyz; vec2 g=p.xz-sun.xz/sun.y*(p.y-level); gl_Position=vec4((g-${MID.toFixed(3)})/${(SHADE / 2).toFixed(1)},0,1); }`,
    fragmentShader: 'precision highp float; out vec4 o; void main(){o=vec4(1);}' });
  return (park, lawn, sun) => {
    sunny.value = sun; level.value = lawn;
    const room = new THREE.Scene();
    for (const m of park.children) if (m.visible) { const copy = new THREE.Mesh(m.geometry, flat); copy.frustumCulled = false; copy.matrixAutoUpdate = false; copy.matrix.copy(m.matrixWorld); room.add(copy); }
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(room, new THREE.Camera()); renderer.setRenderTarget(was);
    return target.texture;
  };
}
