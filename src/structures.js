// Draws the sim's structures. Rebuilt only when the list changes, which is when the map does.
import * as THREE from 'three';
import { deckCorners } from '../structures.js';

const STEEL = 0x8b9097, FRAME = 0xd2452d, POST = 0x5c6067;
const BAR = 0.28; // spacing of the grating, metres

export function createStructures(scene) {
  const group = new THREE.Group(); scene.add(group);
  const paint = color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const mats = { steel: paint(STEEL), frame: paint(FRAME), post: paint(POST) };
  const add = (parent, geometry, material) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = 2; parent.add(m); return m; };

  function drawDeck(d) {
    // Local +x runs along the deck, +y is its upward normal, and the origin is at the start of its surface.
    const g = new THREE.Group(), l = Math.hypot(d.run, d.to[1] - d.from[1]), x = new THREE.Vector3(d.to[0] - d.from[0], d.to[1] - d.from[1], d.to[2] - d.from[2]).divideScalar(l);
    const y = new THREE.Vector3(d.normal.x, d.normal.y, d.normal.z), z = new THREE.Vector3().crossVectors(x, y);
    g.matrixAutoUpdate = false; g.matrix.makeBasis(x, y, z).setPosition(...d.from); group.add(g);
    const count = Math.floor(l / BAR), bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.06, d.width), mats.steel, count), at = new THREE.Matrix4();
    for (let i = 0; i < count; i++) bars.setMatrixAt(i, at.makeTranslation((i + 0.5) * l / count, -0.03, 0));
    bars.renderOrder = 2; bars.frustumCulled = false; g.add(bars);
    for (const side of [-1, 1]) add(g, new THREE.BoxGeometry(l, 0.4, 0.16).translate(l / 2, -0.2, side * (d.width / 2 - 0.08)), mats.frame);
    for (const side of [-0.5, 0.5]) add(g, new THREE.BoxGeometry(l, 0.24, 0.12).translate(l / 2, -0.19, side * d.width / 2), mats.post);
    if (d.solid) { // steel sides down to the ground
      const c = deckCorners(d, 0.35), quad = i => new THREE.BufferGeometry().setFromPoints([0, 1, 5, 0, 5, 4].map(n => new THREE.Vector3(...c[n + i])));
      for (const i of [0, 2]) { const q = quad(i); q.computeVertexNormals(); add(group, q, mats.post); }
      const high = d.to[1] > d.from[1] ? 4 : 0, end = new THREE.BufferGeometry().setFromPoints([0, 1, 3, 0, 3, 2].map(n => new THREE.Vector3(...c[n + high])));
      end.computeVertexNormals(); add(group, end, mats.post);
    }
  }

  let shown = null;
  function place(sim) {
    if (shown === sim.structures) return;
    shown = sim.structures;
    group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); group.clear();
    for (const s of shown) {
      if (s.kind === 'deck') drawDeck(s);
      else add(group, new THREE.BoxGeometry(s.size, s.top - s.bottom, s.size).translate(s.x, (s.top + s.bottom) / 2, s.z), mats.post);
    }
  }
  return { place };
}

// Call mark(x, z) for points on the ground that lie in the shadow of a deck. The sun matches the land's shader.
export function deckShadows(sim, mark) {
  for (const d of sim.structures) if (d.kind === 'deck') {
    const along = Math.ceil(d.run / 0.2), across = Math.ceil(d.width / 0.2);
    for (let i = 0; i <= along; i++) for (let j = 0; j <= across; j++) {
      const t = i / along, side = (j / across - 0.5) * d.width;
      const x = d.from[0] + d.cos * d.run * t - d.sin * side, z = d.from[2] + d.sin * d.run * t + d.cos * side, y = d.from[1] + (d.to[1] - d.from[1]) * t;
      let drop = Math.max(0, y - sim.surfaceAt(x, z)); // follow the ray down, correcting once for the ground where it lands
      drop = Math.max(0, y - sim.surfaceAt(x + 0.8 / 0.75 * drop, z + 0.4 / 0.75 * drop));
      if (drop > 0.1) mark(x + 0.8 / 0.75 * drop, z + 0.4 / 0.75 * drop);
    }
  }
}
