import * as THREE from "three";
import { createShardGeometry } from "./shardGeometry.js";
import { shardFragmentShader, shardVertexShader } from "./shaders.js";

export class FaultField {
  constructor(waves) {
    this.geometry = createShardGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader: shardVertexShader,
      fragmentShader: shardFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uDepthMin: { value: 0 },
        uHover: { value: -1 },
        uHoverFamily: { value: -1 },
        uHasHover: { value: 0 },
        uCameraZ: { value: 94 },
        ...waves.uniforms,
        uPaper: { value: 0 },
        uSheet: { value: new THREE.Color() },
      },
    });

    this.object = new THREE.Mesh(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
    this.seeds = new Float32Array(0);
    this.count = 0;
    this.catalog = null;
  }

  load(catalog) {
    const { count, mantle, mechanics, normals, tangents, depths, mags, families } = catalog;
    const aNormal = new Int8Array(count * 4);
    const aTangent = new Int8Array(count * 4);
    const aProps = new Float32Array(count * 4);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const seed = fract(Math.sin(i * 12.9898 + 78.233) * 43758.5453);
      seeds[i] = seed;

      aNormal.set(normals.subarray(i * 3, i * 3 + 3), i * 4);
      aTangent.set(tangents.subarray(i * 3, i * 3 + 3), i * 4);
      aProps.set([depths[i], mags[i], families[i], seed], i * 4);
    }

    this.count = count;
    this.geometry.instanceCount = count;
    this.geometry.setAttribute("aMantle", new THREE.InstancedBufferAttribute(mantle, 3));
    this.geometry.setAttribute("aMechanics", new THREE.InstancedBufferAttribute(mechanics, 3));
    this.geometry.setAttribute("aSlabNormal", new THREE.InstancedBufferAttribute(aNormal, 4, true));
    this.geometry.setAttribute("aSlabTangent", new THREE.InstancedBufferAttribute(aTangent, 4, true));
    this.geometry.setAttribute("aProps", new THREE.InstancedBufferAttribute(aProps, 4));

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
    this.uniforms.uHover.value = index ?? -1;
    this.uniforms.uHoverFamily.value = index === null ? -1 : this.catalog.families[index];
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
