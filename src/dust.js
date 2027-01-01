// What flies about: dust, exhaust and loose crumbs. Only drawn. None of it is soil, so none of it is in the sim or its books.
import * as THREE from 'three';
import { N, C } from '../sim.js';
import { FEEL } from '../feel.js';
import { puffVertex, puffFragment, crumbVertex, soilFragment } from './shaders.js';

const PUFFS = 700, CRUMBS = 500, DROPS = 700, DUST = 0, SMOKE = 1;
const any = (a, b) => a + Math.random() * (b - a);

// A fixed number of points, the oldest replaced first. look: size, strength and kind of each.
function cloud(scene, count, material, order) {
  const at = new THREE.BufferAttribute(new Float32Array(count * 3), 3), look = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const geometry = new THREE.BufferGeometry().setAttribute('position', at).setAttribute('look', look), points = new THREE.Points(geometry, material);
  points.frustumCulled = false; points.renderOrder = order; scene.add(points);
  const all = Array.from({ length: count }, () => ({ left: 0 })); let next = 0;
  return {
    add(p) { Object.assign(all[next], p, { left: p.life }); next = (next + 1) % count; },
    clear() { for (const p of all) p.left = 0; },
    // move(p) changes one and returns [size, strength].
    step(seconds, move) {
      let n = 0;
      for (const p of all) {
        if (p.left <= 0) continue;
        p.left -= seconds; if (p.left <= 0) continue;
        const [size, strength] = move(p); at.setXYZ(n, p.x, p.y, p.z); look.setXYZ(n, size, strength, p.kind ?? 0); n++;
      }
      geometry.setDrawRange(0, n); points.visible = n > 0; at.needsUpdate = look.needsUpdate = n > 0;
    },
  };
}

export function createDust(scene, sim, uniforms) {
  const make = (vertexShader, fragmentShader, more) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...more });
  const puffs = cloud(scene, PUFFS, make(puffVertex, puffFragment, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), 6);
  const crumbs = cloud(scene, CRUMBS, make(crumbVertex, soilFragment), 2);
  const drops = cloud(scene, DROPS, make(crumbVertex, soilFragment), 2);
  const settings = { ...FEEL.air }, { wind } = settings, owed = {}; let digging = 0;
  // How many to make this frame, for a number per second. Keeps the fractions, so that slow ones still come.
  const due = (name, perSecond, seconds) => { owed[name] = (owed[name] ?? 0) + perSecond * seconds; const n = Math.floor(owed[name]); owed[name] -= n; return Math.min(n, 12); };
  // 0 for grass, rock and anything wet, up to 1 for loose soil.
  function dry(x, z) {
    const k = Math.min(N - 1, Math.max(0, Math.round(z / C))) * N + Math.min(N - 1, Math.max(0, Math.round(x / C)));
    return sim.water.depth[k] > 0.005 || sim.packed[k] + sim.loose[k] < 0.01 ? 0 : sim.turf[k] ? 0.1 : 0.4 + 0.6 * Math.min(1, sim.loose[k] * 10);
  }
  const puff = (x, y, z, size, strength, life, rise, kind = DUST) => puffs.add({ x, y, z, size, strength, life, kind, vx: wind.x * any(0.5, 1.5), vy: rise, vz: wind.z * any(0.5, 1.5) });
  const crumb = (x, y, z, vx, vy, vz) => crumbs.add({ x, y, z, vx, vy, vz, size: any(0.05, 0.13), life: any(1, 1.8), rest: false });

  // heard: from Ears. stacks: where each machine's exhaust comes out. jets: where water does, see playthings.js.
  function step(seconds, heard, machines, stacks, jets) {
    const { excavator } = machines;
    const { dust, exhaust, crumbs: loose } = settings;
    for (const p of heard.landed) {
      const d = p.caught ? 0.5 : dry(p.x, p.z), n = due('land', p.vol * 16 * dust * d, 1);
      for (let i = 0; i < n; i++) puff(p.x + any(-0.5, 0.5), (p.caught ? p.y : sim.heightAt(p.x, p.z)) + 0.25, p.z + any(-0.5, 0.5), any(0.8, 1.5), 0.42, any(1, 2.2), any(0.2, 0.7));
    }
    for (const [id, m] of Object.entries(machines)) {
      const { effort, speed, roll } = heard[id], at = m.pose(), cos = Math.cos(at.heading), sin = Math.sin(at.heading), t = m.tune, back = -Math.sign(speed || 1) * t.length * 0.45;
      if (roll > 0.05 && !m.tipped() && !m.onDeck) for (const side of [-1, 1]) {
        const x = at.x + cos * back - sin * side * t.gauge / 2, z = at.z + sin * back + cos * side * t.gauge / 2, n = due(id + side, roll * 16 * dust * dry(x, z), seconds);
        for (let i = 0; i < n; i++) puff(x + any(-0.3, 0.3), at.y - t.ride + 0.2, z + any(-0.3, 0.3), any(0.6, 1.1), 0.42, any(1, 2.2), any(0.15, 0.5));
      }
      const s = stacks[id];
      for (let n = due(id + 'smoke', (5 + 20 * effort) * exhaust, seconds); n > 0; n--) puff(s.x, s.y, s.z, 0.2, 0.3 + 0.5 * effort, any(0.7, 1.5), any(0.9, 1.6), SMOKE);
    }
    // Crumbs tumble down the front of what the blade pushes.
    const b = sim.blade, full = b.load / b.capacity, ahead = heard.dozer.speed;
    if (b.load > 0.1 && ahead > 0.1) for (let n = due('blade', 55 * full * ahead * loose, seconds); n > 0; n--) {
      const far = Math.random() * 0.8, out = far * b.loadLength() + 0.1, side = any(-0.45, 0.45) * b.width, cos = Math.cos(b.heading), sin = Math.sin(b.heading), push = ahead + any(0.3, 1.1);
      crumb(b.x + cos * out - sin * side, b.edge + b.height * Math.sqrt(full) * (1 - far) + 0.12, b.z + sin * out + cos * side, cos * push, any(0, 0.7), sin * push);
    }
    // And off the bucket while it digs, and for a moment after it lifts.
    digging = excavator.job === 'dig' ? 1 : digging * Math.exp(-seconds / 0.7);
    if (sim.scoop.load > 0.2 && digging > 0.05) {
      const p = excavator.tip(), { length, width } = excavator.tune.bucket, a = excavator.heading + excavator.arm.swing, cos = Math.cos(a), sin = Math.sin(a);
      for (let n = due('bucket', 45 * digging * loose, seconds); n > 0; n--) {
        const l = Math.random() < 0.5, u = (l ? Math.sign(any(-1, 1)) : any(-1, 1)) * length * 0.55, v = (l ? any(-1, 1) : Math.sign(any(-1, 1))) * width * 0.55;
        crumb(p.x + cos * u - sin * v, p.y + any(0.5, 0.95), p.z + sin * u + cos * v, any(-0.3, 0.3), 0, any(-0.3, 0.3));
      }
    }
    for (const [i, j] of jets.entries()) for (let n = due('jet' + i, j.rate, seconds); n > 0; n--) {
      const a = any(0, 6.2832), r = Math.sqrt(Math.random()) * j.wide;
      drops.add({ x: j.x + Math.cos(a) * r * 0.4, y: j.y + any(-0.1, 0.1), z: j.z + Math.sin(a) * r * 0.4, vx: j.vx + Math.cos(a) * r * 0.7, vy: j.vy, vz: j.vz + Math.sin(a) * r * 0.7, size: any(0.07, 0.15), life: 3, kind: 1 });
    }
    drops.step(seconds, p => {
      p.vy -= 9.81 * seconds; p.x += p.vx * seconds; p.y += p.vy * seconds; p.z += p.vz * seconds;
      if (p.y < sim.heightAt(p.x, p.z)) p.left = 0;
      return [p.size, 1];
    });
    puffs.step(seconds, p => {
      const age = 1 - p.left / p.life; p.x += p.vx * seconds; p.y += p.vy * seconds; p.z += p.vz * seconds; p.vy *= Math.exp(-seconds * 0.9);
      return [p.size * (1 + age * (p.kind === SMOKE ? 4 : 1.8)), p.strength * Math.min(1, age * 8) * (1 - age) ** 1.3];
    });
    crumbs.step(seconds, p => {
      if (!p.rest) {
        p.vy -= 9.81 * seconds; p.x += p.vx * seconds; p.y += p.vy * seconds; p.z += p.vz * seconds;
        const floor = sim.heightAt(p.x, p.z) + p.size * 0.3;
        if (p.y < floor) { p.y = floor; p.rest = true; p.left = Math.min(p.left, 0.5); p.life = 0.5; }
      }
      return [p.size * (p.rest ? Math.min(1, p.left / 0.3) : 1), 1];
    });
  }
  return { step, settings, clear() { puffs.clear(); crumbs.clear(); drops.clear(); } };
}
