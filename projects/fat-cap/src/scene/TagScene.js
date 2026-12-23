import * as THREE from "three";
import { Sculpture } from "../../../../shared/Sculpture.js";
import { TagField } from "../field/TagField.js";

const STATES = {
  years: { morph: 0, live: 0, label: "Years — wound up from 2009 to today" },
  hands: { morph: 1, live: 0, label: "Hands — gathered by how the hand moves" },
  live: { morph: 0, live: 1, label: "Live — every hand writing at once, in its own time" },
};

const SEQUENCE = [
  ["years", 18],
  ["hands", 20],
  ["live", 24],
];

const LONGEST = 7; // seconds a hand may take to write its tag again
const PAUSE = 1.6; // seconds before a held tag is written once more

export class TagScene extends Sculpture {
  constructor({ stage, onHover, onSelect, onPhase, onFrame, onWrite }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color().set("#030307");
    const group = new THREE.Group();
    scene.add(group);
    super({
      stage,
      renderer,
      scene,
      group,
      camera: new THREE.PerspectiveCamera(46, 1, 0.1, 1000),
      clipMatrix: new THREE.Matrix4(),
      scratch: new THREE.Vector3(),
      field: new TagField(),
      states: STATES,
      sequence: SEQUENCE,
      easing: { morph: { rate: 1.1 }, live: { rate: 1.1 } },
      orbit: { tilt: 0.12, tiltLimit: 1.3, spin: 0.05, near: 14 },
      fit: { fov: 46, portraitFov: 62, home: 92, radius: 36, far: 160 },
      onHover,
      onSelect,
      onPhase,
      onFrame,
    });
    this.onWrite = onWrite;
    this.years = null;
    this.writing = { tag: null, clock: 0 };
    group.add(this.field.object);
  }

  load(tags) {
    this.tags = tags;
    this.field.load(tags);
  }

  update(delta) {
    const u = this.field.uniforms;
    u.uTime.value = this.time;
    u.uMorph.value = this.morph;
    u.uLive.value = this.live;
    u.uStill.value = this.calm ? 1 : 0;
    u.uViewer.value.copy(this.camera.position).applyQuaternion(this.turnedBack.copy(this.group.quaternion).invert());
    this.write(delta);
  }

  turnedBack = new THREE.Quaternion();

  // The tag under the pointer is written again by its own hand, in its own time.
  write(delta) {
    const { writing, field } = this;
    const tag = this.selected ?? this.hovered;
    if (tag !== writing.tag) Object.assign(writing, { tag, clock: 0 });
    if (tag === null) {
      this.onWrite(null, 1);
      return;
    }
    const seconds = Math.min(LONGEST, this.tags.meta.seconds[tag] || 4);
    writing.clock += delta;
    if (this.selected !== null && writing.clock > seconds + PAUSE && !this.calm) writing.clock = 0;
    const at = this.calm ? 1 : Math.min(1, writing.clock / seconds);
    field.uniforms.uWrite.value = at;
    this.onWrite(tag, at);
  }

  sized(ratio) {
    this.field.uniforms.uPixels.value = this.viewport.height * ratio;
  }

  setYears(window) {
    this.years = window;
    this.field.setYears(window);
  }

  setPaper(sheet) {
    this.scene.background.set(sheet ?? "#030307");
    this.field.setPaper(sheet);
  }

  visible(index) {
    const year = this.field.years[index];
    return !this.years || (year >= this.years[0] && year <= this.years[1]);
  }

  // Tags are wide, so the pointer finds the nearest one whose letters it is over.
  pick() {
    const { x, y } = this.pointer;
    const { field, morph, scratch, viewport, camera } = this;
    const unit = (viewport.height * camera.projectionMatrix.elements[5]) / 2;
    const screen = { x: 0, y: 0, w: 0 };
    let best = null;
    let nearest = Infinity;
    for (let i = 0; i < field.count; i += 1) {
      if (!this.visible(i)) continue;
      const p = field.anchorOf(i, morph, scratch);
      this.project(p.x, p.y, p.z, screen);
      if (screen.w <= 0.1 || screen.w > nearest) continue;
      const turned = morph < 0.5 && screen.w > camera.position.z; // the far side of the whirl faces away
      const pixels = (field.size[i] * unit) / screen.w;
      const dx = Math.abs(screen.x - x) / (pixels * field.width[i] * 0.5);
      const dy = Math.abs(screen.y - y) / (pixels * 0.5);
      if (turned || dx > 0.92 || dy > 0.85) continue;
      best = i;
      nearest = screen.w;
    }
    return best;
  }
}
