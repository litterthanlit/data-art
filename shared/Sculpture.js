import { Orbit } from "./Orbit.js";
import { Pace } from "./Pace.js";
import { listen } from "./listen.js";

// The most pixels drawn for each step of the page. On a sharp screen more would double the work and hardly show.
const FINEST = 1.5;
const REST = 6; // pixels a pointer may stray and still count as resting
const LOOK_AGAIN = 0.12; // seconds between looks under a pointer that rests while the sculpture turns
const FOCUS_EASE = 9;
const LIFT_EASE = 5;

// What every sculpture does on its page: drift through its states, turn and zoom, find the thing under the
// pointer, stay framed clear of the controls and hold a smooth frame rate. A piece extends this with its
// field. Each piece installs its own three, so it passes three's objects in and this file imports none.
//
// The piece supplies
//   states    { name: { label, ...targets } }, where each target is a number that eases toward it
//   easing    { target: { rate, calm } }, rate per second and the most it reaches with reduced motion
//   sequence  [[state, seconds], ...] for Auto, and `rest`, the state Auto keeps with reduced motion
//   field     { count, anchorOf(i, morph, out), setHover(i | null), uniforms }
// and may override update(delta), draw(), sized(ratio), lean, reachable() and visible(i).
export class Sculpture {
  constructor({ orbit, pickRadius = 18, sway = { rate: 0.1, amount: 0.05 }, ...parts }) {
    Object.assign(this, parts, { pickRadius, sway });
    this.orbit = new Orbit(orbit);
    this.canvas = this.renderer.domElement;
    this.ratio = Math.min(window.devicePixelRatio || 1, FINEST);
    this.pace = new Pace({ least: Math.min(1, Math.max(0.42, 0.8 / this.ratio)) });
    this.viewport = { width: 1, height: 1 };
    this.time = 0;
    this.paused = false;
    this.frozen = false; // paused before the state change finished
    this.calm = false; // reduced motion
    this.mode = "auto";
    this.step = 0;
    this.stepTime = 0;
    this.phase = null;
    this.hovered = null;
    this.selected = null;
    this.focus = 0;
    this.pointer = null;
    this.rested = { x: 0, y: 0 }; // where the pointer was when it found its item
    this.turning = 1; // 0 while an item is hovered or held, so it can be looked at
    this.hoverable = true;
    this.looked = Infinity;
    this.inset = 0;
    this.lift = 0;
    this.animationId = null;
    for (const key of Object.keys(this.easing)) this[key] = 0;

    this.canvas.setAttribute("aria-hidden", "true");
    Object.assign(this.canvas.style, {
      display: "block",
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      touchAction: "none",
    });
    this.stage.prepend(this.canvas);

    this.frame = this.frame.bind(this);
    this.resize = this.resize.bind(this);
    window.addEventListener("resize", this.resize);
    this.stopListening = listen(this.canvas, this.orbit, {
      onPoint: (point) => {
        this.pointer = point;
        this.looked = Infinity;
      },
      onTap: (point) => {
        this.pointer = point;
        if (this.hoverable) this.select(this.pick());
      },
    });
  }

  start() {
    if (this.animationId !== null) return;
    this.enterPhase();
    this.resize();
    this.last = performance.now();
    this.animationId = requestAnimationFrame(this.frame);
  }

  frame() {
    this.animationId = requestAnimationFrame(this.frame);
    const now = performance.now();
    const seconds = (now - this.last) / 1000;
    const delta = Math.min(seconds, 0.1);
    this.last = now;
    if (this.pace.sample(seconds)) this.setRatio(this.ratio * this.pace.scale);

    if (!this.paused) {
      this.time += delta * (this.calm ? 0.25 : 1);
      this.direct(delta);
    }
    if (!this.frozen) {
      const target = this.states[this.target];
      for (const [key, { rate, calm = 1 }] of Object.entries(this.easing)) {
        this[key] += (target[key] * (this.calm ? calm : 1) - this[key]) * (1 - Math.exp(-delta * rate));
      }
    }

    const looking = this.hovered !== null || this.selected !== null;
    this.turning += ((looking ? 0 : 1) - this.turning) * (1 - Math.exp(-delta * 4));
    this.orbit.advance(delta, this.paused || this.calm ? 0 : this.turning);
    this.pose();
    const lift = this.lift + (this.inset / 2 - this.lift) * (this.calm ? 1 : 1 - Math.exp(-delta * LIFT_EASE));
    if (Math.abs(lift - this.lift) > 0.01) this.setLift(lift);

    this.looked += delta;
    if (this.looked > LOOK_AGAIN) this.look();
    this.easeFocus(delta);
    this.update(delta);
    this.onFrame({ zoom: this.camera.position.z, cycle: this.cycle });
    this.draw();
  }

  update() {}

  draw() {
    this.renderer.render(this.scene, this.camera);
  }

  pose() {
    const { group, camera, orbit, sway } = this;
    group.rotation.x = orbit.x + this.lean + Math.sin(this.time * sway.rate) * sway.amount;
    group.rotation.y = orbit.y;
    group.updateMatrixWorld(true);
    camera.position.set(0, 0, orbit.distance);
    camera.updateMatrixWorld();
    this.clipMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
  }

  // Tilt added on top of the viewer's own, for a piece whose states want different angles.
  get lean() {
    return 0;
  }

  /* ----------------------------------------------------------- states */

  direct(delta) {
    if (this.mode !== "auto" || this.calm) return;
    this.stepTime += delta;
    if (this.stepTime < this.sequence[this.step][1]) return;
    this.stepTime = 0;
    this.step = (this.step + 1) % this.sequence.length;
    this.enterPhase();
  }

  // How far through the current hold Auto is, 0 to 1, or null when it is not running.
  get cycle() {
    if (this.mode !== "auto" || this.calm) return null;
    return Math.min(1, this.stepTime / this.sequence[this.step][1]);
  }

  // The state the sculpture is in or moving to.
  get target() {
    if (this.mode !== "auto") return this.mode;
    return this.calm ? this.rest : this.sequence[this.step][0];
  }

  enterPhase() {
    if (this.phase === this.target) return;
    this.phase = this.target;
    this.onPhase(this.phase, this.states[this.phase]);
  }

  setMode(mode) {
    this.mode = mode in this.states ? mode : "auto";
    this.step = 0;
    this.stepTime = 0;
    this.frozen = false;
    this.enterPhase();
  }

  setPaused(value) {
    this.paused = value;
    this.frozen = value;
  }

  setReducedMotion(value) {
    this.calm = value;
    this.orbit.instant = value;
    this.enterPhase();
  }

  /* ---------------------------------------------- hovering and holding */

  look() {
    this.looked = 0;
    const index = this.pointer && this.hoverable && !this.orbit.held ? (this.kept() ?? this.pick()) : null;
    if (index === this.hovered) return;
    this.hovered = index;
    this.canvas.style.cursor = index === null ? "" : "pointer";
    this.onHover(index);
  }

  // A resting pointer keeps its item though the sculpture moves under it. Otherwise the details change
  // before anyone can read them.
  kept() {
    const { hovered, pointer, rested } = this;
    const rests = Math.hypot(pointer.x - rested.x, pointer.y - rested.y) < REST;
    if (rests && hovered !== null && this.reachable() && this.visible(hovered)) return hovered;
    this.rested = { x: pointer.x, y: pointer.y };
    return null;
  }

  setHoverable(value) {
    this.hoverable = value;
    this.look();
    if (!value) this.select(null);
  }

  select(index) {
    this.selected = index;
    this.onSelect(index);
  }

  // Turns one item to face the viewer and holds it.
  show(index, morph = this.states[this.target].morph) {
    this.orbit.face(this.field.anchorOf(index, morph, this.scratch));
    this.select(index);
  }

  // Holds any one item that the filters leave visible, and moves in to meet it.
  recall() {
    const { count } = this.field;
    const from = Math.floor(Math.random() * count);
    for (let i = 0; i < count; i += 1) {
      const index = (from + i) % count;
      if (index === this.selected || !this.visible(index)) continue;
      this.show(index);
      this.orbit.zoomTo(Math.min(this.orbit.goal, this.orbit.home * 0.72));
      return;
    }
  }

  // The rest of the sculpture dims and returns over a few frames, so crossing it does not flicker.
  easeFocus(delta) {
    const index = this.selected ?? this.hovered;
    this.focus += ((index === null ? 0 : 1) - this.focus) * (1 - Math.exp(-delta * FOCUS_EASE));
    if (index !== null) this.field.setHover(index);
    else if (this.focus < 0.01) this.field.setHover(null);
    this.field.uniforms.uHasHover.value = this.focus;
  }

  // False while the items are too scattered for their anchors to mean anything.
  reachable() {
    return true;
  }

  visible() {
    return true;
  }

  // Lower wins. `near` is the squared distance to the pointer in pixels and `depth` the view depth.
  score(near, depth) {
    return near + depth * 0.025;
  }

  pick() {
    if (!this.reachable()) return null;
    const { x, y } = this.pointer;
    const { field, morph, scratch } = this;
    const screen = { x: 0, y: 0, w: 0 };
    let best = null;
    let bestScore = this.pickRadius ** 2;
    for (let i = 0; i < field.count; i += 1) {
      if (!this.visible(i)) continue;
      const p = field.anchorOf(i, morph, scratch);
      this.project(p.x, p.y, p.z, screen);
      if (screen.w <= 0.1) continue;
      const score = this.score((screen.x - x) ** 2 + (screen.y - y) ** 2, screen.w, i);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  // A point of the sculpture in canvas pixels. `w` is the clip depth, at most 0.1 behind the viewer.
  project(x, y, z, out) {
    const e = this.clipMatrix.elements;
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    out.w = w;
    out.x = (((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) * 0.5 + 0.5) * this.viewport.width;
    out.y = (0.5 - ((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * 0.5) * this.viewport.height;
    return out;
  }

  /* ---------------------------------------------------------- framing */

  // Pixels at the bottom that the controls cover. The sculpture centres itself in what is left.
  setInset(pixels) {
    if (pixels === this.inset) return;
    this.inset = pixels;
    this.resize();
  }

  resize() {
    const width = Math.max(1, this.stage.clientWidth || window.innerWidth);
    const height = Math.max(1, this.stage.clientHeight || window.innerHeight);
    const { camera, fit } = this;
    this.viewport = { width, height };
    camera.aspect = width / height;
    camera.fov = width < height ? fit.portraitFov : fit.fov;
    const span = Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect);
    const room = 1 + (width < height ? 0 : (this.inset / height) * 0.5);
    const home = Math.max(fit.home, fit.radius / span) * room;
    this.orbit.frame({ home, far: Math.max(fit.far, home * 1.4) });
    this.setLift(this.lift || this.inset / 2);
    this.setRatio(this.ratio * this.pace.scale);
    this.looked = Infinity;
  }

  setLift(pixels) {
    const { width, height } = this.viewport;
    this.lift = pixels;
    this.camera.setViewOffset(width, height, 0, pixels, width, height);
  }

  setRatio(ratio) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.viewport.width, this.viewport.height, false);
    this.sized(ratio);
  }

  sized() {}

  // The artwork alone as a PNG, `long` pixels on its longer side.
  still(long = 3840) {
    const { width, height } = this.viewport;
    const { lift } = this;
    this.setLift(0);
    this.setRatio(long / Math.max(width, height));
    this.draw();
    const blob = new Promise((done) => this.canvas.toBlob(done, "image/png"));
    this.setLift(lift);
    this.setRatio(this.ratio * this.pace.scale);
    this.draw();
    return blob;
  }

  dispose() {
    cancelAnimationFrame(this.animationId);
    this.animationId = null;
    window.removeEventListener("resize", this.resize);
    this.stopListening();
    this.field.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
