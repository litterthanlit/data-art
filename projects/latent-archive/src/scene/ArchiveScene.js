import * as THREE from "three";
import { Glow, packColor } from "../../../../shared/Glow.js";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { DreamField } from "../dream/DreamField.js";

const STATES = {
  archive: { morph: 0, dream: 0, label: "Archive — the collection in chronological order" },
  latent: { morph: 1, dream: 0, label: "Latent — works gathered by visual likeness" },
  dream: { morph: 1, dream: 1, label: "Dream — pigment loosened from its canvas" },
};

// Installation loop: seconds held in each memory before drifting onward.
const AUTO_SEQUENCE = [
  ["archive", 18],
  ["latent", 20],
  ["dream", 16],
  ["latent", 12],
];

export class ArchiveScene extends Sculpture {
  constructor({ stage, onHover, onSelect, onPhase, onFrame }) {
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    renderer.toneMapping = THREE.NeutralToneMapping;

    const scene = new THREE.Scene();
    // A scene background is converted to the working colour space on every render. A raw clear
    // colour is not, and came out as navy once the output pass encoded it.
    scene.background = packColor(new THREE.Color(0x020206));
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
      field: new DreamField(),
      states: STATES,
      sequence: AUTO_SEQUENCE,
      rest: "latent",
      easing: { morph: { rate: 0.42 }, dream: { rate: 0.59, calm: 0.35 } },
      orbit: { tilt: 0.18, tiltLimit: 1.1, spin: 0.035, near: 18 },
      // The radius is the latent cloud's 95th percentile, set by the data build.
      fit: { fov: 46, portraitFov: 62, home: 92, radius: 34, far: 150 },
      sway: { rate: 0.11, amount: 0.06 },
      pickRadius: 16,
      onHover,
      onSelect,
      onPhase,
      onFrame,
    });
    this.era = null;
    this.inverseQuat = new THREE.Quaternion();
    group.add(this.field.object);
    this.glow = new Glow({ renderer, scene, camera, strength: 0.45, threshold: 0.55, packed: true });
  }

  load(archive) {
    this.archive = archive;
    this.field.load(archive);
  }

  update() {
    const u = this.field.uniforms;
    u.uTime.value = this.time;
    u.uMorph.value = this.morph;
    u.uDream.value = this.dream;
    u.uCameraZ.value = this.camera.position.z;
    // Miniatures always face the viewer: camera axes expressed in the group's frame.
    this.inverseQuat.copy(this.group.quaternion).invert();
    u.uRight.value.set(1, 0, 0).applyQuaternion(this.inverseQuat);
    u.uUp.value.set(0, 1, 0).applyQuaternion(this.inverseQuat);
  }

  draw() {
    this.glow.render();
  }

  sized(ratio) {
    const { width, height } = this.viewport;
    this.field.uniforms.uPixelRatio.value = ratio;
    this.field.uniforms.uViewScale.value = height / 900;
    this.glow.setSize(Math.round(width * ratio), Math.round(height * ratio));
  }

  setEra(window) {
    this.era = window;
    this.field.setEra(window);
  }

  // Pigment in the dream is scattered, so anchors no longer match.
  reachable() {
    return this.dream <= 0.45;
  }

  visible(index) {
    const year = this.archive.years[index];
    return !this.era || (year >= this.era[0] && year <= this.era[1]);
  }

  // Prefer nearer works when several overlap under the cursor.
  score(near, depth) {
    return near + depth * 0.02;
  }

  dispose() {
    this.glow.dispose();
    super.dispose();
  }
}
