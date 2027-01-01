// The camera's lens, as arithmetic: where to stand for it, and how much of the view is out of focus.
// No DOM and no rendering, so it can be tested. The blur shader repeats blurAt(): change both together.
import { FEEL } from './feel.js';

const { photo, camera } = FEEL;

// How much farther back a lens this many degrees tall has to stand, to see things the size the usual one does.
export const standBack = degrees => Math.tan(camera.halfFov) / Math.tan(degrees * Math.PI / 360);

// How far the zoom has gone from the job (0) to the bench (1).
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const outward = dist => ease(Math.log(dist / camera.dist[1]) / Math.log(camera.bench.dist / camera.dist[1]));

// Where to stand, and with which lens, for a zoom: { lens, pitch, dist, out }. Past the usual range, on maps with a
// park, the lens widens and the camera comes down to the height of somebody's head, so the park comes into view.
export function stance(zoom, pitch, lens, park) {
  const out = park ? outward(zoom) : 0, { bench } = camera, wide = lens + (bench.lens - lens) * out;
  return { out, lens: wide, pitch: pitch + (bench.pitch + (pitch - camera.start.pitch) * 0.25 - pitch) * out, dist: zoom * standBack(wide) };
}

// Depth of a point along the view. ahead: the way the camera points, one metre long.
export const depthOf = (p, eye, ahead) => (p.x - eye.x) * ahead.x + (p.y - eye.y) * ahead.y + (p.z - eye.z) * ahead.z;

// The most blur anywhere in the picture, at a zoom. Lighter close in, where the player is working.
export function strength(dist, blur) {
  const near = camera.follow.dist, t = Math.min(1, Math.max(0, (dist - near) / (camera.start.dist - near)));
  return blur * photo.most * (photo.atWork + (1 - photo.atWork) * t);
}
// Metres in front of and behind the focus with no blur, at a zoom.
export const sharpAt = dist => photo.sharp * (1 + (camera.bench.sharp - 1) * outward(dist));
// How far a point spreads, as a share of the picture's height. dist: the zoom, before standBack().
export function blurAt(depth, focus, dist, blur) {
  const out = Math.max(0, Math.abs(depth - focus) - sharpAt(dist));
  return Math.min(photo.most, strength(dist, blur) * (1 - Math.exp(-out / dist * photo.falloff)));
}
