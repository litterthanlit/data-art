import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const MEMORY = 0.23; // seconds a frame lingers in a picture that hardly moves

// Mixes every frame with the ones before it, as film does, so fine grain does not flicker. Each frame is drawn
// a fraction of a pixel to one side of the last, which also smooths the edges and costs far less than
// multisampling millions of grains. The memory is only as long as the picture takes to move a pixel, so nothing
// smears when it turns.
export class Steady {
  constructor({ renderer, scene, camera, nudge }) {
    Object.assign(this, { renderer, scene, camera, nudge });
    const options = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.frame = new THREE.WebGLRenderTarget(1, 1, options);
    this.film = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: false });
    this.before = this.film.clone();
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { uFrame: { value: null }, uBefore: { value: null }, uShare: { value: 1 } },
        vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: `
uniform sampler2D uFrame;
uniform sampler2D uBefore;
uniform float uShare;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 color = texelFetch(uFrame, at, 0).rgb;
  vec3 before = texelFetch(uBefore, at, 0).rgb;
  if (uShare < 1.0 && any(greaterThan(abs(color - before), vec3(1.5 / 255.0)))) {
    // The noise is under one step of colour. Without it small changes would round away and leave ghosts.
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uShare * 977.0, vec2(0.06711056, 0.00583715))));
    color = mix(before, color, uShare) + (noise - 0.5) / 255.0;
  }
  gl_FragColor = vec4(color, 1.0);
}
`,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.drawn = 0;
  }

  setSize(width, height) {
    if (this.frame.width === width && this.frame.height === height) return;
    this.frame.setSize(width, height);
    this.film.setSize(width, height);
    this.before.setSize(width, height);
    this.drawn = 0;
  }

  // One frame of film, `seconds` after the last, in which the picture moved `travel` pixels. A still asks for
  // more frames at once, and they are averaged evenly.
  render(seconds, travel, frames = 1) {
    const { renderer, frame } = this;
    const { width, height } = frame;
    if (frames > 1) this.drawn = 0;
    for (let i = 0; i < frames; i += 1) {
      this.drawn += 1;
      this.nudge.set((halton(this.drawn, 2) * 2 - 1) / width, (halton(this.drawn, 3) * 2 - 1) / height);
      renderer.setRenderTarget(frame);
      renderer.render(this.scene, this.camera);
      [this.film, this.before] = [this.before, this.film];
      const share = frames > 1 ? 0 : Math.max(1 - Math.exp(-seconds / MEMORY), travel / (travel + 1));
      this.copy(frame, this.film, Math.max(1 / this.drawn, share));
    }
    this.copy(this.film, null, 1);
  }

  copy(from, to, share) {
    const { renderer, quad } = this;
    const { autoClear } = renderer;
    quad.material.uniforms.uFrame.value = from.texture;
    quad.material.uniforms.uBefore.value = this.before.texture;
    quad.material.uniforms.uShare.value = share;
    renderer.autoClear = false;
    renderer.setRenderTarget(to);
    quad.render(renderer);
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.frame.dispose();
    this.film.dispose();
    this.before.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}

// Points that spread evenly between 0 and 1 however many are taken.
function halton(index, base) {
  let share = 1;
  let sum = 0;
  for (let i = (index % 16) + 1; i > 0; i = Math.floor(i / base)) {
    share /= base;
    sum += share * (i % base);
  }
  return sum;
}
