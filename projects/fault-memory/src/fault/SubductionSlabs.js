import * as THREE from "three";
import { slabFragmentShader, slabVertexShader } from "./shaders.js";

// Renders the offline-sculpted Houdini Wadati–Benioff subduction curtain meshes nestled
// inside the crystal shards. Adds monumental geological silhouette at ~5k triangles.
export class SubductionSlabs {
  constructor() {
    this.geometry = new THREE.BufferGeometry();
    const defaultWaves = Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, 0));
    this.material = new THREE.ShaderMaterial({
      vertexShader: slabVertexShader,
      fragmentShader: slabFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uTremor: { value: 0 },
        uOpacity: { value: 1 },
        uDepthMin: { value: 0 },
        uWaves: { value: defaultWaves },
        uPaper: { value: 0 },
      },
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
  }

  load(catalog) {
    const { slabs, megathrusts } = catalog.meta;
    if (!slabs?.positions?.length || !slabs?.indices?.length) return;

    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute(slabs.positions, 3));
    this.geometry.setAttribute("aDepth", new THREE.Float32BufferAttribute(slabs.depths, 1));
    this.geometry.setIndex(slabs.indices);
    this.geometry.computeVertexNormals();

    const waves = this.uniforms.uWaves.value;
    for (let i = 0; i < 6; i += 1) {
      const e = megathrusts?.[i];
      if (e?.pos) waves[i].set(e.pos[0], e.pos[1], e.pos[2]);
    }
  }

  setDepthMin(depthKm) {
    this.uniforms.uDepthMin.value = depthKm || 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
