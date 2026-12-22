import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { HOURS } from "../../../../shared/weatherRecord.js";
import { GalaxyField } from "./GalaxyField.js";

const STATES = {
  galaxy: { morph: 0, storm: 0, label: "Galaxy — one turn is a year, one coil is a day" },
  climb: { morph: 1, storm: 0, label: "Climb — eleven years rising, and heat swings wide" },
  storm: { morph: 0, storm: 1, label: "Storm — every hour carried off by its own wind" },
};

const AUTO_SEQUENCE = [
  ["galaxy", 24],
  ["climb", 20],
  ["galaxy", 14],
  ["storm", 18],
];

const READING = { pace: HOURS * 9, trail: HOURS * 9 }; // hours a second along the thread
const HOLDING = { pace: 2, trail: 5 }; // and around one held day

const NIGHT = 0x030308;

export class GalaxyScene extends Sculpture {
  constructor({ stage, onHover, onSelect, onPhase, onFrame }) {
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(NIGHT);
    const group = new THREE.Group();
    scene.add(group);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);

    super({
      stage,
      renderer,
      scene,
      group,
      camera,
      clipMatrix: new THREE.Matrix4(),
      scratch: new THREE.Vector3(),
      field: new GalaxyField(),
      states: STATES,
      sequence: AUTO_SEQUENCE,
      rest: "galaxy",
      easing: { morph: { rate: 0.55 }, storm: { rate: 0.6, calm: 0.3 } },
      orbit: { tilt: 0.72, tiltLimit: 1.5, spin: 0.03, near: 12 },
      fit: { fov: 45, portraitFov: 60, home: 88, radius: 36, far: 165 },
      sway: { rate: 0.09, amount: 0.05 },
      maxRatio: 1.75,
      onHover,
      onSelect,
      onPhase,
      onFrame,
    });
    this.reader = 0; // the hour being read, which the light and the sound follow
    this.heldHour = 0;
    this.sheet = null;
    group.add(this.field.object);

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 0.62);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  load(record, grains) {
    this.field.load(record, grains);
    this.hours = record.count;
  }

  update(delta) {
    this.read(delta);
    this.field.advance(delta);
    const u = this.field.uniforms;
    u.uTime.value = this.time;
    u.uMorph.value = this.morph;
    u.uStorm.value = this.storm;
    u.uReader.value = this.hour;
    u.uTrail.value = (this.selected === null ? READING : HOLDING).trail;
    u.uCameraZ.value = this.camera.position.z;
  }

  // The hour under the reader: somewhere along the thread, or round and round a held day.
  get hour() {
    return this.selected === null ? this.reader : this.selected * HOURS + this.heldHour;
  }

  read(delta) {
    if (this.paused) return;
    if (this.selected !== null) this.heldHour = (this.heldHour + delta * HOLDING.pace) % HOURS;
    else if (!this.calm) {
      const [first, end] = this.window ?? [0, this.hours];
      this.reader = first + ((this.reader - first + delta * READING.pace) % (end - first));
    }
  }

  select(day) {
    this.heldHour = 0;
    super.select(day);
  }

  // The climb is a tower, so the viewer stands lower to see it. The galaxy is a disc, and a tall screen
  // shows more of it from above.
  get lean() {
    const { width, height } = this.viewport;
    return -0.42 * this.morph + (height > width ? 0.36 : 0) * (1 - this.morph);
  }

  // Facing a day head on would turn the galaxy edge on, so only the turn follows it.
  show(day) {
    const { x, z } = this.field.anchorOf(day, STATES[this.target].morph, this.scratch);
    this.orbit.turnTo(this.orbit.homeTilt, Math.atan2(-x, z));
    this.select(day);
  }

  // `sheet` is the colour of the paper, or null for the dark.
  setPaper(sheet) {
    this.sheet = sheet;
    this.scene.background.set(sheet ?? NIGHT);
    this.field.setPaper(sheet !== null);
  }

  // Paper does not glow, so it needs no bloom.
  draw() {
    if (this.sheet) super.draw();
    else this.composer.render();
  }

  sized(ratio) {
    const { width, height } = this.viewport;
    const u = this.field.uniforms;
    u.uPixelRatio.value = ratio;
    u.uViewScale.value = height / 900;
    u.uViewport.value.set(width * ratio, height * ratio);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.bloom.setSize(Math.round(width / 2), Math.round(height / 2));
  }

  setYear(hours) {
    this.window = hours;
    this.field.setWindow(hours);
    if (hours && (this.reader < hours[0] || this.reader >= hours[1])) [this.reader] = hours;
  }

  reachable() {
    return this.storm <= 0.45;
  }

  visible(day) {
    return !this.window || (day * HOURS >= this.window[0] && day * HOURS < this.window[1]);
  }

  dispose() {
    this.composer.dispose();
    super.dispose();
  }
}
