import * as THREE from "three";
import { fragmentShader, vertexShader } from "./shaders.js";

const NODES = 19; // points along each thread, upsampled from its 16 segments
const PER_ROW = 53; // threads in each row of the node textures
const COIL_RISE = 54 / (5.5 * Math.PI * 2); // the Canon climbs 54 units in five and a half turns

export class ResonantField {
  constructor() {
    this.geometry = new THREE.InstancedBufferGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { NODES, PER_ROW },
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uOvertone: { value: 0 },
        uRibbonScale: { value: 2.3 },
        uRibbonWidth: { value: 0.05 },
        uHover: { value: -1 },
        uHasHover: { value: 0 },
        uYearWindow: { value: new THREE.Vector2(-9999, 9999) },
        uYearFade: { value: 0 },
        uViewScale: { value: 1 },
        uCoilRise: { value: COIL_RISE },
        uCurve: { value: null },
        uPigment: { value: null },
        uIntensity: { value: 1.42 },
        uChroma: { value: 1.5 },
        uCameraZ: { value: 106 },
        uDepthFloor: { value: 0.12 },
        uPlayhead: { value: -1 },
      },
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
    this.seeds = new Float32Array(0);
    this.count = 0;
    this.archive = null;
  }

  // Places are stored once per work. The nodes' curves and colours go in two textures, so the graphics
  // card holds about a tenth of what a full set of vertices would take.
  load(archive) {
    const { count, segments, latent, canon, curve, colors, years, voices } = archive;
    const width = NODES * PER_ROW;
    const height = Math.ceil(count / PER_ROW);
    const curves = new Uint16Array(width * height * 4);
    const pigments = new Uint8Array(width * height * 4);
    const aMeta = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const ctrl = new Float32Array(segments * 3);
    const smooth = new Float32Array(segments * 3);

    for (let work = 0; work < count; work += 1) {
      const seed = fract(Math.sin(work * 12.9898 + 78.233) * 43758.5453);
      seeds[work] = seed;
      aMeta.set([years[work], voices[work], seed], work * 3);

      // Three passes of smoothing turn abrupt jumps from bar to bar into arcs.
      for (let i = 0; i < segments * 3; i += 1) ctrl[i] = curve[work * segments * 3 + i] / 127;
      smoothCurve(ctrl, smooth, segments, 3);

      // Each curve lies along the coil, with a little roll of its own.
      const yaw = Math.atan2(canon[work * 3 + 2], canon[work * 3]) + Math.PI * 0.5 + (seed - 0.5) * 0.85;
      const pitch = (fract(seed * 13.37) - 0.5) * 0.55;
      const [cosY, sinY, cosP, sinP] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];

      const row = Math.floor(work / PER_ROW) * width + (work % PER_ROW) * NODES;
      for (let i = 0; i < NODES; i += 1) {
        const u = (i / (NODES - 1)) * (segments - 1);
        const seg = Math.min(segments - 2, Math.floor(u));
        const f = u - seg;
        const [x, y, z] = [0, 1, 2].map((axis) =>
          catmull(
            ctrl[Math.max(0, seg - 1) * 3 + axis],
            ctrl[seg * 3 + axis],
            ctrl[(seg + 1) * 3 + axis],
            ctrl[Math.min(segments - 1, seg + 2) * 3 + axis],
            f
          )
        );
        const tilted = y * sinP + z * cosP;
        const texel = (row + i) * 4;
        curves[texel] = THREE.DataUtils.toHalfFloat(x * cosY + tilted * sinY);
        curves[texel + 1] = THREE.DataUtils.toHalfFloat(y * cosP - z * sinP);
        curves[texel + 2] = THREE.DataUtils.toHalfFloat(-x * sinY + tilted * cosY);

        const from = (work * segments + seg) * 3;
        for (let k = 0; k < 3; k += 1) {
          pigments[texel + k] = Math.round(colors[from + k] + (colors[from + 3 + k] - colors[from + k]) * f);
        }
      }
    }

    const nodes = new Float32Array(NODES * 2);
    const sides = new Float32Array(NODES * 2);
    const tapers = new Float32Array(NODES * 2);
    const indices = [];
    for (let i = 0; i < NODES; i += 1) {
      nodes.fill(i, i * 2, i * 2 + 2);
      sides.set([-1, 1], i * 2);
      tapers.fill(0.12 + 0.88 * Math.sin((i / (NODES - 1)) * Math.PI) ** 0.6, i * 2, i * 2 + 2);
      const a = i * 2;
      if (i < NODES - 1) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }

    const { geometry, uniforms } = this;
    geometry.setAttribute("aNode", new THREE.BufferAttribute(nodes, 1));
    geometry.setAttribute("aSide", new THREE.BufferAttribute(sides, 1));
    geometry.setAttribute("aTaper", new THREE.BufferAttribute(tapers, 1));
    geometry.setAttribute("aLatent", new THREE.InstancedBufferAttribute(latent, 3));
    geometry.setAttribute("aCanon", new THREE.InstancedBufferAttribute(canon, 3));
    geometry.setAttribute("aMeta", new THREE.InstancedBufferAttribute(aMeta, 3));
    geometry.setIndex(indices);
    geometry.instanceCount = count;
    uniforms.uCurve.value = dataTexture(curves, width, height, THREE.HalfFloatType);
    uniforms.uPigment.value = dataTexture(pigments, width, height, THREE.UnsignedByteType);
    uniforms.uPigment.value.colorSpace = THREE.SRGBColorSpace;

    this.archive = archive;
    this.count = count;
    this.seeds = seeds;
  }

  anchorOf(work, morph, target) {
    const seed = this.seeds[work];
    const t = smoothstep(clamp(morph * 1.25 - seed * 0.25));
    const { latent, canon } = this.archive;
    const i = work * 3;
    return target.set(
      canon[i] + (latent[i] - canon[i]) * t,
      canon[i + 1] + (latent[i + 1] - canon[i + 1]) * t,
      canon[i + 2] + (latent[i + 2] - canon[i + 2]) * t
    );
  }

  setHover(work) {
    this.uniforms.uHover.value = work ?? -1;
  }

  setEra(window) {
    if (window) this.uniforms.uYearWindow.value.set(window[0], window[1]);
    this.uniforms.uYearFade.value = window ? 1 : 0;
  }

  setPlayhead(value) {
    this.uniforms.uPlayhead.value = value;
  }

  dispose() {
    this.uniforms.uCurve.value?.dispose();
    this.uniforms.uPigment.value?.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

function dataTexture(data, width, height, type) {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type);
  texture.needsUpdate = true;
  return texture;
}

function smoothCurve(src, tmp, count, passes) {
  for (let pass = 0; pass < passes; pass += 1) {
    for (let s = 0; s < count; s += 1) {
      const prev = Math.max(0, s - 1) * 3;
      const curr = s * 3;
      const next = Math.min(count - 1, s + 1) * 3;
      for (let axis = 0; axis < 3; axis += 1) {
        tmp[curr + axis] = src[prev + axis] * 0.25 + src[curr + axis] * 0.5 + src[next + axis] * 0.25;
      }
    }
    src.set(tmp);
  }
}

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function fract(value) {
  return value - Math.floor(value);
}

function clamp(value) {
  return Math.min(1, Math.max(0, value));
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}
