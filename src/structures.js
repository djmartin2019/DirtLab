// Draws the sim's structures. Rebuilt only when the list changes, which is when the map does.
import * as THREE from 'three';
import { beltHeap, heapMaterial, siloHeap } from './heap.js';
import { HOSE, hosePath } from '../hose.js';
import { deckCorners, beltPoint, strips } from '../structures.js';

const STEEL = 0x8b9097, FRAME = 0xd2452d, POST = 0x5c6067, RUBBER = 0x24262a;
const BAR = 0.28; // spacing of the grating, metres

// light: from photo.js. Without it they are drawn see-through, for a piece that is about to be placed.
export function createStructures(scene, light = null) {
  const ghost = !light;
  const group = new THREE.Group(); scene.add(group);
  const paint = color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...(ghost && { transparent: true, opacity: 0.55, depthWrite: false }) });
  const mats = { steel: paint(STEEL), frame: paint(FRAME), post: paint(POST), rubber: paint(RUBBER), soil: ghost ? paint(0xb5713f) : heapMaterial(light, { UPRIGHT: 1 }) };
  const add = (parent, geometry, material) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = 2; m.castShadow = m.receiveShadow = !ghost; parent.add(m); return m; };

  function drawDeck(d) {
    // Local +x runs along the deck, +y is its upward normal, and the origin is at the start of its surface.
    const g = new THREE.Group(), l = Math.hypot(d.run, d.to[1] - d.from[1]), x = new THREE.Vector3(d.to[0] - d.from[0], d.to[1] - d.from[1], d.to[2] - d.from[2]).divideScalar(l);
    const y = new THREE.Vector3(d.normal.x, d.normal.y, d.normal.z), z = new THREE.Vector3().crossVectors(x, y);
    g.matrixAutoUpdate = false; g.matrix.makeBasis(x, y, z).setPosition(...d.from); group.add(g);
    const count = Math.floor(l / BAR), bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.06, d.width), mats.steel, count), at = new THREE.Matrix4();
    for (let i = 0; i < count; i++) bars.setMatrixAt(i, at.makeTranslation((i + 0.5) * l / count, -0.03, 0));
    bars.renderOrder = 2; bars.frustumCulled = false; bars.castShadow = bars.receiveShadow = !ghost; g.add(bars);
    for (const side of [-1, 1]) add(g, new THREE.BoxGeometry(l, 0.4, 0.16).translate(l / 2, -0.2, side * (d.width / 2 - 0.08)), mats.frame);
    for (const side of [-0.5, 0.5]) add(g, new THREE.BoxGeometry(l, 0.24, 0.12).translate(l / 2, -0.19, side * d.width / 2), mats.post);
    if (d.solid) { // steel sides down to the ground
      const c = deckCorners(d, 0.35), quad = i => new THREE.BufferGeometry().setFromPoints([0, 1, 5, 0, 5, 4].map(n => new THREE.Vector3(...c[n + i])));
      for (const i of [0, 2]) { const q = quad(i); q.computeVertexNormals(); add(group, q, mats.post); }
      const high = d.to[1] > d.from[1] ? 4 : 0, end = new THREE.BufferGeometry().setFromPoints([0, 1, 3, 0, 3, 2].map(n => new THREE.Vector3(...c[n + high])));
      end.computeVertexNormals(); add(group, end, mats.post);
    }
  }

  // ---------- conveyors: a fixed frame, with cleats and heaps of soil that move along it
  let running = [];
  function drawBelt(b, index) {
    b.spans.forEach((d, n) => {
      const l = b.lengths[n], pitch = Math.asin((d.to[1] - d.from[1]) / l), g = new THREE.Group();
      g.position.set(...d.from); g.rotation.set(0, -Math.atan2(d.sin, d.cos), pitch, 'YZX'); group.add(g);
      add(g, new THREE.BoxGeometry(l, 0.12, b.width - 0.2).translate(l / 2, -0.1, 0), mats.rubber);
      for (const side of [-0.5, 0.5]) add(g, new THREE.BoxGeometry(l, 0.36, 0.1).translate(l / 2, -0.08, side * b.width), mats.frame);
    });
    const { x, z, l, w } = b.grate, y = b.path[0][1] - 0.1;
    add(group, new THREE.BoxGeometry(l, 0.02, w).translate(x, y + 0.02, z), mats.rubber);
    const count = Math.round(l / BAR), bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.05, w), mats.steel, count), at = new THREE.Matrix4();
    for (let i = 0; i < count; i++) bars.setMatrixAt(i, at.makeTranslation(x - l / 2 + (i + 0.5) * l / count, y + 0.05, z));
    bars.renderOrder = 2; bars.frustumCulled = false; bars.castShadow = bars.receiveShadow = !ghost; group.add(bars);
    for (const s of [-1, 1]) add(group, new THREE.BoxGeometry(l + 0.2, 0.07, 0.12).translate(x, y + 0.05, z + s * w / 2), mats.frame);
    const moving = (geometry, material, n) => { const m = new THREE.InstancedMesh(geometry, material, n); m.renderOrder = 2; m.frustumCulled = false; m.castShadow = m.receiveShadow = !ghost; group.add(m); return m; };
    const passed = { value: 0 };
    running.push({ b, index, passed, phase: 0, turns: b.spans.map(d => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.atan2(d.sin, d.cos), Math.atan2(d.to[1] - d.from[1], d.run), 'YZX'))),
      cleats: moving(new THREE.BoxGeometry(0.06, 0.06, b.width - 0.2), mats.steel, Math.round(b.length / 0.5)),
      heaps: moving(beltHeap(), ghost ? mats.soil : heapMaterial(light, { BELT: 1 }, { passed }), Math.round(b.length / 0.5)) });
  }
  // A bin with an open top, a funnel under it, and a slot on each long side that shows how full it is.
  let bins = [];
  function drawSilo(s, index) {
    const at = (l, h, w, x, y, z, m) => add(group, new THREE.BoxGeometry(l, h, w).translate(s.x + x, y, s.z + z), m), high = s.top - s.floor, mid = (s.top + s.floor) / 2;
    for (const d of [-1, 1]) {
      at(0.1, high, s.w, d * s.l / 2, mid, 0, mats.steel); at(s.l, high, 0.1, 0, mid, d * s.w / 2, mats.steel);
      at(0.18, 0.18, s.w + 0.2, d * s.l / 2, s.top, 0, mats.frame); at(s.l + 0.2, 0.18, 0.18, 0, s.top, d * s.w / 2, mats.frame);
      at(0.04, high - 0.2, 0.7, d * (s.l / 2 + 0.05), mid, 0, mats.rubber);
    }
    const funnel = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 0.6, s.floor - s.bottom, 4, 1, true).rotateY(Math.PI / 4).scale(s.l, 1, s.w).translate(s.x, (s.floor + s.bottom) / 2, s.z);
    add(group, funnel, mats.post);
    bins.push({ s, index, level: add(group, siloHeap(s.l - 0.12, s.w - 0.12), mats.soil), gauge: add(group, new THREE.BoxGeometry(s.l + 0.18, 1, 0.5).translate(0, 0.5, 0), mats.soil) });
    const door = add(group, new THREE.BoxGeometry(s.l * 0.62, 0.08, s.w * 0.62).translate(0, 0, 0), mats.frame);
    bins[bins.length - 1].door = door;
  }
  // A round grating in a plastic rim, which sinks with the ground under it.
  let drains = [];
  function drawDrain(p) {
    const g = new THREE.Group(); group.add(g); drains.push({ p, g });
    add(g, new THREE.CylinderGeometry(p.r * 0.95, p.r * 0.95, 0.04, 32).translate(0, 0.03, 0), mats.rubber);
    add(g, new THREE.TorusGeometry(p.r, 0.13, 10, 40).rotateX(Math.PI / 2).translate(0, 0.08, 0), mats.frame);
    for (let x = -3; x <= 3; x++) { const at = x * p.r / 4; add(g, new THREE.BoxGeometry(0.11, 0.08, 2 * Math.sqrt(p.r * p.r - at * at)).translate(at, 0.1, 0), mats.steel); }
  }
  // Only for a preview. A real one is drawn by createHoses() in playthings.js.
  function drawHose(p, sim) {
    add(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hosePath(sim, sim.water.springs.find(s => p.group && s.group === p.group) ?? p).map(q => new THREE.Vector3(q.x, q.y, q.z))), 120, HOSE, 8), mats.frame);
    add(group, new THREE.TorusGeometry(p.r, 0.1, 8, 32).rotateX(Math.PI / 2).translate(p.x, sim.heightAt(p.x, p.z) + 0.15, p.z), mats.frame);
  }
  const spot = new THREE.Vector3(), size = new THREE.Vector3(), pose = new THREE.Matrix4();
  function run(sim) {
    for (const { p, g } of drains) g.position.set(p.x, sim.water?.drains.find(d => d.x === p.x && d.z === p.z)?.y ?? p.y, p.z);
    for (const { s, index, level, gauge, door } of bins) {
      const o = sim.silos[index], h = o.held / (s.l * s.w); // level sides: the height is the volume held
      level.visible = gauge.visible = h > 0.01;
      level.position.set(s.x, s.floor + 0.02 + h, s.z); level.scale.y = Math.min(1, h / 0.4) || 1; // flat when there is little of it
      gauge.position.set(s.x, s.floor + 0.02, s.z); gauge.scale.y = h || 1;
      door.position.set(s.x + (o.open ? s.l * 0.62 : 0), s.bottom, s.z); // slides aside
    }
    for (const r of running) {
      const { b, index, turns, cleats, heaps } = r, m = sim.machines[index], gap = b.length / m.slots.length;
      if (m.phase < r.phase) r.passed.value = (r.passed.value + 1) % 97; r.phase = m.phase;
      m.slots.forEach((v, i) => {
        const p = beltPoint(b, (i + m.phase) * gap), h = Math.sqrt(v / 0.1); // a full load is 0.1 m3
        spot.set(p.x, p.y, p.z);
        cleats.setMatrixAt(i, pose.compose(spot, turns[p.n], size.set(1, 1, 1)));
        heaps.setMatrixAt(i, pose.compose(spot, turns[p.n], size.set(h * 0.75, h * 0.6, h * 0.8)));
      });
      cleats.instanceMatrix.needsUpdate = heaps.instanceMatrix.needsUpdate = true;
    }
  }

  let shown = null;
  function place(sim) {
    if (shown !== sim.structures) rebuild(sim);
    run(sim);
  }
  function rebuild(sim) {
    shown = sim.structures; running = []; bins = []; drains = [];
    group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); group.clear();
    for (const s of shown) {
      if (s.kind === 'deck') drawDeck(s);
      else if (s.kind === 'belt') drawBelt(s, running.length);
      else if (s.kind === 'silo') drawSilo(s, bins.length);
      else if (s.kind === 'drain') drawDrain(s);
      else if (s.kind === 'hose') { if (ghost) drawHose(s, sim.land); }
      else add(group, new THREE.BoxGeometry(s.long, s.top - s.bottom, s.size).translate(s.x, (s.top + s.bottom) / 2, s.z), mats.post);
    }
  }
  // Show some pieces that are not in the sim, all in one colour. No pieces hides it.
  let preview = null;
  function show(pieces, color, land) { // land: the sim, for what lies on the ground
    group.visible = !!pieces;
    if (!pieces) return;
    for (const k in mats) mats[k].color.set(color);
    if (!preview || preview.structures !== pieces) preview = { structures: pieces, land,
      machines: pieces.filter(p => p.kind === 'belt').map(b => ({ slots: Array(Math.round(b.length / 0.5)).fill(0), phase: 0 })),
      silos: pieces.filter(p => p.kind === 'silo').map(() => ({ held: 0, open: false })) };
    place(preview);
  }
  return { place, show };
}

// Call mark(x, z) for points on the ground that lie in the shadow of a deck or belt. The sun matches the land's shader.
export function deckShadows(sim, mark) {
  for (const d of sim.structures.flatMap(strips)) {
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
