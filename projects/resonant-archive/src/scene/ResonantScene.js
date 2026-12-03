import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ResonantField } from "../field/ResonantField.js";

export const STATES = {
  canon: { morph: 0, overtone: 0, label: "Canon — nine centuries sorted by time and complexity" },
  harmonic: { morph: 1, overtone: 0, label: "Harmonic — works gathered by musical likeness" },
  overtone: { morph: 1, overtone: 1, label: "Overtone — filaments vibrating as standing waves" },
};

// Installation loop: seconds held in each memory before drifting onward.
const AUTO_SEQUENCE = [
  ["canon", 18],
  ["harmonic", 20],
  ["overtone", 16],
  ["harmonic", 12],
];

const PICK_RADIUS_PX = 20;
const HOME_Z = 106;
const FIT_RADIUS = 38;

export class ResonantScene {
  constructor({ stage, onHover = () => {}, onSelect = () => {}, onPhase = () => {}, onFrame = () => {} }) {
    if (!stage) throw new Error("Scene stage is missing");

    this.stage = stage;
    this.onHover = onHover;
    this.onSelect = onSelect;
    this.onPhase = onPhase;
    this.onFrame = onFrame;
    this.clipMatrix = new THREE.Matrix4();
    this.viewport = { width: 1, height: 1 };
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 1000);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.clock = new THREE.Clock();
    this.animationId = null;
    this.time = 0;
    this.paused = false;
    this.reducedMotion = false;
    this.mode = "auto";
    this.autoIndex = 0;
    this.autoElapsed = 0;
    this.phase = null;
    this.morph = 0;
    this.overtone = 0;
    this.archive = null;
    this.era = null;
    this.hovered = null;
    this.selected = null;
    this.pointerClient = null;
    this.pointerDirty = false;
    this.activePointers = new Map();
    this.dragStart = null;
    this.pinchStart = null;
    this.baseRotation = { x: 0.16, y: 0 };
    this.autoRotationY = 0;
    this.zoomLimits = { min: 16, max: 165 };
    this.homeZ = HOME_Z;
    this.scratch = new THREE.Vector3();

    this.organism = new THREE.Group();
    this.field = new ResonantField();
    this.organism.add(this.field.object);
    this.scene.add(this.organism);

    // Scene background converts cleanly to the working linear colour space on every render.
    this.scene.background = new THREE.Color(0x030307);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2.5);
    this.renderer.setPixelRatio(this.pixelRatio);

    Object.assign(this.renderer.domElement.style, {
      display: "block",
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      touchAction: "none",
    });
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.stage.prepend(this.renderer.domElement);

    // 4x MSAA HalfFloat target preserves true hardware antialiasing through post-processing,
    // keeping thin silk filaments razor-sharp on Retina and 4K displays.
    const samples = this.renderer.capabilities.isWebGL2
      ? Math.min(4, this.renderer.capabilities.maxSamples || 4)
      : 0;
    this.renderTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples,
    });
    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.26, 0.34, 0.78);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.animate = this.animate.bind(this);
    this.handleResize = this.handleResize.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
    this.handlePointerLeave = this.handlePointerLeave.bind(this);
    this.handleWheel = this.handleWheel.bind(this);

    const canvas = this.renderer.domElement;
    window.addEventListener("resize", this.handleResize);
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerup", this.handlePointerUp);
    canvas.addEventListener("pointercancel", this.handlePointerUp);
    canvas.addEventListener("pointerleave", this.handlePointerLeave);
    canvas.addEventListener("wheel", this.handleWheel, { passive: false });

    this.resetView();
    this.handleResize();
  }

  load(archive) {
    this.archive = archive;
    this.field.load(archive);
    this.enterPhase(this.targetState());
    this.render();
  }

  start() {
    if (this.animationId !== null) return;
    this.clock.start();
    this.animate();
  }

  animate() {
    this.animationId = window.requestAnimationFrame(this.animate);
    const delta = Math.min(this.clock.getDelta(), 0.1);
    const speed = this.reducedMotion ? 0.25 : 1;

    if (!this.paused) {
      this.time += delta * speed;
      if (!this.reducedMotion) this.autoRotationY += delta * 0.032;
      this.advanceDirector(delta);
    }

    const target = STATES[this.targetState()];
    const overtoneCap = this.reducedMotion ? 0.35 : 1;
    const ease = 1 - Math.exp(-delta * (this.paused ? 0 : 0.68));
    this.morph += (target.morph - this.morph) * ease;
    this.overtone += (target.overtone * overtoneCap - this.overtone) * ease * 1.35;

    this.applyRotation();
    const u = this.field.uniforms;
    u.uTime.value = this.time;
    u.uMorph.value = this.morph;
    u.uOvertone.value = this.overtone;
    u.uCameraZ.value = this.camera.position.z;

    this.updateClipMatrix();
    if (this.pointerDirty) {
      this.pointerDirty = false;
      this.updateHover();
    }
    this.onFrame({
      morph: this.morph,
      overtone: this.overtone,
      zoom: this.camera.position.z,
      cycle: this.cycleProgress(),
    });
    this.render();
  }

  cycleProgress() {
    if (this.mode !== "auto" || this.reducedMotion) return null;
    return Math.min(1, this.autoElapsed / AUTO_SEQUENCE[this.autoIndex][1]);
  }

  updateClipMatrix() {
    this.camera.updateMatrixWorld();
    this.clipMatrix
      .multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
      .multiply(this.organism.matrixWorld);
  }

  project(x, y, z, out) {
    const e = this.clipMatrix.elements;
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    out.w = w;
    out.x = (((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) * 0.5 + 0.5) * this.viewport.width;
    out.y = (1 - (((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * 0.5 + 0.5)) * this.viewport.height;
    return out;
  }

  advanceDirector(delta) {
    if (this.mode !== "auto" || this.reducedMotion) return;
    this.autoElapsed += delta;
    const [, hold] = AUTO_SEQUENCE[this.autoIndex];
    if (this.autoElapsed >= hold) {
      this.autoElapsed = 0;
      this.autoIndex = (this.autoIndex + 1) % AUTO_SEQUENCE.length;
      this.enterPhase(this.targetState());
    }
  }

  targetState() {
    if (this.mode !== "auto") return this.mode;
    return this.reducedMotion ? "harmonic" : AUTO_SEQUENCE[this.autoIndex][0];
  }

  enterPhase(name) {
    if (this.phase === name) return;
    this.phase = name;
    this.onPhase(name, STATES[name]);
  }

  setMode(mode) {
    this.mode = mode in STATES ? mode : "auto";
    if (this.mode === "auto") {
      this.autoIndex = 0;
      this.autoElapsed = 0;
    }
    this.enterPhase(this.targetState());
  }

  setPaused(value) {
    this.paused = Boolean(value);
  }

  setReducedMotion(value) {
    this.reducedMotion = Boolean(value);
    this.enterPhase(this.targetState());
  }

  setEra(window) {
    this.era = window;
    this.field.setEra(window);
    this.pointerDirty = true;
  }

  setPlayhead(value) {
    this.field.setPlayhead(value);
  }

  select(index) {
    this.selected = index;
    this.field.setHover(index ?? this.hovered);
    this.onSelect(index);
  }

  resetView() {
    this.baseRotation.x = 0.16;
    this.baseRotation.y = 0;
    this.autoRotationY = 0;
    this.camera.position.set(0, 0, this.homeZ);
    this.camera.lookAt(0, 0, 0);
    this.applyRotation();
  }

  applyRotation() {
    const sway = Math.sin(this.time * 0.1) * 0.05;
    this.organism.rotation.x = this.baseRotation.x + sway;
    this.organism.rotation.y = this.baseRotation.y + this.autoRotationY;
    this.organism.updateMatrixWorld(true);
  }

  /* ------------------------------------------------------------ picking */

  updateHover() {
    const index = this.pick();
    if (index === this.hovered) return;
    this.hovered = index;
    if (this.selected === null) this.field.setHover(index);
    this.renderer.domElement.style.cursor = index === null ? "" : "pointer";
    this.onHover(index);
  }

  pick() {
    if (!this.archive || !this.pointerClient || this.activePointers.size > 0) return null;
    if (this.overtone > 0.45) return null;

    const { x, y } = this.pointerClient;
    const years = this.archive.years;
    const era = this.era;
    const screen = { x: 0, y: 0, w: 0 };
    let best = null;
    let bestScore = PICK_RADIUS_PX * PICK_RADIUS_PX;

    for (let i = 0; i < this.archive.count; i += 1) {
      if (era && (years[i] < era[0] || years[i] > era[1])) continue;
      const p = this.field.anchorOf(i, this.morph, this.scratch);
      this.project(p.x, p.y, p.z, screen);
      if (screen.w <= 0.1) continue;
      const dx = screen.x - x;
      const dy = screen.y - y;
      const score = dx * dx + dy * dy + screen.w * 0.025;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------ input */

  handlePointerDown(event) {
    this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.renderer.domElement.setPointerCapture?.(event.pointerId);

    if (this.activePointers.size === 1) {
      this.dragStart = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        rotationX: this.baseRotation.x,
        rotationY: this.baseRotation.y,
        moved: false,
      };
      this.pinchStart = null;
    } else if (this.activePointers.size === 2) {
      this.dragStart = null;
      this.pinchStart = { distance: this.pointerDistance(), z: this.camera.position.z };
    }
  }

  handlePointerMove(event) {
    if (this.activePointers.has(event.pointerId)) {
      this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (this.pinchStart && this.activePointers.size >= 2) {
        const distance = this.pointerDistance();
        if (distance) this.setZoom(this.pinchStart.z * (this.pinchStart.distance / distance));
        return;
      }

      if (this.dragStart?.id === event.pointerId) {
        const dx = event.clientX - this.dragStart.x;
        const dy = event.clientY - this.dragStart.y;
        if (Math.hypot(dx, dy) > 4) this.dragStart.moved = true;
        this.baseRotation.y = this.dragStart.rotationY + dx * 0.006;
        this.baseRotation.x = THREE.MathUtils.clamp(this.dragStart.rotationX + dy * 0.005, -1.1, 1.1);
        return;
      }
    }

    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointerClient = {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
      width: bounds.width,
      height: bounds.height,
    };
    this.pointerDirty = true;
  }

  handlePointerUp(event) {
    const drag = this.dragStart;
    this.activePointers.delete(event.pointerId);
    if (this.renderer.domElement.hasPointerCapture?.(event.pointerId)) {
      this.renderer.domElement.releasePointerCapture(event.pointerId);
    }

    if (drag?.id === event.pointerId && !drag.moved && event.type === "pointerup") {
      const bounds = this.renderer.domElement.getBoundingClientRect();
      this.pointerClient = {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
        width: bounds.width,
        height: bounds.height,
      };
      this.select(this.pick());
    }

    this.dragStart = null;
    this.pinchStart = null;
  }

  handlePointerLeave() {
    if (this.activePointers.size > 0) return;
    this.pointerClient = null;
    this.pointerDirty = true;
  }

  handleWheel(event) {
    event.preventDefault();
    this.setZoom(this.camera.position.z + event.deltaY * 0.05);
  }

  pointerDistance() {
    const [a, b] = [...this.activePointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  setZoom(z) {
    this.camera.position.z = THREE.MathUtils.clamp(z, this.zoomLimits.min, this.zoomLimits.max);
    this.pointerDirty = true;
  }

  zoomBy(factor) {
    this.setZoom(this.camera.position.z * factor);
  }

  rotateBy(dx, dy) {
    this.baseRotation.y += dx;
    this.baseRotation.x = THREE.MathUtils.clamp(this.baseRotation.x + dy, -1.1, 1.1);
  }

  handleResize() {
    const width = Math.max(1, this.stage.clientWidth || window.innerWidth);
    const height = Math.max(1, this.stage.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 62 : 46;
    this.camera.updateProjectionMatrix();
    this.fitHome();
    this.renderer.setSize(width, height, false);
    this.viewport = { width, height };
    this.field.uniforms.uViewScale.value = height / 900;
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(width, height);
    this.bloom.setSize(Math.round(width * this.pixelRatio * 0.5), Math.round(height * this.pixelRatio * 0.5));
    this.pointerDirty = true;
  }

  fitHome() {
    const atHome = Math.abs(this.camera.position.z - this.homeZ) < 0.01;
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitZ = FIT_RADIUS / (Math.tan(halfFov) * Math.min(1, this.camera.aspect));
    this.homeZ = Math.max(HOME_Z, fitZ);
    this.zoomLimits.max = Math.max(165, this.homeZ * 1.4);
    if (atHome) this.camera.position.z = this.homeZ;
  }

  render() {
    this.composer.render();
  }

  dispose() {
    if (this.animationId !== null) window.cancelAnimationFrame(this.animationId);
    this.animationId = null;
    const canvas = this.renderer.domElement;
    window.removeEventListener("resize", this.handleResize);
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointercancel", this.handlePointerUp);
    canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    canvas.removeEventListener("wheel", this.handleWheel);
    this.field.dispose();
    this.composer.dispose();
    this.renderTarget.dispose();
    this.renderer.dispose();
    canvas.remove();
  }
}
