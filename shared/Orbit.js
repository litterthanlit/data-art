// Turns and zooms a sculpture. Drags follow the hand, a flick keeps turning for a moment, and zooming
// and turning to a place glide there. Angles are radians. This half knows nothing about the page.
const TURN_PER_PX = 0.006;
const TILT_PER_PX = 0.005;
const FRICTION = 3.2;
const FASTEST = 2.6;
const TURN_EASE = 4.2;
const ZOOM_EASE = 11;

export class Orbit {
  constructor({ tilt = 0.15, tiltLimit = 1.2, spin = 0.035, near = 18, far = 160, home = 94 } = {}) {
    Object.assign(this, { homeTilt: tilt, tiltLimit, spin, near, far, home });
    this.x = tilt;
    this.y = 0;
    this.distance = home;
    this.goal = home;
    this.velocity = { x: 0, y: 0 };
    this.target = null; // { x, y } while gliding to a chosen angle
    this.held = false;
    this.instant = false; // reduced motion: no glide, no flick
  }

  // The distance that frames the whole sculpture. A viewer who has not zoomed stays framed.
  frame({ home, far }) {
    const atHome = Math.abs(this.goal - this.home) < 0.01;
    this.home = home;
    this.far = far;
    if (atHome) {
      this.goal = home;
      this.distance = home;
    }
  }

  hold() {
    this.held = true;
    this.target = null;
    this.velocity.x = 0;
    this.velocity.y = 0;
  }

  drag(dx, dy, seconds) {
    this.y += dx * TURN_PER_PX;
    this.x = this.clampTilt(this.x + dy * TILT_PER_PX);
    if (!(seconds > 0)) return;
    const blend = 1 - Math.exp(-seconds * 30);
    this.velocity.y += (clamp((dx * TURN_PER_PX) / seconds, FASTEST) - this.velocity.y) * blend;
    this.velocity.x += (clamp((dy * TILT_PER_PX) / seconds, FASTEST) - this.velocity.x) * blend;
  }

  // `rested` is how long the hand kept still before letting go.
  release(rested = 0) {
    this.held = false;
    if (rested > 0.08 || this.instant) {
      this.velocity.x = 0;
      this.velocity.y = 0;
    }
  }

  // Glides to an angle by the short way round.
  turnTo(x, y) {
    const away = y - this.y;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.target = { x: this.clampTilt(x), y: this.y + Math.atan2(Math.sin(away), Math.cos(away)) };
  }

  // Brings a point of the sculpture round to the viewer.
  face({ x, y, z }, tiltLimit = 0.95) {
    this.turnTo(clamp(Math.atan2(y, Math.hypot(x, z)), tiltLimit), Math.atan2(-x, z));
  }

  nudge(dx, dy) {
    const from = this.target ?? this;
    this.target = { x: this.clampTilt(from.x + dx), y: from.y + dy };
  }

  zoomTo(distance) {
    this.goal = Math.min(this.far, Math.max(this.near, distance));
  }

  zoomBy(factor) {
    this.zoomTo(this.goal * factor);
  }

  // Whether the viewer has zoomed or tilted far enough to want the way back.
  get away() {
    const { x } = this.target ?? this;
    return Math.abs(this.goal / this.home - 1) > 0.12 || Math.abs(x - this.homeTilt) > 0.35;
  }

  reset() {
    this.turnTo(this.homeTilt, 0);
    this.goal = this.home;
  }

  // One frame. `spinning` lets the sculpture turn by itself.
  advance(seconds, spinning) {
    if (this.target) {
      const ease = this.instant ? 1 : 1 - Math.exp(-seconds * TURN_EASE);
      this.x += (this.target.x - this.x) * ease;
      this.y += (this.target.y - this.y) * ease;
      if (Math.hypot(this.target.x - this.x, this.target.y - this.y) < 0.002) this.target = null;
    } else if (!this.held) {
      const slow = Math.exp(-seconds * FRICTION);
      this.x = this.clampTilt(this.x + this.velocity.x * seconds);
      this.y += this.velocity.y * seconds + (spinning ? this.spin * seconds : 0);
      this.velocity.x *= slow;
      this.velocity.y *= slow;
    }
    this.distance += (this.goal - this.distance) * (this.instant ? 1 : 1 - Math.exp(-seconds * ZOOM_EASE));
  }

  clampTilt(x) {
    return clamp(x, this.tiltLimit);
  }
}

function clamp(value, limit) {
  return Math.min(limit, Math.max(-limit, value));
}
