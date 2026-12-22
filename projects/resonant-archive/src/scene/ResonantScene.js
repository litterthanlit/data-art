import * as THREE from "three";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { ResonantField } from "../field/ResonantField.js";
import { Steady } from "./Steady.js";

const STATES = {
  canon: { morph: 0, overtone: 0, label: "Canon — nine centuries sorted by time and complexity" },
  harmonic: { morph: 1, overtone: 0, label: "Harmonic — works gathered by musical likeness" },
  overtone: { morph: 1, overtone: 1, label: "Overtone — filaments vibrating as standing waves" },
};

const SPIN = 0.032;
const STEEPEST = 1.4; // radians the sculpture tips toward the viewer
const REST = 6; // pixels a pointer may stray and still count as resting

// Installation loop: seconds held in each memory before drifting onward.
const AUTO_SEQUENCE = [
  ["canon", 18],
  ["harmonic", 20],
  ["overtone", 16],
  ["harmonic", 12],
];

export class ResonantScene extends Sculpture {
  constructor({ stage, onHover, onSelect, onPhase, onFrame }) {
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });

    const scene = new THREE.Scene();
    // The grains arrive in screen colours, so nothing converts this either.
    scene.background = new THREE.Color().setHex(0x030307, THREE.LinearSRGBColorSpace);
    const group = new THREE.Group();
    scene.add(group);
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 1000);

    super({
      stage,
      renderer,
      scene,
      group,
      camera,
      clipMatrix: new THREE.Matrix4(),
      scratch: new THREE.Vector3(),
      field: new ResonantField(),
      states: STATES,
      sequence: AUTO_SEQUENCE,
      rest: "harmonic",
      easing: { morph: { rate: 0.68 }, overtone: { rate: 0.92, calm: 0.35 } },
      orbit: { tilt: 0.16, tiltLimit: STEEPEST, spin: SPIN, near: 16 },
      fit: { fov: 46, portraitFov: 62, home: 106, radius: 38, far: 165 },
      pickRadius: 20,
      onHover,
      onSelect,
      onPhase,
      onFrame,
    });
    this.era = null;
    this.rested = { x: 0, y: 0 }; // where the pointer was when it found its score
    this.grains = 40; // on each thread, easing to what the picture has room for
    this.frames = 1;
    this.since = 0; // seconds since the picture was last drawn, and the pixels it has moved in them
    this.travel = 0;
    this.was = { time: 0, morph: 0, overtone: 0, z: 0, turn: new THREE.Quaternion() };
    group.add(this.field.object);
    this.steady = new Steady({ renderer, scene, camera, nudge: this.field.uniforms.uNudge.value });
  }

  load(archive) {
    this.archive = archive;
    this.field.load(archive);
  }

  update(delta) {
    const u = this.field.uniforms;
    u.uTime.value = this.time;
    u.uMorph.value = this.morph;
    u.uOvertone.value = this.overtone;
    // Threads are short and packed close until the Overtone stretches them out. Coming near spreads them thin, and
    // most of them leave the picture, so there is room for more.
    const wanted = (this.room * (0.55 + 0.45 * this.overtone)) / this.near ** 0.7;
    this.grains = THREE.MathUtils.damp(this.grains, wanted, 1.6, delta);
    this.field.setGrains(this.grains, this.near);
    u.uCameraZ.value = this.camera.position.z;
    this.orbit.spin = SPIN * (1 - this.focus);
    this.field.drawTune(this.calm ? Infinity : delta, this.focus);
    this.since += delta;
    this.travel += this.travelled();
  }

  // 1 from the opening distance outward, falling towards 0 as you come close.
  get near() {
    return Math.min(1, this.camera.position.z / this.orbit.home);
  }

  draw() {
    this.field.trace(this.renderer);
    this.steady.render(this.since, this.travel, this.frames);
    this.since = 0;
    this.travel = 0;
  }

  // Roughly how far the threads have moved across the picture: by themselves, between shapes and as it turns.
  travelled() {
    const { was, time, morph, overtone, group, camera } = this;
    const { z } = camera.position;
    const units =
      Math.abs(time - was.time) * (0.2 + 1.2 * overtone) +
      Math.abs(morph - was.morph) * 40 +
      Math.abs(overtone - was.overtone) * 20 +
      Math.abs(z - was.z) * 0.3 +
      group.quaternion.angleTo(was.turn) * 30;
    Object.assign(was, { time, morph, overtone, z });
    was.turn.copy(group.quaternion);
    return (units * camera.projectionMatrix.elements[5] * this.field.uniforms.uPixels.value) / (2 * z);
  }

  // More pixels have room for more grains, so a slow machine that drops pixels drops grains with them.
  sized(ratio) {
    const width = Math.round(this.viewport.width * ratio);
    const height = Math.round(this.viewport.height * ratio);
    this.steady.setSize(width, height);
    this.field.uniforms.uPixels.value = height;
    this.room = Math.max(100, 200 * (Math.sqrt(width * height) / 1450) ** 1.5);
    if (this.frames > 1) this.field.setGrains(this.room / this.near ** 0.7, this.near);
  }

  still(long) {
    this.frames = 8;
    const png = super.still(long);
    this.frames = 1;
    return png;
  }

  setEra(window) {
    this.era = window;
    this.field.setEra(window);
  }

  setPlayhead(value) {
    this.field.setPlayhead(value);
  }

  // A held score draws its tune where it lies, so even one at the very top is brought to the middle.
  show(index, morph = this.states[this.target].morph) {
    super.show(index, morph);
    this.orbit.face(this.field.anchorOf(index, morph, this.scratch), STEEPEST);
  }

  // A resting pointer keeps its score though the threads drift under it, so the tune can be drawn to its end.
  pick() {
    const { hovered, pointer, rested } = this;
    const rests = Math.hypot(pointer.x - rested.x, pointer.y - rested.y) < REST;
    if (rests && hovered !== null && this.reachable() && this.visible(hovered)) return hovered;
    this.rested = { x: pointer.x, y: pointer.y };
    return super.pick();
  }

  reachable() {
    return this.overtone <= 0.45;
  }

  visible(index) {
    const year = this.archive.years[index];
    return !this.era || (year >= this.era[0] && year <= this.era[1]);
  }

  dispose() {
    this.steady.dispose();
    super.dispose();
  }
}
