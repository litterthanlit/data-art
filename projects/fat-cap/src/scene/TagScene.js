import * as THREE from "three";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { TagField } from "../field/TagField.js";

const STATES = {
  piece: { stretch: 0, label: "Piece — one tag, in solid letters" },
  time: { stretch: 1, label: "Time — pulled apart by its seconds" },
  live: { stretch: 0, label: "Live — written at its own speed" },
};

const SEQUENCE = [
  ["piece", 14],
  ["time", 14],
  ["live", 60],
];

const FACING = { piece: [0.06, -0.28], time: [0.18, -0.46], live: [0.04, -0.12] };
const NIGHT = "#030307";
const QUICK = 1.7; // seconds to spray a new tag on outside Live
const WIPE = 0.45;
const REST = 5; // seconds a finished tag stays in Live before the next
const SWAY = { reach: 0.2, rate: 0.32 };

export class TagScene extends Sculpture {
  constructor({ stage, onPhase, onFrame, onTag, onWrite }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    scene.add(group);
    super({
      stage,
      renderer,
      scene,
      group,
      camera: new THREE.PerspectiveCamera(38, 1, 0.1, 1000),
      clipMatrix: new THREE.Matrix4(),
      scratch: new THREE.Vector3(),
      field: new TagField(),
      states: STATES,
      sequence: SEQUENCE,
      easing: { stretch: { rate: 1.7 } },
      sway: { rate: 0.23, amount: 0.035 },
      orbit: { tilt: FACING.piece[0], tiltLimit: 1.2, spin: 0, near: 22 },
      fit: { fov: 38, portraitFov: 38, home: 100, radius: 30, far: 190 },
      onHover: () => {},
      onSelect: () => {},
      onPhase,
      onFrame,
    });
    this.onTag = onTag;
    this.onWrite = onWrite;
    this.at = 0;
    this.size = 1;
    this.clock = 0;
    this.coming = null;
    this.setPaper(null);
    group.add(this.field.object);
  }

  load(tags, first) {
    this.tags = tags;
    this.put(first);
  }

  setMode(mode) {
    if (mode !== this.mode) this.clock = mode === "live" ? 0 : Infinity;
    super.setMode(mode);
    this.turnToFace(mode);
  }

  turnToFace(mode) {
    this.orbit.turnTo(...FACING[mode]);
  }

  enterPhase() {
    if (this.phase !== this.mode && this.phase) this.turnToFace(this.mode);
    super.enterPhase();
  }

  // Wipes the tag away, then writes another.
  go(index) {
    const { count } = this.tags;
    this.coming = { index: ((index % count) + count) % count, clock: 0 };
    if (this.calm || this.paused) this.put(this.coming.index);
  }

  recall() {
    this.go((this.coming?.index ?? this.at) + 1);
  }

  put(index) {
    this.coming = null;
    this.at = index;
    this.clock = 0;
    const { meta, lines, ends, ranks } = this.tags;
    this.field.show({ line: lines[index], end: ends[index], radius: meta.radius[index], width: meta.width[index], rank: ranks[index] });
    this.fill();
    this.onTag(index);
  }

  // As large as the window allows, whatever the shape of the tag.
  fill() {
    if (!this.tags) return;
    const { width, height } = this.viewport;
    const tall = 2 * this.orbit.home * Math.tan((this.camera.fov * Math.PI) / 360);
    const free = tall * (1 - this.inset / height);
    this.size = Math.min((tall * (width / height) * 0.78) / (this.tags.meta.width[this.at] + 0.3), (free * 0.72) / 1.22);
  }

  sized() {
    this.fill();
  }

  update(delta) {
    const u = this.field.uniforms;
    u.uStretch.value = this.stretch;
    this.field.object.scale.setScalar(this.size * (1 - 0.12 * this.stretch)); // pulled apart, it comes closer
    this.orbit.spin = SWAY.reach * SWAY.rate * Math.cos(this.time * SWAY.rate);
    if (this.paused) delta = 0;
    const live = this.mode === "live" && !this.calm;
    if (this.coming) {
      this.coming.clock += delta;
      u.uTail.value = Math.min(1.01, this.coming.clock / WIPE);
      this.onWrite(this.at, 1);
      if (u.uTail.value > 1) this.put(this.coming.index);
      return;
    }
    u.uTail.value = 0;
    this.clock += delta;
    const seconds = live ? this.tags.ends[this.at] : QUICK;
    const head = this.calm ? 1 : Math.min(1, this.clock / seconds);
    u.uHead.value = head;
    this.onWrite(this.at, live ? head : 1);
    if (live && this.clock > seconds + REST) this.recall();
  }

  setPaper(sheet) {
    this.scene.background = new THREE.Color().setStyle(sheet ?? NIGHT, THREE.LinearSRGBColorSpace);
  }

  reachable() {
    return false;
  }
}
