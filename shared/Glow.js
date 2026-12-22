import { AdditiveBlending, HalfFloatType, NoBlending, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const LEVELS = 5; // the first a quarter of the picture's size, each next half of that, so wide light costs little

// A `packed` scene keeps its light in eight bits a channel, as the square root of half of it. That is a
// quarter of the work of a float picture, fine in the darks, and leaves room for light twice as bright as
// white. Its materials write packLight(), and its background goes through packColor().
export const packLight = /* glsl */ `
vec3 packLight(vec3 light) { return sqrt(light * 0.5); }
`;

export function packColor(color) {
  return color.setRGB(Math.sqrt(color.r / 2), Math.sqrt(color.g / 2), Math.sqrt(color.b / 2));
}

const unpackLight = /* glsl */ `
vec3 unpackLight(vec3 kept) {
#ifdef PACKED
  return kept * kept * 2.0;
#else
  return kept;
#endif
}
`;

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Keeps what is brighter than the threshold. Four taps between pixels cover a block of four by four.
// Weighting each tap by its darkness stops a thread thinner than a pixel from flashing as it moves.
const gatherShader = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
${unpackLight}
vec4 tap(vec2 offset) {
  vec3 c = min(unpackLight(texture2D(uFrom, vUv + offset * uTexel).rgb), vec3(12.0));
  float level = max(c.r, max(c.g, c.b));
  float over = max(level - uThreshold, 0.0);
  c *= over / (over + 0.35) * over / max(level, 1e-4);
  return vec4(c, 1.0) / (1.0 + level);
}

void main() {
  vec4 sum = tap(vec2(-1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0));
  gl_FragColor = vec4(sum.rgb / sum.a, 1.0);
}
`;

const shrinkShader = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  gl_FragColor = 0.25 * (
    texture2D(uFrom, vUv + vec2(-1.0, -1.0) * uTexel) + texture2D(uFrom, vUv + vec2(1.0, -1.0) * uTexel) +
    texture2D(uFrom, vUv + vec2(-1.0, 1.0) * uTexel) + texture2D(uFrom, vUv + vec2(1.0, 1.0) * uTexel));
}
`;

const spreadShader = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uReach;
varying vec2 vUv;
void main() {
  vec4 d = uTexel.xyxy * vec4(1.0, 1.0, -1.0, 0.0);
  vec3 sum = texture2D(uFrom, vUv).rgb * 4.0;
  sum += (texture2D(uFrom, vUv - d.xw).rgb + texture2D(uFrom, vUv + d.xw).rgb +
    texture2D(uFrom, vUv - d.wy).rgb + texture2D(uFrom, vUv + d.wy).rgb) * 2.0;
  sum += texture2D(uFrom, vUv - d.xy).rgb + texture2D(uFrom, vUv + d.xy).rgb +
    texture2D(uFrom, vUv - d.zy).rgb + texture2D(uFrom, vUv + d.zy).rgb;
  gl_FragColor = vec4(sum / 16.0 * uReach, 1.0);
}
`;

// Noise of less than one step of grey hides the rings a soft glow leaves on an 8 bit screen.
const finishShader = /* glsl */ `
uniform sampler2D uPicture;
uniform sampler2D uSpill;
uniform float uStrength;
uniform bool uPlain;
varying vec2 vUv;
${unpackLight}
float noise(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec3 color = texelFetch(uPicture, ivec2(gl_FragCoord.xy), 0).rgb;
  if (uPlain) {
    gl_FragColor = vec4(color, 1.0);
    return;
  }
  gl_FragColor = vec4(unpackLight(color) + texture2D(uSpill, vUv).rgb * uStrength, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (noise(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;

// Draws a scene and lets its brightest parts spill soft light around them, then finishes the picture for
// the screen. `samples` smooths edges.
export class Glow {
  constructor({ renderer, scene, camera, strength = 0.5, threshold = 0.6, reach = 0.75, samples = 0, packed = false }) {
    Object.assign(this, { renderer, scene, camera });
    this.picture = new WebGLRenderTarget(1, 1, { type: packed ? UnsignedByteType : HalfFloatType, samples });
    this.levels = Array.from({ length: LEVELS }, () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
    this.gather = pass(gatherShader, { uThreshold: threshold });
    this.shrink = pass(shrinkShader);
    this.spread = pass(spreadShader, { uReach: reach }, AdditiveBlending);
    this.finish = pass(finishShader, { uPicture: this.picture.texture, uSpill: this.levels[0].texture, uStrength: strength, uPlain: false });
    this.finish.material.toneMapped = true;
    if (packed) for (const quad of [this.gather, this.finish]) quad.material.defines.PACKED = "";
  }

  // Plain shows a packed scene as it is, for one that already writes the colours of the screen.
  setPlain(on) {
    this.finish.material.uniforms.uPlain.value = on;
  }

  setSize(width, height) {
    this.picture.setSize(width, height);
    this.levels.forEach((level, i) => {
      level.setSize(Math.max(1, Math.round(width / 2 ** (i + 2))), Math.max(1, Math.round(height / 2 ** (i + 2))));
    });
  }

  render() {
    const { renderer, picture, levels } = this;
    renderer.setRenderTarget(picture);
    renderer.render(this.scene, this.camera);

    const { autoClear } = renderer;
    renderer.autoClear = false;
    if (!this.finish.material.uniforms.uPlain.value) {
      levels.forEach((level, i) => this.pour(i ? this.shrink : this.gather, i ? levels[i - 1] : picture, level));
      for (let i = levels.length - 1; i > 0; i -= 1) this.pour(this.spread, levels[i], levels[i - 1]);
    }
    renderer.setRenderTarget(null);
    this.finish.render(renderer);
    renderer.autoClear = autoClear;
  }

  pour(quad, from, to) {
    const { uFrom, uTexel } = quad.material.uniforms;
    uFrom.value = from.texture;
    uTexel.value.set(1 / from.width, 1 / from.height);
    this.renderer.setRenderTarget(to);
    quad.render(this.renderer);
  }

  dispose() {
    this.picture.dispose();
    for (const level of this.levels) level.dispose();
    for (const quad of [this.gather, this.shrink, this.spread, this.finish]) {
      quad.material.dispose();
      quad.dispose();
    }
  }
}

function pass(fragmentShader, values = {}, blending = NoBlending) {
  const uniforms = { uFrom: { value: null }, uTexel: { value: new Vector2() } };
  for (const [name, value] of Object.entries(values)) uniforms[name] = { value };
  return new FullScreenQuad(
    new ShaderMaterial({ vertexShader, fragmentShader, uniforms, blending, depthTest: false, depthWrite: false, toneMapped: false })
  );
}
