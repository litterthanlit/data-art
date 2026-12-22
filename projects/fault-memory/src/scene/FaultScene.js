import * as THREE from "three";
import { Glow, packColor } from "../../../../shared/Glow.js";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { FaultField } from "../fault/FaultField.js";
import { Shockwaves } from "../fault/Shockwaves.js";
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
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    // Neutral tone mapping preserves deep saturated crimson and burnt ochre without pink shift.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.96;

    const scene = new THREE.Scene();
    scene.background = packColor(new THREE.Color(NIGHT));
    const group = new THREE.Group();
    scene.add(group);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    const waves = new Shockwaves();

    super({
      stage,
      renderer,
      scene,
      group,
      camera,
      clipMatrix: new THREE.Matrix4(),
      scratch: new THREE.Vector3(),
      field: new FaultField(waves),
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
    this.waves = waves;
    this.slabs = new SubductionSlabs(waves);
    group.add(this.slabs.object, this.field.object);
    this.glow = new Glow({ renderer, scene, camera, strength: 0.55, threshold: 0.4, samples: 4, packed: true });
  }

  load(catalog) {
    this.catalog = catalog;
    this.waves.load(catalog.meta.megathrusts);
    this.slabs.load(catalog);
    this.field.load(catalog);
  }

  update(delta) {
    if (!this.paused) this.waves.advance(delta * (this.calm ? 0.25 : 1), this.tremor);
    const shards = this.field.uniforms;
    shards.uTime.value = this.time;
    shards.uMorph.value = this.morph;
    shards.uCameraZ.value = this.camera.position.z;

    const curtains = this.slabs.uniforms;
    curtains.uOpacity.value = 1 - THREE.MathUtils.smoothstep(this.morph, 0.05, 0.48);
    this.slabs.object.visible = curtains.uOpacity.value > 0.01;
  }

  // `sheet` is the colour of the paper, or null for the dark.
  setPaper(sheet) {
    const { background } = this.scene;
    this.field.uniforms.uSheet.value.set(sheet ?? NIGHT);
    background.set(sheet ?? NIGHT);
    if (sheet) background.convertLinearToSRGB(); // paper is written in the colours of the screen
    else packColor(background);
    this.glow.setPlain(sheet !== null);
    for (const { uniforms } of [this.field, this.slabs]) uniforms.uPaper.value = sheet ? 1 : 0;
  }

  draw() {
    this.glow.render();
  }

  sized(ratio) {
    this.glow.setSize(Math.round(this.viewport.width * ratio), Math.round(this.viewport.height * ratio));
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
    this.glow.dispose();
    super.dispose();
  }
}
