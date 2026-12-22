import * as THREE from "three";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { FaultField } from "../fault/FaultField.js";
import { SubductionSlabs } from "../fault/SubductionSlabs.js";

const STATES = {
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

const NIGHT = 0x030307;

export class FaultScene extends Sculpture {
  constructor({ stage, onHover, onSelect, onPhase, onFrame }) {
    // Direct hardware MSAA on the native swapchain for locked 60fps cinema sharpness.
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral tone mapping preserves deep saturated crimson and burnt ochre without pink shift.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.96;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(NIGHT);
    const group = new THREE.Group();
    scene.add(group);

    super({
      stage,
      renderer,
      scene,
      group,
      camera: new THREE.PerspectiveCamera(45, 1, 0.1, 1000),
      clipMatrix: new THREE.Matrix4(),
      scratch: new THREE.Vector3(),
      field: new FaultField(),
      states: STATES,
      sequence: AUTO_SEQUENCE,
      rest: "mantle",
      easing: { morph: { rate: 0.72 }, tremor: { rate: 1, calm: 0.25 } },
      orbit: { tilt: 0.14, tiltLimit: 1.2, spin: 0.038, near: 18 },
      fit: { fov: 45, portraitFov: 60, home: 94, radius: 36, far: 165 },
      sway: { rate: 0.09, amount: 0.04 },
      onHover,
      onSelect,
      onPhase,
      onFrame,
    });
    this.depthMin = 0;
    this.slabs = new SubductionSlabs();
    group.add(this.slabs.object, this.field.object);
  }

  load(catalog) {
    this.catalog = catalog;
    this.slabs.load(catalog);
    this.field.load(catalog);
  }

  update() {
    const shards = this.field.uniforms;
    shards.uTime.value = this.time;
    shards.uMorph.value = this.morph;
    shards.uTremor.value = this.tremor;
    shards.uCameraZ.value = this.camera.position.z;

    const curtains = this.slabs.uniforms;
    curtains.uTime.value = this.time;
    curtains.uTremor.value = this.tremor;
    curtains.uOpacity.value = 1 - THREE.MathUtils.smoothstep(this.morph, 0.05, 0.48);
    this.slabs.object.visible = curtains.uOpacity.value > 0.01;
  }

  // `sheet` is the colour of the paper, or null for the dark.
  setPaper(sheet) {
    this.scene.background.set(sheet ?? NIGHT);
    this.field.uniforms.uSheet.value.copy(this.scene.background);
    for (const { uniforms } of [this.field, this.slabs]) uniforms.uPaper.value = sheet ? 1 : 0;
  }

  setDepthMin(depthKm) {
    this.depthMin = depthKm;
    this.field.setDepthMin(depthKm);
    this.slabs.setDepthMin(depthKm);
  }

  visible(index) {
    return this.depthMin <= 0.5 || this.catalog.depths[index] >= this.depthMin - 8;
  }

  // Slightly prefer nearer and larger magnitude shards when overlapping under the cursor.
  score(near, depth, index) {
    return near + depth * 0.03 - (this.catalog.mags[index] - 5) * 4.5;
  }

  dispose() {
    this.slabs.dispose();
    super.dispose();
  }
}
