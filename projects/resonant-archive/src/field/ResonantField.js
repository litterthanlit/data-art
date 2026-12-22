import * as THREE from "three";
import { GRAINS, powderOf } from "../score/powder.js";
import { grainShader, NODES, PER_ROW, REACH, tuneShader } from "./shaders.js";
import { SUN, Threads } from "./Threads.js";

const MOST_GRAINS = 720; // on each thread
const DRAWING = 0.9; // seconds a recalled score takes to draw its tune
const COIL_RISE = 54 / (5.5 * Math.PI * 2); // the Canon climbs 54 units in five and a half turns

export class ResonantField {
  constructor() {
    const named = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]));
    this.uniforms = named({
      uTime: 0,
      uMorph: 0,
      uOvertone: 0,
      uCurveScale: 2.3,
      uCoilRise: COIL_RISE,
      uHasHover: 0,
      uWork: 0,
      uDrawn: 0,
      uYearWindow: new THREE.Vector2(-9999, 9999),
      uYearFade: 0,
      uGrain: 0,
      uPixels: 1,
      uNudge: new THREE.Vector2(),
      uSun: SUN,
      uCameraZ: 106,
      uPlayhead: -1,
      uCurve: null,
      uPigment: null,
      uLatent: null,
      uCanon: null,
      uPlaces: null,
      uFaces: null,
    });
    this.geometry = new THREE.InstancedBufferGeometry();
    this.material = new THREE.ShaderMaterial({
      ...grainShader,
      defines: { NODES, PER_ROW, REACH: REACH.toFixed(1) },
      blending: THREE.NoBlending,
      uniforms: this.uniforms,
    });
    this.object = new THREE.Points(this.geometry, this.material);
    this.object.frustumCulled = false;

    this.tune = new THREE.Points(
      new THREE.BufferGeometry()
        .setAttribute("aSpot", new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3))
        .setAttribute("aDrift", new THREE.BufferAttribute(new Float32Array(GRAINS * 4), 4)),
      new THREE.ShaderMaterial({ ...tuneShader, defines: this.material.defines, blending: THREE.NoBlending, uniforms: this.uniforms })
    );
    this.tune.geometry.setDrawRange(0, GRAINS);
    this.tune.frustumCulled = false;
    this.tune.visible = false;
    this.object.add(this.tune);
    this.recalled = null;
    this.drawn = 0;
    this.threads = null;
    this.seeds = new Float32Array(0);
    this.count = 0;
    this.archive = null;
  }

  // Places are stored once per work, and the nodes' curves and colours in two textures.
  load(archive) {
    const { count, segments, latent, canon, curve, colors, years, voices } = archive;
    const width = NODES * PER_ROW;
    const height = Math.ceil(count / PER_ROW);
    const curves = new Uint16Array(width * height * 4);
    const pigments = new Uint8Array(width * height * 4);
    const homes = new Float32Array(PER_ROW * height * 4);
    const coils = new Float32Array(PER_ROW * height * 4);
    const aMeta = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const ctrl = new Float32Array(segments * 3);
    const smooth = new Float32Array(segments * 3);

    for (let work = 0; work < count; work += 1) {
      const seed = fract(Math.sin(work * 12.9898 + 78.233) * 43758.5453);
      seeds[work] = seed;
      aMeta.set([years[work], voices[work], seed], work * 3);
      homes.set([...latent.subarray(work * 3, work * 3 + 3), seed], work * 4);
      coils.set([...canon.subarray(work * 3, work * 3 + 3), voices[work]], work * 4);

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

    const dice = new Float32Array(MOST_GRAINS * 4);
    for (let i = 0; i < dice.length; i += 1) dice[i] = fract(Math.sin(i * 12.9898 + 4.137) * 43758.5453);

    const { geometry, uniforms } = this;
    geometry.setAttribute("aDice", new THREE.BufferAttribute(dice, 4));
    geometry.setAttribute("aMeta", new THREE.InstancedBufferAttribute(aMeta, 3));
    geometry.instanceCount = count;
    uniforms.uCurve.value = dataTexture(curves, width, height, THREE.HalfFloatType);
    uniforms.uPigment.value = dataTexture(pigments, width, height, THREE.UnsignedByteType);
    uniforms.uPigment.value.colorSpace = THREE.SRGBColorSpace;
    uniforms.uLatent.value = dataTexture(homes, PER_ROW, height, THREE.FloatType);
    uniforms.uCanon.value = dataTexture(coils, PER_ROW, height, THREE.FloatType);
    this.threads?.dispose();
    this.threads = new Threads(count, uniforms);

    this.archive = archive;
    this.count = count;
    this.seeds = seeds;
  }

  // Works out this frame's threads and their light. Call it before drawing.
  trace(renderer) {
    this.threads?.trace(renderer, this.object.matrixWorld);
  }

  // Fewer grains are larger, so a thread keeps its body. `near` falls from 1 as you come close, where grains that
  // grew as fast as the picture would turn from dust into beads.
  setGrains(count, near) {
    const grains = Math.min(MOST_GRAINS, count);
    this.geometry.setDrawRange(0, Math.round(grains));
    this.uniforms.uGrain.value = 0.038 * (240 / grains) ** 0.35 * near ** 0.62;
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

  // Each newly recalled score starts from its thread.
  setHover(work) {
    if (work === this.recalled) return;
    this.recalled = work;
    this.tune.visible = work !== null;
    if (work === null) return;
    const { spots, drifts } = powderOf(this.archive, work);
    const { aSpot, aDrift } = this.tune.geometry.attributes;
    aSpot.copyArray(spots).needsUpdate = true;
    aDrift.copyArray(drifts).needsUpdate = true;
    this.uniforms.uWork.value = work;
    this.drawn = 0;
  }

  // `focus` falls to 0 as the score is let go, and the tune returns to its thread.
  drawTune(delta, focus) {
    this.drawn = Math.min(1, this.drawn + delta / DRAWING);
    this.uniforms.uDrawn.value = this.drawn * focus;
  }

  setEra(window) {
    if (window) this.uniforms.uYearWindow.value.set(window[0], window[1]);
    this.uniforms.uYearFade.value = window ? 1 : 0;
  }

  setPlayhead(value) {
    this.uniforms.uPlayhead.value = value;
  }

  dispose() {
    for (const name of ["uCurve", "uPigment", "uLatent", "uCanon"]) this.uniforms[name].value?.dispose();
    this.threads?.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.tune.geometry.dispose();
    this.tune.material.dispose();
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
