// Everything around the land that is being played on: the lawn, the rest of the park, and what has been left in the grass.
// Only scenery, and never in the sim or in saves. Sizes are toy metres at 1:25. lot.js says how the lawn lies.
import * as THREE from 'three';
import { N, C } from '../sim.js';
import { layLawn, levelLawn } from '../lot.js';
import { SHADE, createPark, createShade } from './park.js';
import { createFrame } from './sandbox.js';
import { handTools, leftBehind } from './playthings.js';
import { lawnVertex, lawnFragment, PLAIN_GRASS } from './shaders.js';

const W = (N - 1) * C, SIDE = N - 1, THICK = 1.3, TUFTS = 15000;
const RINGS = [0, 0.3, 0.7, 1.2, 2, 3, 4.2, 5.6, 7.2, 9, 11, 13.5, 16, 19, 22, 26, 30, 35, 50, 90, 180, 400, 900, 1700]; // metres out from the edge
const noise = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }; // the same garden every time

// The lawn as rings round the map, each with the same number of points. A cut bank hangs from the innermost one.
function lawnGeometry({ height, worn }) {
  const spokes = []; // where each starts on the edge, and the way out
  const sides = [[0, 0, 1, 0, 0, -1], [W, 0, 0, 1, 1, 0], [W, W, -1, 0, 0, 1], [0, W, 0, -1, -1, 0]];
  sides.forEach(([x, z, dx, dz, ox, oz], s) => {
    for (let i = 0; i <= SIDE; i++) spokes.push([x + dx * i * C, z + dz * i * C, ox, oz]);
    const next = sides[(s + 1) % 4], ex = x + dx * W, ez = z + dz * W;
    for (let i = 1; i < 8; i++) { const a = i / 8 * Math.PI / 2; spokes.push([ex, ez, ox * Math.cos(a) + next[4] * Math.sin(a), oz * Math.cos(a) + next[5] * Math.sin(a)]); }
  });
  const n = spokes.length, at = [], normal = [], kind = [], index = [];
  const point = (x, y, z, up, k, w) => { at.push(x, y, z); normal.push(...up); kind.push(k, w); };
  for (const d of RINGS) for (const [x, z, ox, oz] of spokes) {
    const px = x + ox * d, pz = z + oz * d, e = 0.25, h = height(px, pz);
    const out = (height(px + ox * e, pz + oz * e) - h) / e, along = (height(px - oz * e, pz + ox * e) - height(px + oz * e, pz - ox * e)) / (2 * e), l = Math.hypot(out, 1, along);
    point(px, h, pz, [-(out * ox - along * oz) / l, 1 / l, -(out * oz + along * ox) / l], 0, worn(px, pz));
  }
  for (const low of [0, 1]) for (const [x, z, ox, oz] of spokes) point(x + ox * 0.04, low ? -1.2 : height(x, z), z + oz * 0.04, [-ox, 0, -oz], 1, 0);
  const strip = (a, b) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; index.push(a + i, b + i, a + j, a + j, b + i, b + j); } };
  for (let r = 0; r < RINGS.length - 1; r++) strip(r * n, (r + 1) * n);
  strip(RINGS.length * n, (RINGS.length + 1) * n);
  const f = (list, size) => new THREE.Float32BufferAttribute(list, size);
  return new THREE.BufferGeometry().setAttribute('position', f(at, 3)).setAttribute('normal', f(normal, 3)).setAttribute('kind', f(kind, 2)).setIndex(index);
}

// A tuft of five blades. The lawn has thousands, thickest near the edge of the map.
function tuft() {
  const at = [], up = [];
  for (let b = 0; b < 5; b++) {
    const a = b * 2.4, lean = 0.25 + noise(b) * 0.45, x = Math.cos(a), z = Math.sin(a), h = 0.8 + noise(b + 9) * 0.6;
    at.push(x * 0.2 - z * 0.09, 0, z * 0.2 + x * 0.09, x * 0.2 + z * 0.09, 0, z * 0.2 - x * 0.09, x * (0.2 + lean), h, z * (0.2 + lean)); for (let n = 0; n < 6; n++) up.push(0, 1, 0);
    at.push(...at.slice(-6), ...at.slice(-9, -6)); // and its other side, lit the same
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
}

export function createGrounds(scene, light, renderer) {
  const uniforms = { ...light, level: { value: 0 }, shade: { value: null }, turned: { value: new THREE.Vector2(1, 0) } };
  const lawn = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: lawnVertex, fragmentShader: lawnFragment, uniforms, side: THREE.DoubleSide,
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  lawn.frustumCulled = false; lawn.renderOrder = -1;
  const blades = new THREE.MeshLambertMaterial({ emissive: 0x10160a });
  blades.onBeforeCompile = s => { // trees shade the tufts as they do the lawn
    Object.assign(s.uniforms, { shade: uniforms.shade, sand: uniforms.sand, photo: uniforms.photo });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D shade; uniform int sand; varying float vDark;').replace('#include <begin_vertex>', `#include <begin_vertex>
vec2 g=instanceMatrix[3].xz, off=max(-g,g-${W}); vDark=texture2D(shade,(g-${W / 2})/${SHADE.toFixed(1)}+.5).r*(sand==1?1.:smoothstep(1.,24.,length(max(off,0.))));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDark; uniform int photo;').replace('#include <opaque_fragment>', `outgoingLight*=1.-.62*vDark; if(photo==0) outgoingLight*=pow(${PLAIN_GRASS},vec3(2.2))*1.9;
#include <opaque_fragment>`);
  };
  const tufts = new THREE.InstancedMesh(tuft(), blades, TUFTS);
  tufts.receiveShadow = true; tufts.frustumCulled = false; tufts.renderOrder = 2;
  const park = createPark(), shade = createShade(renderer), lying = handTools(), boxed = new THREE.Group();
  scene.add(lawn, tufts, park, boxed, ...Object.values(lying));
  const laid = {}; let now = levelLawn(0);

  function grow({ height, worn }, box) {
    const pose = new THREE.Matrix4(), turn = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3(), color = new THREE.Color();
    for (let i = 0; i < TUFTS; i++) {
      const out = box ? THICK + 0.2 + 26 * noise(i * 3 + 1) ** 2.2 : 0.5 + 44 * noise(i * 3 + 1), edge = W + out * 2, d = noise(i * 3 + 2) * edge * 4, s = d % edge - out, side = Math.floor(d / edge);
      const [x, z] = [[s, -out], [W + out, s], [s, W + out], [-out, s]][side];
      const big = (0.7 + noise(i * 3 + 3) * 0.7) * (box ? Math.min(1, 1.25 - out / 24) : Math.min(0.9, out / 20, (46 - out) / 12)) * (worn(x, z) > noise(i + 4000) * 0.6 ? 0 : 1); // thinner toward a dig, and none on bare earth
      tufts.setMatrixAt(i, pose.compose(at.set(x, height(x, z) - 0.05, z), turn.setFromAxisAngle(y, i), size.setScalar(Math.max(0, big))));
      tufts.setColorAt(i, color.setHSL(0.2 + noise(i + 7000) * 0.05, 0.38 + noise(i + 8000) * 0.14, 0.24 + noise(i + 9000) * 0.12));
    }
    tufts.instanceMatrix.needsUpdate = tufts.instanceColor.needsUpdate = true;
  }

  // Set the land of a map in the park. sun: toward it.
  function show(map, sun) {
    const { box, lot } = map, turn = lot?.turn ?? 0;
    if (!laid[map.id]) { const lie = box ? levelLawn(box.lawn) : layLawn(map.build(), lot.lawn); laid[map.id] = { lie, geometry: lawnGeometry(lie) }; }
    now = laid[map.id].lie; lawn.geometry = laid[map.id].geometry;
    uniforms.level.value = now.level; uniforms.turned.value.set(Math.cos(turn), Math.sin(turn));
    park.position.y = now.level; park.rotation.y = turn; park.elsewhere.visible = !box; park.updateMatrixWorld();
    uniforms.shade.value = shade(park, now.level, sun);
    grow(now, box);
    if (box && !boxed.children.length) { boxed.add(createFrame(box)); leftBehind(boxed, box, W); }
    boxed.visible = !!box;
    for (const t of Object.values(lying)) { const z = box ? t.spot.z : W + 7 - t.spot.z; t.position.set(t.spot.x, now.height(t.spot.x, z) + t.spot.y, z); } // on a lot, on the near side, which is the level one
  }
  // The tool in use is not in the grass. prop: 'spade', 'bucket', 'can' or nothing.
  function taken(prop) { for (const id in lying) lying[id].visible = id !== prop; }
  return { show, taken, height: (x, z) => now.height(x, z) };
}
