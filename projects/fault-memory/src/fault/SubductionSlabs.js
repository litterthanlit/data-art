import * as THREE from "three";
import { slabFragmentShader, slabVertexShader } from "./shaders.js";

// Renders the offline-sculpted Houdini Wadati–Benioff subduction curtain meshes nestled
// inside the crystal shards. Adds monumental geological silhouette at ~5k triangles.
export class SubductionSlabs {
  constructor(waves) {
    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader: slabVertexShader,
      fragmentShader: slabFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uOpacity: { value: 1 },
        uDepthMin: { value: 0 },
        ...waves.uniforms,
        uPaper: { value: 0 },
      },
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
  }

  load(catalog) {
    const { slabs } = catalog.meta;
    if (!slabs?.positions?.length || !slabs?.indices?.length) return;

    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute(slabs.positions, 3));
    this.geometry.setAttribute("aDepth", new THREE.Float32BufferAttribute(slabs.depths, 1));
    this.geometry.setIndex(slabs.indices);
    this.geometry.computeVertexNormals();
  }

  setDepthMin(depthKm) {
    this.uniforms.uDepthMin.value = depthKm || 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
