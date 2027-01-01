// Soil a machine is carrying: lumpy heaps, lit and grained like the ground. Each is shaped once and then scaled to the load.
import * as THREE from 'three';
import { carriedVertex, carriedFragment } from './shaders.js';

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const soft = t => t * t * (3 - 2 * t);
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = soft(x - i), v = soft(y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
const lumps = (x, y) => noise(x * 2.3, y * 2.3) * 0.6 + noise(x * 5.7 + 9, y * 5.7) * 0.4 - 0.5; // x and y in metres

// A sheet of points, at(u, v) => [x, y, z] with u and v from 0 to 1, with clods lying on it.
function sheet(nu, nv, at, clods, squash = 1) {
  const points = [], index = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) points.push(...at(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; index.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); }
  const ball = new THREE.IcosahedronGeometry(1, 1).getAttribute('position');
  for (let n = 0; n < clods; n++) {
    const [x, y, z] = at(0.08 + 0.84 * hash(n, 1), 0.05 + 0.9 * hash(n, 2)), r = 0.025 + 0.055 * hash(n, 3) ** 2, from = points.length / 3;
    for (let i = 0; i < ball.count; i++) {
      const bx = ball.getX(i), by = ball.getY(i), bz = ball.getZ(i), rough = r * (0.8 + 0.4 * hash(Math.round(bx * 9) + n, Math.round(by * 9) + Math.round(bz * 9) * 7));
      points.push(x + bx * rough, y + (by - 0.35) * rough * squash, z + bz * rough); index.push(from + i);
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).setIndex(index);
  g.computeVertexNormals();
  return g;
}

// light: from photo.js. defines: BELT for instanced heaps, which need the uniform `passed`, and UPRIGHT if its sides show.
export const heapMaterial = (light, defines = {}, uniforms = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: carriedVertex, fragmentShader: carriedFragment, uniforms: { ...light, ...uniforms }, defines, side: THREE.DoubleSide });
export function createHeap(parent, geometry, light) {
  const m = new THREE.Mesh(geometry, heapMaterial(light));
  m.renderOrder = 2; m.castShadow = true; parent.add(m); return m;
}

// In front of a blade, 1 m high at the blade: scale x and y by the height of the load. It holds fill x width m3,
// like the wedge the sim counts. The ends slump round, and the foot is uneven.
export function bladeHeap(width, fill) {
  const shape = tall => (u, v) => {
    const side = Math.abs(v * 2 - 1), z = (v - 0.5) * width, end = 1 - 0.5 * side ** 5, foot = 2 * fill * end * (1 + 0.16 * lumps(z, 3));
    const x = u * foot, slope = (1 - u) * (1 + 0.3 * u);
    return [x, tall * end * slope + 0.22 * lumps(x + 5, z) * Math.min(1, 5 * (1 - u)) * (0.35 + 0.65 * u), z];
  };
  let volume = 0; const first = shape(1), n = 40;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = (j + 0.5) / n, [x1] = first((i + 1) / n, v), [x0] = first(i / n, v); volume += Math.max(0, first((i + 0.5) / n, v)[1]) * (x1 - x0) * width / n; }
  return sheet(26, 48, shape(fill * width / volume), 34);
}

// The top of the soil in a bucket: 1 m high in the middle and 0 at the sides, so scale y by how far it is heaped up.
export function bucketHeap(length, width) {
  return sheet(22, 26, (u, v) => {
    const x = (u - 0.5) * length, z = (v - 0.5) * width, rim = (1 - (2 * u - 1) ** 4) * (1 - (2 * v - 1) ** 4);
    return [x, rim * (0.55 + 0.45 * Math.cos((u - 0.5) * 2.6) * Math.cos((v - 0.5) * 2.6)) + 0.5 * lumps(x + 3, z + 7) * rim, z];
  }, 16, 2.5);
}

// A heap on a conveyor, half a metre across and high. It sinks into the belt at the edges.
export function beltHeap() {
  return sheet(12, 12, (u, v) => { const x = u - 0.5, z = v - 0.5; return [x, Math.max(-0.2, 0.5 - 2.4 * (x * x + z * z)) + 0.16 * lumps(x * 2 + 2, z * 2 + 8), z]; }, 5);
}
// The top of the soil in a silo: a low mound where it is poured in. Height 0 is its average, so the level is still right.
export function siloHeap(length, width) {
  const at = (u, v) => 0.34 * Math.cos((u - 0.5) * Math.PI) * Math.cos((v - 0.5) * Math.PI) - 0.34 * 4 / Math.PI ** 2;
  return sheet(24, 24, (u, v) => { const x = (u - 0.5) * length, z = (v - 0.5) * width; return [x, at(u, v) + 0.16 * lumps(x + 4, z + 1), z]; }, 26);
}
// The soil in the truck's bed, 1 m high in the middle and 0 at the sides. The truck's model scales it to the room there is.
export function bedHeap(length, width) {
  return sheet(30, 24, (u, v) => {
    const x = (u - 0.5) * length, z = (v - 0.5) * width, rim = (1 - (2 * u - 1) ** 6) * (1 - (2 * v - 1) ** 6);
    return [x, rim * (0.35 + 0.65 * Math.cos((u - 0.5) * 2.7) * Math.cos((v - 0.5) * 2.7)) + 0.3 * lumps(x + 6, z + 3) * rim, z];
  }, 40, 1.8);
}
