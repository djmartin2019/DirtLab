// The camera's behaviour: orbiting by hand, gliding to the overview or the bench, and following the machine being driven.
import { FEEL } from '../feel.js';
import { between } from '../camera.js';

const feel = FEEL.camera;
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

export class CameraRig {
  constructor(view) {
    this.view = view; this.cam = view.cam;
    this.following = false;
    this.settling = false; // still easing in to the usual distance and tilt
    this.gliding = null;   // a move in progress: { from, to, seconds, at }
    this.map = null;
  }
  // The usual view of the map being played, and the one from the bench if it has a park.
  get home() { return { ...feel.start, ...this.map.view }; } // some maps are higher up
  get bench() { return { ...this.home, dist: feel.bench.dist }; }
  get farthest() { return this.map?.box ? feel.bench.dist : feel.dist[1]; }

  // A map has opened. opening: move in from the bench, if it has one.
  arrive(map, opening) {
    this.map = map; this.following = this.settling = false; this.gliding = null;
    Object.assign(this.cam, opening && map.box ? this.bench : this.home);
    if (opening && map.box) this.glide(this.home, feel.opening);
  }
  // Back to the overview, or from there out to the bench.
  overview() {
    const { home } = this, there = !this.following && Math.abs(Math.log(this.cam.dist / home.dist)) < 0.05;
    this.following = this.settling = false;
    this.glide(there && this.map.box ? this.bench : home, feel.glide);
  }
  glide(to, seconds) { this.gliding = { from: { ...this.cam }, to, seconds, at: 0 }; }
  follow() { this.gliding = null; this.following = this.settling = true; }
  turn(dx, dy) {
    this.settling = false; this.gliding = null;
    this.cam.yaw -= dx * feel.yawPerPixel; this.cam.pitch = clamp(this.cam.pitch + dy * feel.pitchPerPixel, feel.pitch);
  }
  zoom(factor) { this.settling = false; this.gliding = null; this.cam.dist = clamp(this.cam.dist * factor, [feel.dist[0], this.farthest]); }
  // The camera follows while the machine moves. Turning or zooming by hand takes over that part: swing says whether it may turn.
  steer(machine, moving, swing, seconds) {
    const { cam, view, gliding: g } = this;
    if (g) {
      g.at = Math.min(1, g.at + seconds / g.seconds);
      Object.assign(cam, between(g.from, g.to, g.at * g.at * (3 - 2 * g.at)));
      if (g.at === 1) this.gliding = null;
    }
    if (this.following && (moving || this.settling)) view.follow(machine, seconds, this.settling, swing);
    if (this.settling && Math.abs(cam.dist - feel.follow.dist) < 0.5 && Math.abs(cam.pitch - feel.follow.pitch) < 0.02) this.settling = false;
  }
}
