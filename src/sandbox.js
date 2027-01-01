// The timber frame around the Sandbox map. Only scenery. The map's `box` says how high things are.
import * as THREE from 'three';
import { N, C } from '../sim.js';

const W = (N - 1) * C, THICK = 1.3;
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

// box: { lawn, top }, the heights of the grass outside and of the boards.
export function createFrame({ lawn, top }) {
  const group = new THREE.Group();
  const mesh = (geometry, material) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = 2; m.castShadow = m.receiveShadow = true; group.add(m); return m; };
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
  return group;
}
