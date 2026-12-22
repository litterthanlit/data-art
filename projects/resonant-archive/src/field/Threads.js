import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { NODES, PER_ROW, REACH, placeShader, shadeShader } from "./shaders.js";

const SHADE_SIZE = 512;
const SETTLE = 0.2;
const SUN = new THREE.Vector3(-0.42, 0.8, 0.43).normalize();
const SUN_X = new THREE.Vector3(0, 1, 0).cross(SUN).normalize();
const SUN_Y = SUN.clone().cross(SUN_X);

// Where every thread runs, worked out once a frame. `places` holds one texel per node: its place, the way
// its sheet faces and how much sun it gets. `shade` is the scene's depth as the sun sees it. Each frame reads
// the shade and the light of the frame before, so there are two sets of `places` that take turns.
export class Threads {
  constructor(count, uniforms) {
    this.uniforms = uniforms;
    this.places = new THREE.WebGLRenderTarget(NODES * PER_ROW, Math.ceil(count / PER_ROW), {
      count: 2, // place, face
      // Whole numbers, because every WebGL 2 browser can draw them and some phones cannot draw floats.
      format: THREE.RGBAIntegerFormat,
      type: THREE.UnsignedShortType,
      internalFormat: "RGBA16UI",
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: false,
    });
    this.before = this.places.clone();
    this.shade = new THREE.WebGLRenderTarget(SHADE_SIZE, SHADE_SIZE, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(SHADE_SIZE, SHADE_SIZE, THREE.UnsignedIntType),
    });
    this.shade.depthTexture.minFilter = THREE.NearestFilter;
    this.shade.depthTexture.magFilter = THREE.NearestFilter;

    this.recall = { uBefore: { value: null }, uSettle: { value: 1 } };
    this.toSun = new THREE.Matrix3();
    this.litBy = new THREE.Matrix3(); // toSun when the shade was drawn
    const defines = { NODES, PER_ROW, REACH: REACH.toFixed(1), SHADE_SIZE };

    this.place = new FullScreenQuad(
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: placeShader,
        defines,
        uniforms: {
          ...uniforms,
          ...this.recall,
          uShade: { value: this.shade.depthTexture },
          uLitBy: { value: this.litBy },
        },
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      })
    );

    const nodes = new THREE.InstancedBufferGeometry();
    nodes.setAttribute("aNode", new THREE.Float32BufferAttribute([...Array(NODES).keys()], 1));
    nodes.setIndex(Array.from({ length: NODES - 1 }, (_, i) => [i, i + 1]).flat());
    nodes.instanceCount = count;
    this.lines = new THREE.LineSegments(
      nodes,
      new THREE.ShaderMaterial({
        ...shadeShader,
        defines,
        uniforms: { uPlaces: uniforms.uPlaces, uToSun: { value: this.toSun } },
        blending: THREE.NoBlending,
      })
    );
    this.lines.frustumCulled = false;
    this.camera = new THREE.Camera();
    this.lit = false;
  }

  // `turn` is how the sculpture is turned toward the viewer. The sun stays where it is.
  trace(renderer, turn) {
    const { autoClear } = renderer;
    const e = turn.elements;
    const across = (v, i) => v.x * e[i] + v.y * e[i + 1] + v.z * e[i + 2];
    this.toSun.set(...[SUN_X, SUN_Y, SUN].flatMap((axis) => [across(axis, 0), across(axis, 4), across(axis, 8)]));
    // A target exists for the graphics card only once it has been set, and the first frame reads them all.
    if (!this.lit) for (const target of [this.places, this.before, this.shade]) renderer.setRenderTarget(target);
    // It has no shade yet either, so it goes round twice.
    for (let round = this.lit ? 1 : 0; round < 2; round += 1) {
      [this.places, this.before] = [this.before, this.places];
      this.recall.uBefore.value = this.before.textures[1];
      this.recall.uSettle.value = this.lit ? SETTLE : 1;
      [this.uniforms.uPlaces.value, this.uniforms.uFaces.value] = this.places.textures;
      renderer.autoClear = false;
      renderer.setRenderTarget(this.places);
      this.place.render(renderer);
      renderer.autoClear = true;
      renderer.setRenderTarget(this.shade);
      renderer.render(this.lines, this.camera);
      this.litBy.copy(this.toSun);
    }
    this.lit = true;
    renderer.setRenderTarget(null);
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.places.dispose();
    this.before.dispose();
    this.shade.dispose();
    this.place.material.dispose();
    this.place.dispose();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}

export { SUN };
