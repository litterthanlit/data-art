import * as THREE from "three";
import { FaultField } from "../fault/FaultField.js";
import { SubductionSlabs } from "../fault/SubductionSlabs.js";

export const STATES = {
  mantle: { morph: 0, tremor: 0, label: "Mantle — fifty-five years of fracture beneath the crust" },
  mechanics: { morph: 1, tremor: 0, label: "Mechanics — seismic regimes gathered by physical behaviour" },
  tremor: { morph: 0, tremor: 1, label: "Tremor — elastic S-waves sweeping across plunging slabs" },
};

const AUTO_SEQUENCE = [
  ["mantle", 18],
  ["mechanics", 18],
  ["tremor", 16],
  ["mantle", 12],
];

const PICK_RADIUS_PX = 18;
const HOME_Z = 94;
const FIT_RADIUS = 36;

export class FaultScene {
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
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    // Direct hardware MSAA on the native swapchain for locked 60fps cinema sharpness.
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
    this.tremor = 0;
    this.depthMin = 0;
    this.catalog = null;
    this.hovered = null;
    this.selected = null;
    this.pointerClient = null;
    this.pointerDirty = false;
    this.activePointers = new Map();
    this.dragStart = null;
    this.pinchStart = null;
    this.baseRotation = { x: 0.14, y: 0 };
    this.autoRotationY = 0;
    this.focusTarget = null;
    this.zoomLimits = { min: 18, max: 165 };
    this.homeZ = HOME_Z;
    this.scratch = new THREE.Vector3();
    this.slowFrames = 0;
    this.checkedPerf = false;

    this.organism = new THREE.Group();
    this.slabs = new SubductionSlabs();
    this.field = new FaultField();
    this.organism.add(this.slabs.object);
    this.organism.add(this.field.object);
    this.scene.add(this.organism);

    this.scene.background = new THREE.Color(0x030307);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral tone mapping preserves deep saturated crimson and burnt ochre without pink shift.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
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

  load(catalog) {
    this.catalog = catalog;
    this.slabs.load(catalog);
    this.field.load(catalog);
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
    const rawDelta = this.clock.getDelta();
    const delta = Math.min(rawDelta, 0.1);
    const speed = this.reducedMotion ? 0.25 : 1;

    // Adaptive DPR guard for older GPUs while staying 2x Retina on modern displays.
    if (!this.checkedPerf && this.pixelRatio > 1.25 && rawDelta > 0 && rawDelta < 0.5) {
      if (rawDelta > 0.042) {
        this.slowFrames += 1;
        if (this.slowFrames >= 18) {
          this.checkedPerf = true;
          this.pixelRatio = 1.25;
          this.renderer.setPixelRatio(this.pixelRatio);
          this.renderer.setSize(this.viewport.width, this.viewport.height, false);
        }
      } else if (this.time > 2.5) {
        this.checkedPerf = true;
      }
    }

    if (!this.paused) {
      this.time += delta * speed;
      if (!this.reducedMotion) this.autoRotationY += delta * 0.038;
      this.advanceDirector(delta);
    }

    const target = STATES[this.targetState()];
    const tremorCap = this.reducedMotion ? 0.25 : 1;
    const ease = 1 - Math.exp(-delta * (this.paused ? 0 : 0.72));
    this.morph += (target.morph - this.morph) * ease;
    this.tremor += (target.tremor * tremorCap - this.tremor) * ease * 1.4;

    if (this.focusTarget) {
      const focusEase = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 4.2);
      const targetBaseY = this.focusTarget.y - this.autoRotationY;
      this.baseRotation.x += (this.focusTarget.x - this.baseRotation.x) * focusEase;
      this.baseRotation.y += (targetBaseY - this.baseRotation.y) * focusEase;
      if (
        Math.abs(this.focusTarget.x - this.baseRotation.x) < 0.002 &&
        Math.abs(targetBaseY - this.baseRotation.y) < 0.002
      ) {
        this.baseRotation.x = this.focusTarget.x;
        this.baseRotation.y = targetBaseY;
        this.focusTarget = null;
      }
    }

    this.applyRotation();

    const fu = this.field.uniforms;
    fu.uTime.value = this.time;
    fu.uMorph.value = this.morph;
    fu.uTremor.value = this.tremor;
    fu.uCameraZ.value = this.camera.position.z;

    const su = this.slabs.uniforms;
    su.uTime.value = this.time;
    su.uTremor.value = this.tremor;
    su.uOpacity.value = Math.max(0, 1 - smoothstep(0.05, 0.48, this.morph));
    this.slabs.object.visible = su.uOpacity.value > 0.01;

    this.updateClipMatrix();
    if (this.pointerDirty) {
      this.pointerDirty = false;
      this.updateHover();
    }
    this.onFrame({
      morph: this.morph,
      tremor: this.tremor,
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
    return this.reducedMotion ? "mantle" : AUTO_SEQUENCE[this.autoIndex][0];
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

  setDepthMin(depthKm) {
    this.depthMin = depthKm || 0;
    this.field.setDepthMin(this.depthMin);
    this.slabs.setDepthMin(this.depthMin);
    this.pointerDirty = true;
  }

  select(index) {
    this.selected = index;
    this.field.setHover(index ?? this.hovered);
    this.onSelect(index);
  }

  focusEvent(index, targetMorph = this.morph) {
    if (!this.catalog || index === null || index === undefined) return;
    const p = this.field.anchorOf(index, targetMorph, this.scratch);
    const currentY = this.baseRotation.y + this.autoRotationY;
    const rawY = Math.atan2(-p.x, p.z);
    const deltaY = Math.atan2(Math.sin(rawY - currentY), Math.cos(rawY - currentY));
    const targetX = THREE.MathUtils.clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)), -0.95, 0.95);
    this.focusTarget = { x: targetX, y: currentY + deltaY };
    this.select(index);
  }

  resetView() {
    this.focusTarget = null;
    this.baseRotation.x = 0.14;
    this.baseRotation.y = 0;
    this.autoRotationY = 0;
    this.camera.position.set(0, 0, this.homeZ);
    this.camera.lookAt(0, 0, 0);
    this.applyRotation();
  }

  applyRotation() {
    const sway = Math.sin(this.time * 0.09) * 0.04;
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
    if (!this.catalog || !this.pointerClient || this.activePointers.size > 0) return null;

    const { x, y } = this.pointerClient;
    const { depths, mags, count } = this.catalog;
    const minDepth = this.depthMin;
    const screen = { x: 0, y: 0, w: 0 };
    let best = null;
    let bestScore = PICK_RADIUS_PX * PICK_RADIUS_PX;

    for (let i = 0; i < count; i += 1) {
      if (minDepth > 0.5 && depths[i] < minDepth - 8) continue;
      const p = this.field.anchorOf(i, this.morph, this.scratch);
      this.project(p.x, p.y, p.z, screen);
      if (screen.w <= 0.1) continue;
      const dx = screen.x - x;
      const dy = screen.y - y;
      // Slightly prefer nearer and larger magnitude shards when overlapping under the cursor.
      const score = dx * dx + dy * dy + screen.w * 0.03 - (mags[i] - 5) * 4.5;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------ input */

  handlePointerDown(event) {
    this.focusTarget = null;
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
        this.baseRotation.x = THREE.MathUtils.clamp(this.dragStart.rotationX + dy * 0.005, -1.2, 1.2);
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
    this.focusTarget = null;
    this.baseRotation.y += dx;
    this.baseRotation.x = THREE.MathUtils.clamp(this.baseRotation.x + dy, -1.2, 1.2);
  }

  handleResize() {
    const width = Math.max(1, this.stage.clientWidth || window.innerWidth);
    const height = Math.max(1, this.stage.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 60 : 45;
    this.camera.updateProjectionMatrix();
    this.fitHome();
    this.renderer.setSize(width, height, false);
    this.viewport = { width, height };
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
    this.renderer.render(this.scene, this.camera);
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
    this.slabs.dispose();
    this.field.dispose();
    this.renderer.dispose();
    canvas.remove();
  }
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
