import * as THREE from "three";
import { fragmentShader, vertexShader } from "./shaders.js";

const PER_ROW = 640; // cells of colour in each row of the pigment texture

export class DreamField {
  constructor() {
    this.geometry = new THREE.InstancedBufferGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { GRID: 4, PER_ROW },
      blending: THREE.NoBlending,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uDream: { value: 0 },
        uTile: { value: 0.17 },
        uPointSize: { value: 3.4 },
        uPixelRatio: { value: 1 },
        uViewScale: { value: 1 },
        uHover: { value: -1 },
        uHasHover: { value: 0 },
        uYearWindow: { value: new THREE.Vector2(-9999, 9999) },
        uYearFade: { value: 0 },
        uIntensity: { value: 1.16 },
        uChroma: { value: 1.8 },
        uCameraZ: { value: 92 },
        uDepthFloor: { value: 0.32 },
        uPigment: { value: null },
        uRight: { value: new THREE.Vector3(1, 0, 0) },
        uUp: { value: new THREE.Vector3(0, 1, 0) },
      },
    });
    this.object = new THREE.Points(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
    this.seeds = new Float32Array(0);
    this.count = 0;
  }

  // Places are stored once per work, and the cells of colour in a texture.
  load(archive) {
    const { count, grid, cells, latent, helix, colors, years } = archive;
    const { geometry, material, uniforms } = this;
    const aMeta = new Float32Array(count * 2);
    const seeds = new Float32Array(count);
    for (let work = 0; work < count; work += 1) {
      const seed = fract(Math.sin(work * 12.9898 + 78.233) * 43758.5453);
      seeds[work] = seed;
      aMeta.set([years[work], seed], work * 2);
    }

    const height = Math.ceil((count * cells) / PER_ROW);
    const pigment = new Uint8Array(PER_ROW * height * 4);
    for (let i = 0; i < count * cells; i += 1) {
      pigment[i * 4] = colors[i * 3];
      pigment[i * 4 + 1] = colors[i * 3 + 1];
      pigment[i * 4 + 2] = colors[i * 3 + 2];
    }
    const texture = new THREE.DataTexture(pigment, PER_ROW, height);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    uniforms.uPigment.value = texture;

    material.defines.GRID = grid;
    geometry.setAttribute("position", new THREE.BufferAttribute(latent, 3));
    geometry.setAttribute("aHelix", new THREE.BufferAttribute(helix, 3));
    geometry.setAttribute("aMeta", new THREE.BufferAttribute(aMeta, 2));
    geometry.instanceCount = cells;
    this.archive = archive;
    this.count = count;
    this.seeds = seeds;
  }

  // CPU mirror of the shader's anchor blend, used for hover picking.
  anchorOf(work, morph, target) {
    const seed = this.seeds[work];
    const t = smoothstep(clamp(morph * 1.25 - seed * 0.25));
    const { latent, helix } = this.archive;
    const i = work * 3;
    return target.set(
      helix[i] + (latent[i] - helix[i]) * t,
      helix[i + 1] + (latent[i + 1] - helix[i + 1]) * t,
      helix[i + 2] + (latent[i + 2] - helix[i + 2]) * t
    );
  }

  setHover(work) {
    this.uniforms.uHover.value = work ?? -1;
  }

  setEra(window) {
    if (window) this.uniforms.uYearWindow.value.set(window[0], window[1]);
    this.uniforms.uYearFade.value = window ? 1 : 0;
  }

  dispose() {
    this.uniforms.uPigment.value?.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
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
