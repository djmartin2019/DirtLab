// Where the camera may look from. No DOM and no rendering, so it can be tested.
import { FEEL } from './feel.js';
import { N, C } from './sim.js';

// The pitch that sees the camera's target, { x, y, z }, over the ground between them: the asked pitch, or a
// steeper one if a pit wall or a hill is in the way.
export function clearPitch(sim, { x, y, z, yaw, pitch, dist }) {
  const { clearance, pitch: [, most] } = FEEL.camera, dx = Math.sin(yaw), dz = Math.cos(yaw), W = (N - 1) * C;
  let need = pitch;
  for (let d = 2 * C; d < Math.cos(need) * dist; d += C) { // a steeper view passes over less ground
    const px = x + dx * d, pz = z + dz * d;
    if (px < 0 || pz < 0 || px > W || pz > W) break;
    need = Math.max(need, Math.min(most, Math.atan2(sim.surfaceAt(px, pz) + clearance * Math.min(1, d / 4) - y, d)));
  }
  return need;
}

// The pitch that keeps the camera itself above ground, when it is turned and zoomed by hand.
export function abovePitch(sim, { x, y, z, yaw, pitch, dist }) {
  const { clearance, pitch: [, most] } = FEEL.camera, W = (N - 1) * C;
  for (let p = pitch; p < most; p += 0.02) {
    const out = Math.cos(p) * dist, px = x + Math.sin(yaw) * out, pz = z + Math.cos(yaw) * out;
    if (px < 0 || pz < 0 || px > W || pz > W || y + Math.sin(p) * dist > sim.surfaceAt(px, pz) + clearance) return p;
  }
  return most;
}
