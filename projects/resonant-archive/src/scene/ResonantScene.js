import * as THREE from "three";
import { Glow, packColor } from "../../../../shared/Glow.js";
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
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    renderer.toneMapping = THREE.NeutralToneMapping;

    const scene = new THREE.Scene();
    scene.background = packColor(new THREE.Color(0x030307));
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
    group.add(this.field.object);
    this.glow = new Glow({ renderer, scene, camera, strength: 0.5, threshold: 0.42, samples: 4, packed: true });
  }

  load(archive) {
    this.archive = archive;
    this.field.load(archive);
  }

  update() {
    const u = this.field.uniforms;
    u.uTime.value = this.time;
    u.uMorph.value = this.morph;
    u.uOvertone.value = this.overtone;
    u.uCameraZ.value = this.camera.position.z;
    u.uViewScale.value = this.viewport.height / 900;
  }

  draw() {
    this.glow.render();
  }

  sized(ratio) {
    this.glow.setSize(Math.round(this.viewport.width * ratio), Math.round(this.viewport.height * ratio));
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
  dispose() {
    this.glow.dispose();
    super.dispose();
  }
}
