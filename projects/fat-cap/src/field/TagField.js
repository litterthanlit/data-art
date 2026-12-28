import * as THREE from "three";
import { barsOf, FLOATS } from "./bars.js";
import { OUTLINE, schemeOf } from "./palette.js";
import { fragmentShader, vertexShader } from "./shaders.js";

const DEEP = 0.34; // how far the letters stand out, as a share of the tag's height
const ROUND = 16; // corners on each round end
// Past the line, where it lies, how thick. The outline sits just behind the face, so later strokes cut across
// earlier ones, and the last two are the backing the whole tag stands on.
const LAYERS = [
  [0, 0, 0],
  [0.024, -0.022, 0.05],
  [0.085, 0.02, 0.05],
  [0.108, -0.03, 0.05],
];

const color = (hex) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace); // drawn as written

// One tag as solid block letters, in tag heights around the middle of the group.
export class TagField {
  constructor() {
    this.count = 0; // nothing here to point at: the tag is the whole piece
    this.object = new THREE.Group();
    this.uniforms = {
      uStretch: { value: 0 },
      uHead: { value: 0 },
      uTail: { value: 0 },
      uWidth: { value: 1 },
      uDeep: { value: DEEP },
      uFill: { value: ["#fff", "#fff", "#fff"].map(color) },
      uSide: { value: color("#fff") },
      uHasHover: { value: 0 },
    };
    this.shape = blockShape();
    this.meshes = LAYERS.map((plate, layer) => {
      const material = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.uniforms,
          uLayer: { value: layer },
          uPlate: { value: new THREE.Vector3(...plate) },
          uFlat: { value: color(OUTLINE) },
        },
      });
      const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return mesh;
    });
  }

  show({ line, radius, end, width, rank }) {
    const bars = new THREE.InstancedInterleavedBuffer(barsOf(line, radius, end), FLOATS);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("rim", this.shape.rim);
    geometry.setIndex(this.shape.index);
    geometry.setAttribute("from", new THREE.InterleavedBufferAttribute(bars, 4, 0));
    geometry.setAttribute("to", new THREE.InterleavedBufferAttribute(bars, 4, 4));
    geometry.setAttribute("about", new THREE.InterleavedBufferAttribute(bars, 3, 8));
    geometry.instanceCount = bars.count;
    this.meshes[0].geometry.dispose();
    for (const mesh of this.meshes) mesh.geometry = geometry;

    const scheme = schemeOf(rank);
    this.uniforms.uWidth.value = width;
    scheme.fill.forEach((hex, i) => this.uniforms.uFill.value[i].copy(color(hex)));
    this.uniforms.uSide.value.copy(color(scheme.side));
    this.meshes[2].material.uniforms.uFlat.value.copy(color(scheme.halo));
  }

  anchorOf(_, __, out) {
    return out.set(0, 0, 0);
  }

  setHover() {}

  dispose() {
    this.meshes[0].geometry.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
  }
}

// The outline of a bar with round ends as four rings: face, top and foot of its walls, back.
function blockShape() {
  const rim = [];
  const around = ROUND * 2;
  for (let ring = 0; ring < 4; ring += 1)
    for (let i = 0; i < around; i += 1) {
      const end = i < ROUND ? 1 : 0;
      const turn = ((i % ROUND) / (ROUND - 1) - 0.5) * Math.PI + (end ? 0 : Math.PI);
      rim.push(end, Math.cos(turn), Math.sin(turn), ring);
    }
  const index = [];
  for (let i = 1; i < around - 1; i += 1) {
    index.push(0, i, i + 1);
    index.push(around * 3, around * 3 + i + 1, around * 3 + i);
  }
  for (let i = 0; i < around; i += 1) {
    const [a, b] = [around + i, around + ((i + 1) % around)];
    index.push(a, a + around, b, b, a + around, b + around);
  }
  return { rim: new THREE.BufferAttribute(new Float32Array(rim), 4), index };
}
