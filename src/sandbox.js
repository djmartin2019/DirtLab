// The park around the Sandbox map: a timber frame, the lawn it stands on, and a few things left lying about.
// Only scenery. Sizes are toy metres at 1:25, so a 20 cm bucket is 5 m tall. The map's `box` says how high things are.
import * as THREE from 'three';
import { N, C } from '../sim.js';
import { createPark, shadePark } from './park.js';
import { lawnVertex, lawnFragment } from './shaders.js';

const W = (N - 1) * C, THICK = 1.3, REACH = 1700; // REACH: how far out the lawn is drawn
const noise = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }; // the same garden every time

// Weathered boards, drawn once. Grain runs along u.
function timber() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#9a7f5e'; g.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 260; i++) {
    const y = noise(i) * 128, dark = noise(i + 500);
    g.strokeStyle = dark > 0.45 ? `rgba(66,48,32,${0.08 + dark * 0.2})` : `rgba(206,186,152,${0.1 + dark * 0.3})`; g.lineWidth = 0.6 + noise(i + 900) * 1.8;
    g.beginPath(); for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x * 0.006 + i) * 3); g.stroke();
  }
  for (let i = 0; i < 5; i++) { // knots
    const x = 90 + i * 200 + noise(i + 40) * 80, y = 24 + noise(i + 60) * 80;
    for (let r = 9; r > 0; r -= 2) { g.strokeStyle = `rgba(58,38,24,${0.55 - r * 0.04})`; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x, y, r * 1.8, r, 0, 0, 7); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

export function createSandbox(scene, light, renderer) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const mesh = (geometry, material, parent = group) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = 2; m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const lawnHeight = { value: 0 }, shade = { value: null };
  let built = null;

  function frame({ lawn, top }) {
    const map = timber(), tall = (top - lawn + 0.6) / 2;
    const plank = (length, x, y, z, turn, n) => {
      const g = new THREE.BoxGeometry(length, tall - 0.14, THICK), uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.2 + n * 0.37, uv.getY(i) * 0.9 + n * 0.23);
      const m = mesh(g, new THREE.MeshLambertMaterial({ map, color: new THREE.Color().setScalar(0.88 + noise(n) * 0.24) }));
      m.position.set(x, y, z); m.rotation.y = turn;
    };
    const half = THICK / 2, mid = W / 2;
    for (const row of [0, 1]) {
      const y = lawn - 0.6 + tall * (row + 0.5), long = W + THICK * 2;
      plank(long, mid, y, -half, 0, 1 + row); plank(long, mid, y, W + half, 0, 3 + row);
      plank(W, -half, y, mid, Math.PI / 2, 5 + row); plank(W, W + half, y, mid, Math.PI / 2, 7 + row);
    }
    const post = new THREE.MeshLambertMaterial({ map, color: 0xd8ccb8 }), bolt = new THREE.MeshLambertMaterial({ color: 0x6c6a66 });
    for (const x of [0, 1]) for (const z of [0, 1]) { // corner posts, outside the boards, with two bolts each
      const px = x ? W + THICK + 0.9 : -THICK - 0.9, pz = z ? W - 0.6 : 0.6;
      mesh(new THREE.BoxGeometry(1.8, top - lawn + 1.1, 1.8), post).position.set(px, (top + lawn) / 2 - 0.05, pz);
      for (const y of [0.3, 0.72]) mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12).rotateX(Math.PI / 2), bolt).position.set(px, lawn + (top - lawn) * y, pz + (z ? 1 : -1) * 0.95);
    }
  }

  function grass(lawn) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-REACH, 0, -REACH, -REACH, 0, REACH, REACH, 0, REACH, -REACH, 0, -REACH, REACH, 0, REACH, REACH, 0, -REACH].map((v, i) => i % 3 === 1 ? lawn : v + W / 2), 3));
    const m = mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: lawnVertex, fragmentShader: lawnFragment, uniforms: { ...light, lawn: lawnHeight, shade },
      transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    m.castShadow = false; m.frustumCulled = false; m.renderOrder = -1;
    // Tufts of five blades, thickest against the boards.
    const at = [], up = [];
    for (let b = 0; b < 5; b++) {
      const a = b * 2.4, lean = 0.25 + noise(b) * 0.45, x = Math.cos(a), z = Math.sin(a), h = 0.8 + noise(b + 9) * 0.6;
      at.push(x * 0.2 - z * 0.09, 0, z * 0.2 + x * 0.09, x * 0.2 + z * 0.09, 0, z * 0.2 - x * 0.09, x * (0.2 + lean), h, z * (0.2 + lean)); for (let n = 0; n < 6; n++) up.push(0, 1, 0);
      at.push(...at.slice(-6), ...at.slice(-9, -6)); // and its other side, lit the same
    }
    const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
    const COUNT = 15000, tufts = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial({ emissive: 0x10160a }), COUNT), pose = new THREE.Matrix4(), turn = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      const out = THICK + 0.2 + 26 * noise(i * 3 + 1) ** 2.2, edge = W + out * 2, d = noise(i * 3 + 2) * edge * 4, s = d % edge - out, side = Math.floor(d / edge);
      const [x, z] = [[s, -out], [W + out, s], [s, W + out], [-out, s]][side], size = (0.7 + noise(i * 3 + 3) * 0.7) * Math.min(1, 1.25 - out / 24);
      tufts.setMatrixAt(i, pose.compose(new THREE.Vector3(x, lawn - 0.05, z), turn.setFromAxisAngle(y, i), new THREE.Vector3(size, size, size)));
      tufts.setColorAt(i, color.setHSL(0.2 + noise(i + 7000) * 0.05, 0.38 + noise(i + 8000) * 0.14, 0.24 + noise(i + 9000) * 0.12));
    }
    tufts.receiveShadow = true; tufts.frustumCulled = false; tufts.renderOrder = 2; group.add(tufts);
  }

  // A bucket on its side and a spade, where somebody dropped them.
  function toys(lawn) {
    const red = new THREE.MeshPhongMaterial({ color: 0xd8372a, shininess: 50, specular: 0x554444, side: THREE.DoubleSide }), blue = new THREE.MeshPhongMaterial({ color: 0x2b74c9, shininess: 50, specular: 0x445566 }), white = new THREE.MeshPhongMaterial({ color: 0xf2eee2, shininess: 40 });
    const bucket = new THREE.Group(); group.add(bucket);
    mesh(new THREE.LatheGeometry([[0, 0], [1.75, 0], [1.85, 0.15], [2.5, 4.6], [2.8, 4.65], [2.8, 5], [2.45, 5], [1.65, 0.3], [0, 0.3]].map(p => new THREE.Vector2(...p)), 40), red, bucket);
    mesh(new THREE.TorusGeometry(2.7, 0.14, 8, 40, Math.PI).rotateX(-0.5).translate(0, 4.8, 0), white, bucket);
    bucket.position.set(17, lawn + 2.6, -9); bucket.rotation.set(0.35, 0.6, 1.45);
    const spade = new THREE.Group(), s = new THREE.Shape(); group.add(spade);
    s.moveTo(-1.3, 0); s.lineTo(1.3, 0); s.lineTo(1.25, -2.4); s.quadraticCurveTo(0, -4.4, -1.25, -2.4); s.closePath();
    mesh(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2 }), blue, spade);
    mesh(new THREE.CylinderGeometry(0.34, 0.34, 5, 14).translate(0, 2.3, 0.1), blue, spade);
    mesh(new THREE.TorusGeometry(0.85, 0.28, 10, 24).translate(0, 5.5, 0.1), blue, spade);
    spade.position.set(28, lawn + 0.9, -6.5); spade.rotation.set(-1.45, 0, 1.9);
  }

  // Show the park for a map with a box, or hide it. sun: toward it. Returns whether it is showing.
  function show(box, sun) {
    group.visible = !!box;
    if (box && !built) { built = box; lawnHeight.value = box.lawn; frame(box); grass(box.lawn); toys(box.lawn); const park = createPark(box.lawn); group.add(park); shade.value = shadePark(renderer, park, box.lawn, sun); }
    return !!box;
  }
  return { show };
}
