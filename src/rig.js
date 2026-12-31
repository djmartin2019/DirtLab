// The camera's behaviour: orbiting by hand, the overview, and following the machine being driven.
import { FEEL } from '../feel.js';

const feel = FEEL.camera;
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

export class CameraRig {
  constructor(view) {
    this.view = view; this.cam = view.cam;
    this.following = false;
    this.settling = false; // still easing in to the usual distance and tilt
  }
  overview(map) { this.following = false; Object.assign(this.cam, feel.start, map.view); } // some maps are higher up
  follow() { this.following = this.settling = true; }
  turn(dx, dy) {
    this.settling = false;
    this.cam.yaw -= dx * feel.yawPerPixel; this.cam.pitch = clamp(this.cam.pitch + dy * feel.pitchPerPixel, feel.pitch);
  }
  zoom(factor) { this.settling = false; this.cam.dist = clamp(this.cam.dist * factor, feel.dist); }
  // The camera follows while the machine moves. Turning or zooming by hand takes over that part: swing says whether it may turn.
  steer(machine, moving, swing, seconds) {
    const { cam, view } = this;
    if (this.following && (moving || this.settling)) view.follow(machine, seconds, this.settling, swing);
    if (this.settling && Math.abs(cam.dist - feel.follow.dist) < 0.5 && Math.abs(cam.pitch - feel.follow.pitch) < 0.02) this.settling = false;
  }
}
