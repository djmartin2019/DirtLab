// Draws the simulation with Three.js. Reads the sim's arrays and never writes to them.
import * as THREE from 'three';
import { N, C } from '../sim.js';
import { FEEL } from '../feel.js';
import { stance, depthOf } from '../lens.js';
import { createDozer } from './dozer.js';
import { createExcavator } from './excavator.js';
import { createTruck } from './truck.js';
import { createGems } from './gems.js';
import { createGrounds } from './grounds.js';
import { soilColor, surroundings } from './parts.js';
import { createHand, createHoses } from './playthings.js';
import { createDust } from './dust.js';
import { createPhoto } from './photo.js';
import { siloOnRay } from '../structures.js';
import { clearPitch, abovePitch } from '../camera.js';
import { createStructures, deckShadows } from './structures.js';
import { landVertex, landFragment, landShadowVertex, landShadowFragment, soilVertex, soilFragment, HANDFUL } from './shaders.js';

const W = (N - 1) * C;
const MODELS = { dozer: createDozer, excavator: createExcavator, truck: createTruck };

function surfaceGeometry() {
  const idx = new Uint32Array((N - 1) * (N - 1) * 6);
  let n = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const k = j * N + i;
    idx.set([k, k + N, k + 1, k + 1, k + N, k + N + 1], n); n += 6;
  }
  return new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(idx, 1));
}
// The four cut sides: a ribbon around the edge, two vertices (top, bottom) per edge column.
function wallGeometry() {
  const idx = [];
  for (let e = 0; e < 4 * (N - 1); e++) { const v = e * 2; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  return new THREE.BufferGeometry().setIndex(idx);
}

export function createView(canvas, sim, machines) {
  // Ask for the fast GPU: laptops with two otherwise draw this on the slow one. Antialiasing is
  // costly at Retina resolution, where the pixels are already small, so it is only used below that.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: (devicePixelRatio || 1) < 2, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0); // the sky is the CSS gradient behind the canvas
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(FEEL.camera.halfFov * 2), 1, 1, 400);
  const cam = { ...FEEL.camera.start };
  const photo = createPhoto(renderer, scene, camera), { light } = photo;

  // ---------- land and water
  const heights = new Float32Array(N * N * 4), weights = new Uint8Array(N * N * 4), shadow = new Float32Array(N * N);
  const H = new THREE.DataTexture(heights, N, N, THREE.RGBAFormat, THREE.FloatType);
  const M = new THREE.DataTexture(weights, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  const seams = new Float32Array(N * N), S = new THREE.DataTexture(seams, N, N, THREE.RedFormat, THREE.FloatType), bands = { value: 0 }; // top of the clay, on maps that have it
  const cur = { value: new THREE.Vector3() }; // brush ring: x, z, radius (0 hides it)
  const surface = surfaceGeometry(), wall = wallGeometry();
  const add = (object, order) => { object.frustumCulled = false; object.renderOrder = order; scene.add(object); return object; };
  const land = { H: { value: H }, M: { value: M }, S: { value: S }, bands, cur, ...light };
  const layer = (water, isWall, order) => add(new THREE.Mesh(isWall ? wall : surface, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: landVertex, fragmentShader: landFragment,
    uniforms: { ...land, wall: { value: isWall }, water: { value: water } },
    side: THREE.DoubleSide, forceSinglePass: true,
    ...(water && { // colours leave the shader already multiplied by alpha
      transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  })), order);
  const top = layer(0, 0, 0); layer(0, 1, 1);
  top.castShadow = true;
  top.customDepthMaterial = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: landShadowVertex, fragmentShader: landShadowFragment, uniforms: land, side: THREE.DoubleSide });
  layer(1, 0, 3); layer(1, 1, 4);

  // ---------- falling soil
  const px = { value: 1 };
  const soil = add(new THREE.Points(new THREE.InstancedBufferGeometry(), new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: soilVertex, fragmentShader: soilFragment, uniforms: { px, ...light },
  })), 2);
  let room = 0;
  function placeSoil() {
    const n = sim.parcels.length;
    soil.visible = n > 0;
    if (!n) return;
    if (n > room) {
      room = Math.max(1024, n * 2);
      soil.geometry.dispose();
      const slot = width => new THREE.InstancedBufferAttribute(new Float32Array(room * width), width).setUsage(THREE.DynamicDrawUsage);
      soil.geometry = new THREE.InstancedBufferGeometry().setAttribute('position', slot(3)).setAttribute('vol', slot(1));
      soil.geometry.setDrawRange(0, HANDFUL);
    }
    const at = soil.geometry.getAttribute('position'), vol = soil.geometry.getAttribute('vol');
    for (let i = 0; i < n; i++) { const p = sim.parcels[i]; at.setXYZ(i, p.x, p.y, p.z); vol.setX(i, p.vol); }
    for (const a of [at, vol]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    soil.geometry.instanceCount = n;
  }

  surroundings(renderer);
  const gems = createGems(scene);
  const models = Object.fromEntries(Object.entries(machines).map(([id, m]) => [id, MODELS[id](scene, sim, m, light)])), dust = createDust(scene, sim, { px, ...light }), structures = createStructures(scene, light), grounds = createGrounds(scene, light, renderer), ghost = createStructures(scene);

  const hand = createHand(scene), hoses = createHoses(scene, sim, grounds.height);
  // What is around the land.
  function dress(map) { dust.clear(); photo.setting(!!map.box, (map.box ?? map.lot).lawn); soilColor(!!map.box); grounds.show(map, photo.warmSun); hoses.forget(); }

  let seam; // the one in the texture
  function upload() {
    if (seam !== sim.seam) { seam = sim.seam; bands.value = seam ? 1 : 0; if (seam) { seams.set(seam); S.needsUpdate = true; } }
    const { ground: g, water: { depth: w }, rock, packed, loose, turf, tread, clay } = sim, drop = C * 0.75 / 0.8; // how far the sun's ray falls per cell
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, q = k * 4;
      // sweep from the sun's side: each cell inherits the shadow of the cell before it
      const from = i && j ? (shadow[k - 1] + shadow[k - N - 1]) * 0.5 - drop : -9;
      shadow[k] = Math.max(g[k], from);
      heights[q] = g[k]; heights[q + 1] = w[k]; heights[q + 2] = rock[k]; heights[q + 3] = shadow[k];
      const l = Math.min(1, loose[k] * 12) * (1 - tread[k] / 255 * 0.7), t = turf[k] && l < 0.5 ? 1 : 0, r = !t && packed[k] < 0.01, c = !t && !r && packed[k] - clay[k] < 0.01;
      weights[q] = t * 255; weights[q + 1] = t || r || c ? 0 : (1 - l) * 255; weights[q + 2] = l * 255; weights[q + 3] = c ? (1 - l) * 255 : 0; // whatever is left is rock
    }
    if (!photo.settings.on) deckShadows(sim, (x, z) => {
      const i = Math.round(x / C), j = Math.round(z / C), k = j * N + i;
      if (i >= 0 && j >= 0 && i < N && j < N) heights[k * 4 + 3] = Math.max(heights[k * 4 + 3], g[k] + 0.2); // light still comes through the grating
    });
    H.needsUpdate = true; M.needsUpdate = true;
  }

  // Ease the camera to a place behind a machine. `settle` also eases zoom and tilt, for when following starts.
  function follow(machine, seconds, settle, swing) {
    const f = FEEL.camera.follow, p = machine.pose(), near = 1 - Math.exp(-f.move * seconds), round = 1 - Math.exp(-f.turn * seconds);
    cam.x += (p.x - cam.x) * near; cam.y += (p.y + f.height - cam.y) * near; cam.z += (p.z - cam.z) * near;
    if (settle) { cam.dist += (f.dist - cam.dist) * round; cam.pitch += (f.pitch - cam.pitch) * round; }
    if (swing) { const d = Math.atan2(-Math.cos(p.heading), -Math.sin(p.heading)) + (machine.tune.viewFrom ?? 0) - cam.yaw; cam.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * round; }
  }

  const size = new THREE.Vector2(), sharp = { x: cam.x, y: cam.y, z: cam.z }; // sharp: what the lens is focused on
  let closer = 1; // how much more the lens magnifies than the old one
  let raised = 0; // extra pitch, to see the machine over a pit wall
  function look(seconds, overWalls, subject) { // subject: { x, z } of the ground to focus on
    const { on, lens } = photo.settings, w = canvas.clientWidth, h = canvas.clientHeight;
    const s = stance(cam.dist, cam.pitch, on ? lens : THREE.MathUtils.radToDeg(FEEL.camera.halfFov * 2)), dist = s.dist * Math.max(1, 1.15 / (w / h)), degrees = s.lens;
    closer = s.dist / cam.dist;
    const x = cam.x + (W / 2 - cam.x) * s.out, y = cam.y + FEEL.camera.bench.lift * s.out, z = cam.z + (W / 2 - cam.z) * s.out; // from the bench, the whole lot is the middle of the view
    raised += ((overWalls ? clearPitch : abovePitch)(sim, { x, y, z, yaw: cam.yaw, pitch: s.pitch, dist }) - s.pitch - raised) * (1 - Math.exp(-FEEL.camera.follow.move * seconds));
    const ratio = Math.min(devicePixelRatio || 1, on ? FEEL.photo.pixels : 2);
    renderer.getSize(size);
    if (size.x !== w || size.y !== h || renderer.getPixelRatio() !== ratio) {
      renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    }
    camera.fov = degrees; camera.aspect = w / h; camera.near = Math.max(1, dist * 0.05); camera.far = dist + 1900; camera.updateProjectionMatrix();
    const pitch = s.pitch + raised, c = Math.cos(pitch);
    camera.position.set(x + Math.sin(cam.yaw) * c * dist, y + Math.sin(pitch) * dist, z + Math.cos(cam.yaw) * c * dist);
    camera.lookAt(x, y, z);
    camera.updateMatrixWorld();
    const to = { x: subject.x, y: sim.heightAt(subject.x, subject.z), z: subject.z }, near = 1 - Math.exp(-FEEL.photo.refocus * seconds);
    for (const k of ['x', 'y', 'z']) sharp[k] += (to[k] - sharp[k]) * near;
  }

  const ray = new THREE.Vector3();
  function aim(clientX, clientY) { // point the ray from the camera through a place on the page
    const b = canvas.getBoundingClientRect();
    ray.set((clientX - b.left) / b.width * 2 - 1, 1 - (clientY - b.top) / b.height * 2, 0.5).unproject(camera).sub(camera.position).normalize();
  }
  function ground(most) { // walk along the ray until it goes under the ground, or has gone far enough
    const eye = camera.position; let from = 1;
    for (const [e, d, top] of [[eye.x, ray.x, W], [eye.z, ray.z, W]]) { // only the part over the land. From the bench that is a long way off
      if (d === 0) continue;
      const a = -e / d, b = (top - e) / d; from = Math.max(from, Math.min(a, b)); most = Math.min(most, Math.max(a, b) + 0.12);
    }
    for (let t = from; t < most; t += 0.12) {
      const x = eye.x + ray.x * t, y = eye.y + ray.y * t, z = eye.z + ray.z * t;
      if (x >= 0 && z >= 0 && x <= W && z <= W && y <= sim.heightAt(x, z)) return { x, z };
    }
    return null;
  }
  // bed: the truck's bed counts too, as { x, z, bed: true } for the place in it where soil would go.
  function pick(clientX, clientY, bed = false) {
    aim(clientX, clientY); const hit = bed && sim.bed.hit(camera.position, ray), land = ground(hit ? hit.t : camera.far);
    return hit && !land ? { ...(sim.bed.mouth(hit.x, hit.z) ?? { x: sim.bed.at.x, z: sim.bed.at.z }), bed: true } : land;
  }
  // The name of the machine at a place on the page, or null. Hills hide them.
  function machineAt(clientX, clientY) {
    aim(clientX, clientY); let best = null, near = Infinity;
    for (const id in machines) { const t = machines[id].hit(camera.position, ray); if (t !== null && t < near) { near = t; best = id; } }
    return best && !ground(near) ? best : null;
  }
  const grabbing = cursor => { if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor; };
  // The silo piece at a place on the page, or null. Hills hide them.
  function siloAt(clientX, clientY) {
    if (!sim.silos.length) return null;
    aim(clientX, clientY);
    const hit = siloOnRay(sim.silos.map(o => o.silo), camera.position, ray);
    return hit && !ground(hit.t) ? hit.silo : null;
  }
  const mark = new THREE.Vector3();
  const hoseEnd = spring => hoses.end(spring) ?? { x: spring.x, y: sim.heightAt(spring.x, spring.z), z: spring.z };
  // The spring whose hose ends at a place on the page, or null. Hills hide them.
  function hoseAt(clientX, clientY) {
    const b = canvas.getBoundingClientRect(), eye = camera.position; let best = null, near = Infinity;
    for (const spring of sim.water.springs) {
      const e = hoseEnd(spring), p = toScreen(e.x, e.y, e.z), q = toScreen(e.x, e.y + 1, e.z), off = Math.hypot(p.x - clientX + b.left, p.y - clientY + b.top);
      if (off < near && off < Math.max(20, 1.6 * Math.abs(p.y - q.y))) { near = off; best = { spring, e }; }
    }
    if (!best) return null;
    ray.set(best.e.x, best.e.y + 0.5, best.e.z).sub(eye); const far = ray.length(); ray.normalize();
    return ground(far - 1) ? null : best.spring;
  }
  function toScreen(x, y, z) { mark.set(x, y, z).project(camera); return { x: (mark.x + 1) / 2 * canvas.clientWidth, y: (1 - mark.y) / 2 * canvas.clientHeight }; }

  // Raise dust, smoke and crumbs for what has just happened. heard: from Ears in mix.js.
  function stir(seconds, heard) { dust.step(seconds, heard, machines, Object.fromEntries(Object.entries(models).map(([id, m]) => [id, m.stack()])), [hand.jet(), ...hoses.jets()].filter(Boolean)); }
  // Show a tool in the player's hand, or none: see Tool.hand in tools.js.
  function hold(seconds, held) { hand.place(seconds, held, held && (held.bed ? sim.bed.world(0, sim.bed.level, 0).y : sim.heightAt(held.x, held.z)), cam.yaw); grounds.taken(held?.prop); }
  // How far across the picture something is: -1 left, 1 right.
  function across({ x, y, z }) { mark.set(x, y, z).project(camera); return Math.max(-1, Math.min(1, mark.x)); }

  function draw(cursor, radius, planned) { // planned: { pieces, ok } to preview, or null
    models.truck.light(!!cursor?.bed); // lights up instead of a ring on the ground
    if (cursor && !cursor.bed) cur.value.set(cursor.x, cursor.z, radius); else cur.value.set(0, 0, 0);
    px.value = canvas.height * 0.34 * closer;
    upload(); placeSoil(); for (const m of Object.values(models)) m.place(); structures.place(sim); gems.place(sim); hoses.place();
    ghost.show(planned?.pieces, planned?.ok ? 0x5dff8a : 0xff4a3a, sim);
    photo.render(depthOf(sharp, camera.position, camera.getWorldDirection(ray)), cam.dist);
  }

  return { cam, photo: photo.settings, air: dust.settings, stir, hold, across, renderer, dress, look, pick, machineAt, grabbing, siloAt, hoseAt, hoseEnd, toScreen, draw, follow };
}
