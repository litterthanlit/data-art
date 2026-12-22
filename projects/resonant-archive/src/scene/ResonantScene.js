import * as THREE from "three";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { ResonantField } from "../field/ResonantField.js";

const STATES = {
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

export class ResonantScene extends Sculpture {
  constructor({ stage, onHover, onSelect, onPhase, onFrame }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030307);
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
      orbit: { tilt: 0.16, tiltLimit: 1.1, spin: 0.032, near: 16 },
      fit: { fov: 46, portraitFov: 62, home: 106, radius: 38, far: 165 },
      pickRadius: 20,
      onHover,
      onSelect,
      onPhase,
      onFrame,
    });
    this.era = null;
    this.fine = 0; // how far the chips may split, eased from 0 to 1
    group.add(this.field.object);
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
    // Small screens and slow machines keep the larger chips, which are half as many to draw.
    const roomy = this.viewport.width >= 700 && this.pace.scale >= 0.7;
    this.fine = THREE.MathUtils.damp(this.fine, roomy ? 1 : 0, 3, delta);
    this.field.setSplit(this.fine * THREE.MathUtils.smoothstep(this.overtone, 0.02, 0.7));
    u.uCameraZ.value = this.camera.position.z;
    u.uViewScale.value = this.viewport.height / 900;
  }

  draw() {
    this.field.trace(this.renderer);
    super.draw();
  }

  setEra(window) {
    this.era = window;
    this.field.setEra(window);
  }

  setPlayhead(value) {
    this.field.setPlayhead(value);
  }

  reachable() {
    return this.overtone <= 0.45;
  }

  visible(index) {
    const year = this.archive.years[index];
    return !this.era || (year >= this.era[0] && year <= this.era[1]);
  }
}
