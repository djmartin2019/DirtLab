// The photograph: a low sun with real shadows, blur by depth, and the colour of a print. V switches it off,
// which leaves the plain look. The arithmetic is in lens.js.
import * as THREE from 'three';
import { FEEL } from '../feel.js';
import { N, C } from '../sim.js';
import { strength, sharpAt } from '../lens.js';
import { screenVertex, softenFragment, gatherFragment, printFragment } from './shaders.js';

const feel = FEEL.photo, MIDDLE = (N - 1) * C / 2, FAR = 120; // how far off the sun's shadow camera stands
const PLAIN = { sun: new THREE.Vector3(-0.8, 0.75, -0.4), color: 0xfff2dc, power: 2.6, sky: 0xcfe6ff, ground: 0x8a7a60, fill: 1.6 };
const WARM = { sun: new THREE.Vector3(feel.sun.x, feel.sun.y, feel.sun.z), color: 0xffe2b8, power: 3.5, sky: 0xc4d6ee, ground: 0x8a7550, fill: 1.3 };

export function createPhoto(renderer, scene, camera) {
  const settings = { on: true, lens: feel.lens, blur: feel.blur };

  // ---------- light
  const sun = new THREE.DirectionalLight(), sky = new THREE.HemisphereLight();
  sun.target.position.set(MIDDLE, 8, MIDDLE);
  sun.shadow.mapSize.setScalar(Math.min(feel.shadowMap, renderer.capabilities.maxTextureSize));
  sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, bottom: -40, top: 40, near: 1, far: FAR * 2 });
  scene.add(sun, sun.target, sky);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  // For the land's shaders, which light themselves.
  const light = { photo: { value: 1 }, sand: { value: 0 }, sun: { value: new THREE.Vector3() }, shadowMap: { value: null }, shadowMatrix: { value: sun.shadow.matrix } };
  function dress() {
    const l = settings.on ? WARM : PLAIN;
    light.photo.value = settings.on ? 1 : 0; light.sun.value.copy(l.sun).normalize();
    sun.position.copy(light.sun.value).multiplyScalar(FAR).add(sun.target.position);
    sun.color.set(l.color); sun.intensity = l.power; sun.castShadow = settings.on;
    sky.color.set(l.sky); sky.groundColor.set(l.ground); sky.intensity = l.fill;
    light.shadowMap.value = sun.shadow.map?.depthTexture ?? null;
  }

  // ---------- the darkroom: the scene, then a small copy that knows its own blur, then that copy blurred
  const target = options => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, ...options });
  const full = target({ samples: (devicePixelRatio || 1) < 2 ? 4 : 0, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const small = target({ depthBuffer: false }), soft = target({ depthBuffer: false });
  const shared = { scene: { value: full.texture }, depth: { value: full.depthTexture }, planes: { value: new THREE.Vector2() }, unproject: { value: new THREE.Matrix4() },
    eye: { value: camera.position }, focus: { value: 1 }, dist: { value: 1 }, most: { value: 0 }, sharp: { value: feel.sharp }, falloff: { value: feel.falloff }, floorY: { value: -1.2 }, size: { value: new THREE.Vector2() } };
  const pass = (fragmentShader, uniforms = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: screenVertex, fragmentShader, uniforms: { ...shared, ...uniforms }, depthTest: false, depthWrite: false });
  const soften = pass(softenFragment), gather = pass(gatherFragment, { small: { value: small.texture } }), print = pass(printFragment, { soft: { value: soft.texture } });
  const sheet = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
  sheet.frustumCulled = false;
  const room = new THREE.Scene().add(sheet), still = new THREE.Camera();
  const run = (material, to) => { sheet.material = material; renderer.setRenderTarget(to); renderer.render(room, still); };

  const size = new THREE.Vector2();
  // focus: depth of what is sharp. dist: the zoom.
  function render(focus, dist) {
    dress();
    if (!settings.on) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    renderer.getDrawingBufferSize(size);
    if (size.x !== full.width || size.y !== full.height) {
      full.setSize(size.x, size.y);
      for (const t of [small, soft]) t.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    }
    shared.size.value.copy(size); shared.planes.value.set(camera.near, camera.far);
    shared.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    shared.focus.value = focus; shared.dist.value = dist; shared.sharp.value = sharpAt(dist); shared.most.value = Math.min(feel.most, strength(dist, settings.blur));
    renderer.setRenderTarget(full); renderer.render(scene, camera);
    if (shared.most.value > 0) { run(soften, small); run(gather, soft); }
    run(print, null);
  }
  // For a map in a box (see scenarios.js) the sun's shadows also cover the boards and the grass beside them.
  function setting(box) {
    const reach = box ? 60 : 48; light.sand.value = box ? 1 : 0; shared.floorY.value = box ? box.lawn : -1.2;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, bottom: 8 - reach, top: reach - 8 }); sun.shadow.camera.updateProjectionMatrix();
  }
  return { settings, light, render, setting, warmSun: WARM.sun.clone().normalize() };
}
