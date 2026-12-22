import { INNER_RADIUS, OUTER_RADIUS, YEAR_GAP, clamp, dayIndexOf, placeOf, shortestTurn, smoothstep } from "./almanac.js";

const DRIFT = 2.6; // m/s the wind carries you when you do nothing
const RUN = 17; // m/s while you hold
const TAP_MS = 260;
const TAP_PX = 8;
const REST_MS = 9000; // idle time before the wind takes the wheel
const OPEN_WATER = 150; // metres of empty sea past the last year

const KEYS = {
  ArrowUp: "go",
  KeyW: "go",
  ArrowDown: "back",
  KeyS: "back",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

// Where the visitor stands and looks. yaw is a compass bearing: 0 is north, a quarter turn is east.
export class Walker {
  constructor({ surface, onTap = () => {} }) {
    this.pose = { x: 0, z: 0, yaw: 0, pitch: 0.06 };
    this.speed = 0;
    this.turning = 0;
    this.keys = new Set();
    this.touch = null;
    this.lastInput = -Infinity;
    this.drifts = true;
    this.enabled = false;
    this.surface = surface;
    this.onTap = onTap;

    surface.addEventListener("pointerdown", (event) => this.press(event));
    surface.addEventListener("pointermove", (event) => this.drag(event));
    surface.addEventListener("pointerup", (event) => this.release(event));
    surface.addEventListener("pointercancel", () => (this.touch = null));
    surface.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("keydown", (event) => this.key(event, true));
    window.addEventListener("keyup", (event) => this.key(event, false));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.touch = null;
    });
  }

  // Stand a little before a day, facing the way the year runs.
  standBefore(day, back = 30) {
    const place = placeOf(day);
    const angle = place.angle - back / place.radius;
    const radius = place.radius - 9;
    this.pose.x = Math.cos(angle) * radius;
    this.pose.z = Math.sin(angle) * radius;
    this.pose.yaw = alongTheYear(angle);
    this.pose.pitch = 0.14;
    this.speed = 0;
  }

  // Stand on a day's own ground, on the side of the year before, and look up at its figure.
  standFacing(day, figure) {
    const place = placeOf(day);
    const radius = place.radius - YEAR_GAP * 0.48;
    this.pose.x = Math.cos(place.angle) * radius;
    this.pose.z = Math.sin(place.angle) * radius;
    const awayX = figure.x - this.pose.x;
    const awayZ = figure.z - this.pose.z;
    this.pose.yaw = Math.atan2(awayX, -awayZ);
    this.pose.pitch = clamp(Math.atan2(figure.height * 0.38, Math.hypot(awayX, awayZ)), 0, 0.55);
    this.speed = 0;
  }

  press(event) {
    if (!this.enabled || (event.pointerType === "mouse" && event.button !== 0) || this.touch) return;
    this.surface.setPointerCapture(event.pointerId);
    this.touch = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, at: performance.now(), moved: false, walks: null };
    this.stir();
  }

  drag(event) {
    const touch = this.touch;
    if (!touch || touch.id !== event.pointerId) return;
    const scale = event.pointerType === "touch" ? 0.0052 : 0.0034;
    this.pose.yaw += (event.clientX - touch.x) * -scale;
    this.pose.pitch = clamp(this.pose.pitch + (event.clientY - touch.y) * scale, -0.7, 1.25);
    touch.x = event.clientX;
    touch.y = event.clientY;
    touch.moved ||= Math.hypot(event.clientX - touch.startX, event.clientY - touch.startY) > TAP_PX;
    this.stir();
  }

  release(event) {
    const touch = this.touch;
    if (!touch || touch.id !== event.pointerId) return;
    this.touch = null;
    this.stir();
    if (!touch.moved && performance.now() - touch.at < TAP_MS) this.onTap(event);
  }

  key(event, down) {
    const action = KEYS[event.code];
    if (!action) return;
    // Always let go, or a key released under Ctrl or behind a dialog would walk for ever.
    if (!down) {
      this.keys.delete(action);
      return;
    }
    if (!this.enabled || event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    this.keys.add(action);
    this.stir();
  }

  stir() {
    this.lastInput = performance.now();
  }

  get steering() {
    return Boolean(this.touch?.moved) || this.keys.has("left") || this.keys.has("right");
  }

  get walking() {
    return Boolean(this.touch?.walks) || this.keys.has("go");
  }

  get resting() {
    return !this.touch && this.keys.size === 0 && performance.now() - this.lastInput > REST_MS;
  }

  step(delta, landmarks) {
    const { pose, keys, touch } = this;
    // Drag at once to look around. Hold still first and you walk, and then a drag steers.
    if (touch && touch.walks === null && performance.now() - touch.at > TAP_MS) touch.walks = !touch.moved;
    let wanted = this.drifts && this.enabled ? DRIFT : 0;
    if (this.walking) wanted = RUN;
    if (keys.has("back")) wanted = -RUN * 0.45;
    this.speed += (wanted - this.speed) * (1 - Math.exp(-delta * (Math.abs(wanted) > Math.abs(this.speed) ? 0.9 : 1.6)));

    const steer = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
    this.turning += (steer * 1.15 - this.turning) * (1 - Math.exp(-delta * 6));
    pose.yaw += this.turning * delta;
    if (this.enabled && this.drifts && this.resting) this.followWind(delta, landmarks);

    let dx = Math.sin(pose.yaw) * this.speed * delta;
    let dz = -Math.cos(pose.yaw) * this.speed * delta;
    // The sea has no wall. Past the last year each step simply takes you less far.
    const radius = Math.hypot(pose.x, pose.z);
    const beyond = Math.max(radius - OUTER_RADIUS, INNER_RADIUS - radius);
    const outX = pose.x / radius;
    const outZ = pose.z / radius;
    const outward = dx * outX + dz * outZ;
    if (beyond > 0 && outward > 0 === radius > OUTER_RADIUS) {
      const lost = outward * smoothstep(OPEN_WATER * 0.4, OPEN_WATER, beyond);
      dx -= outX * lost;
      dz -= outZ * lost;
    }
    pose.x += dx;
    pose.z += dz;
  }

  // Left alone, the visitor is carried through the year and leans towards the biggest days.
  followWind(delta, landmarks) {
    const { pose } = this;
    const radius = Math.hypot(pose.x, pose.z);
    const seconds = performance.now() / 1000;
    let bearing = alongTheYear(Math.atan2(pose.z, pose.x)) + Math.sin(seconds * 0.043) * 0.55;
    const middle = (INNER_RADIUS + OUTER_RADIUS) / 2;
    bearing += clamp((radius - middle) / (OUTER_RADIUS - INNER_RADIUS), -1, 1) * 0.7;

    let pull = 0;
    for (const { x, z, height } of landmarks) {
      const distance = Math.hypot(x - pose.x, z - pose.z);
      const towards = Math.atan2(x - pose.x, -(z - pose.z));
      const strength = (height / 60) * (1 - distance / 200);
      if (distance > 18 && distance < 200 && Math.abs(shortestTurn(pose.yaw, towards)) < 1.1 && strength > Math.abs(pull)) {
        pull = strength;
        bearing += shortestTurn(bearing, towards + 0.2) * clamp(strength * 1.6, 0, 0.8);
      }
    }
    const turn = clamp(shortestTurn(pose.yaw, bearing) * 0.25, -0.12, 0.12);
    this.turning += (turn - this.turning) * (1 - Math.exp(-delta * 0.7));
    pose.pitch += (0.13 + Math.sin(seconds * 0.071) * 0.07 - pose.pitch) * (1 - Math.exp(-delta * 0.25));
  }
}

// The bearing that moves through the seasons at this angle around the world.
function alongTheYear(angle) {
  return Math.atan2(-Math.sin(angle), -Math.cos(angle));
}

export function todayIn(year, now = new Date()) {
  return dayIndexOf(year, now.getMonth() + 1, now.getDate());
}
