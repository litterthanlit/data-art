import * as THREE from "three";
import { createShardGeometry } from "./shardGeometry.js";
import { shardFragmentShader, shardVertexShader } from "./shaders.js";

export class FaultField {
  constructor() {
    this.geometry = createShardGeometry();
    const defaultWaves = Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, 0));
    this.material = new THREE.ShaderMaterial({
      vertexShader: shardVertexShader,
      fragmentShader: shardFragmentShader,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uTremor: { value: 0 },
        uDepthMin: { value: 0 },
        uHover: { value: -1 },
        uHoverFamily: { value: -1 },
        uHasHover: { value: 0 },
        uCameraZ: { value: 94 },
        uWaves: { value: defaultWaves },
      },
    });

    this.object = new THREE.Mesh(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
    this.seeds = new Float32Array(0);
    this.catalog = null;
  }

  load(catalog) {
    const { count, mantle, mechanics, normals, tangents, depths, mags, families, meta } = catalog;
    const aNormal = new Float32Array(count * 3);
    const aTangent = new Float32Array(count * 3);
    const aProps = new Float32Array(count * 4);
    const aFamily = new Float32Array(count);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const seed = fract(Math.sin(i * 12.9898 + 78.233) * 43758.5453);
      seeds[i] = seed;

      const i3 = i * 3;
      aNormal[i3] = normals[i3] / 127;
      aNormal[i3 + 1] = normals[i3 + 1] / 127;
      aNormal[i3 + 2] = normals[i3 + 2] / 127;

      aTangent[i3] = tangents[i3] / 127;
      aTangent[i3 + 1] = tangents[i3 + 1] / 127;
      aTangent[i3 + 2] = tangents[i3 + 2] / 127;

      const i4 = i * 4;
      aProps[i4] = depths[i];
      aProps[i4 + 1] = mags[i];
      aProps[i4 + 2] = i;
      aProps[i4 + 3] = seed;

      aFamily[i] = families[i];
    }

    this.geometry.instanceCount = count;
    this.geometry.setAttribute("aMantle", new THREE.InstancedBufferAttribute(mantle, 3));
    this.geometry.setAttribute("aMechanics", new THREE.InstancedBufferAttribute(mechanics, 3));
    this.geometry.setAttribute("aSlabNormal", new THREE.InstancedBufferAttribute(aNormal, 3));
    this.geometry.setAttribute("aSlabTangent", new THREE.InstancedBufferAttribute(aTangent, 3));
    this.geometry.setAttribute("aProps", new THREE.InstancedBufferAttribute(aProps, 4));
    this.geometry.setAttribute("aFamily", new THREE.InstancedBufferAttribute(aFamily, 1));

    const waves = this.uniforms.uWaves.value;
    const emitters = meta.megathrusts || [];
    for (let i = 0; i < 6; i += 1) {
      const e = emitters[i];
      if (e?.pos) waves[i].set(e.pos[0], e.pos[1], e.pos[2]);
    }

    this.catalog = catalog;
    this.seeds = seeds;
  }

  // CPU mirror of the shader's anchor blend, used for hover picking.
  anchorOf(index, morph, target) {
    const seed = this.seeds[index];
    const t = smoothstep(clamp(morph * 1.24 - seed * 0.24));
    const { mantle, mechanics } = this.catalog;
    const i = index * 3;
    return target.set(
      mantle[i] + (mechanics[i] - mantle[i]) * t,
      mantle[i + 1] + (mechanics[i + 1] - mantle[i + 1]) * t,
      mantle[i + 2] + (mechanics[i + 2] - mantle[i + 2]) * t
    );
  }

  setHover(index) {
    if (index === null || index === undefined || !this.catalog) {
      this.uniforms.uHover.value = -1;
      this.uniforms.uHoverFamily.value = -1;
      this.uniforms.uHasHover.value = 0;
      return;
    }
    this.uniforms.uHover.value = index;
    this.uniforms.uHoverFamily.value = this.catalog.families[index];
    this.uniforms.uHasHover.value = 1;
  }

  setDepthMin(depthKm) {
    this.uniforms.uDepthMin.value = depthKm || 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

function fract(v) {
  return v - Math.floor(v);
}

function clamp(v) {
  return Math.min(1, Math.max(0, v));
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}
