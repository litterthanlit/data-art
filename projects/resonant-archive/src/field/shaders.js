import { flow } from "../../../../shared/flow.js";

export const NODES = 21; // points along each thread, upsampled from its 16 segments
export const PER_ROW = 53; // threads in each row of the node textures
export const REACH = 110; // no thread gets further than this from the centre
const SHADE_REACH = 74; // half the width the sun looks at

// Every score is one thread. In the Canon it bends along the coil, and as the works gather and loosen it
// follows a current through its place instead, longer and longer, until the Overtone is all sweeping bands.
export const placeShader = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location = 0) out highp uvec4 oPlace;
layout(location = 1) out highp uvec4 oFace; // the way the sheet faces, and how much sun it gets
uniform float uTime;
uniform float uMorph;       // 0 = Canon helix, 1 = Harmonic latent cloud
uniform float uOvertone;    // 0 = anchored threads, 1 = long bands in the current
uniform float uCurveScale;  // size of the score's own curve
uniform float uCoilRise;    // height the coil climbs per radian
uniform float uHover;       // hovered or held work index, -1 for none
uniform float uHasHover;    // eases 0 to 1 while a work is recalled
uniform sampler2D uCurve;   // one texel per node: the score's path through the Spiral Array
uniform sampler2D uLatent;  // one texel per work: its place, seed
uniform sampler2D uCanon;   // its place on the coil, voices
uniform sampler2D uShade;
uniform highp usampler2D uBefore; // the faces of the frame before
uniform float uSettle;            // how far the light moves in one frame, 1 = at once
uniform mat3 uLitBy;

const float PI = 3.14159265;

${flow}

uvec3 pack3(vec3 v) { return uvec3(clamp(v * 0.5 + 0.5, 0.0, 1.0) * 65535.0 + 0.5); }

// Sunlight fades with how far a place lies under the first thread it meets, which keeps the shade soft.
float sun(vec3 p, float turn) {
  vec3 at = uLitBy * p;
  vec2 texel = (at.xy / ${SHADE_REACH.toFixed(1)} * 0.5 + 0.5) * float(SHADE_SIZE);
  float under = REACH - at.z;
  float sum = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = (float(i) + turn) * 2.39996;
    vec2 near = texel + vec2(cos(a), sin(a)) * sqrt(float(i) + 0.5) * 0.76 * float(SHADE_SIZE) / ${(SHADE_REACH * 2).toFixed(1)};
    float first = texelFetch(uShade, clamp(ivec2(near), ivec2(0), ivec2(SHADE_SIZE - 1)), 0).r * 2.0 * REACH;
    sum += exp(-max(0.0, under - first - 0.7) * 0.13);
  }
  return sum / 5.0;
}

void main() {
  ivec2 texel = ivec2(gl_FragCoord.xy);
  int node = texel.x % NODES;
  ivec2 cell = ivec2(texel.x / NODES, texel.y);
  vec4 latent = texelFetch(uLatent, cell, 0);
  vec4 canon = texelFetch(uCanon, cell, 0);
  float along = float(node) / float(NODES - 1);
  float reach = along - 0.5;
  float seed = latent.w;
  float voices = canon.w;
  float odd = fract(seed * 57.31);
  float held = step(abs(float(cell.y * PER_ROW + cell.x) - uHover), 0.5) * uHasHover;
  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - seed * 0.25, 0.0, 1.0));

  // Along the coil.
  float radius = length(canon.xz);
  float turn = reach * (8.0 + 22.0 * odd * odd) / radius;
  float c = cos(turn), s = sin(turn);
  vec3 coil = vec3(canon.x * c - canon.z * s, canon.y + turn * uCoilRise, canon.x * s + canon.z * c);

  // Along the current: five strides from the work's place, up or down stream.
  float strand = mix(7.0 + 9.0 * odd, 30.0 + 32.0 * odd * odd, uOvertone);
  vec3 current = latent.xyz + (vec3(odd, seed, fract(seed * 91.7)) - 0.5) * (1.0 + 4.0 * uOvertone);
  if (morph > 0.001) {
    vec3 way = vec3(0.0);
    float stride = reach * strand / 5.0;
    for (int i = 0; i < 5; i++) {
      way = flow(current + way * stride * 0.35, uTime);
      current += way * stride;
    }
  }
  vec3 p = mix(coil, current, morph);

  // Chips lie flat on the body their threads make together: round the coil, or round the whole.
  vec3 face = normalize(mix(vec3(canon.x, 8.0, canon.z), p + vec3(0.0, 6.0, 0.0), morph) + 1e-3);

  // Between the two shapes the threads lift and arc.
  float transit = sin(morph * PI);
  if (transit > 0.002) p += flow(p * 1.4 + vec3(seed * 24.0, 0.0, seed * 13.0), uTime * 2.0) * transit * 6.5;

  // The score's own path sways the thread, and a standing wave plucks it.
  p += texelFetch(uCurve, texel, 0).xyz * uCurveScale * (1.0 + held * 0.72 + uOvertone * 0.4);
  float modes = PI * (2.0 + floor(mod(voices + seed * 3.0, 3.0)));
  float swing = cos(uTime * (1.2 + seed * 1.4) + seed * 37.0) * mix(0.1, 0.9, uOvertone);
  p += normalize(vec3(sin(seed * 19.3), 1.0, cos(seed * 27.1))) * swing * sin(along * modes);

  // Quiet breathing of the concert hall.
  float breath = uTime * 0.45 + seed * 25.0;
  p += vec3(sin(p.y * 0.06 + breath), cos(p.z * 0.06 + breath * 0.85), sin(p.x * 0.06 - breath * 0.7)) * 0.3;

  oPlace = uvec4(pack3(p / REACH), 0u);
  // Light settles over a few frames, or chips would blink as thin threads cross the sun.
  float lit = mix(float(texelFetch(uBefore, texel, 0).w), sun(p, seed) * 65535.0, uSettle);
  oFace = uvec4(pack3(face), uint(lit + 0.5));
}
`;

const readNodes = /* glsl */ `
uniform highp usampler2D uPlaces;
ivec2 texelOf(int node) {
  return ivec2(node + (gl_InstanceID % PER_ROW) * NODES, gl_InstanceID / PER_ROW);
}
vec3 placeOf(int node) {
  return (vec3(texelFetch(uPlaces, texelOf(node), 0).xyz) / 32767.5 - 1.0) * REACH;
}
`;

export const shadeShader = {
  vertexShader: /* glsl */ `
uniform mat3 uToSun;
attribute float aNode;
${readNodes}
void main() {
  vec3 at = uToSun * placeOf(int(aNode));
  gl_Position = vec4(at.xy / ${SHADE_REACH.toFixed(1)}, -at.z / REACH, 1.0);
}
`,
  fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
};

// A thread is a band of matte chips, one to each of its chords. As the threads stretch into the Overtone each
// chip splits in two, so the band stays whole. Light falls on a chip as a whole, so all of
// it is worked out here and the pixels only fill in.
export const chipShader = {
  vertexShader: /* glsl */ `
uniform highp usampler2D uFaces;
uniform sampler2D uPigment;  // one texel per node: the colour of its harmony
uniform vec3 uSun;
uniform vec2 uChipSize;      // half its length and half its width in world units
uniform float uSplit;        // 0 = one chip to a chord, 1 = two
uniform float uTime;
uniform float uHover;
uniform float uHasHover;
uniform vec2 uYearWindow;    // visible year range
uniform float uYearFade;     // 0 = show all eras
uniform float uViewScale;    // viewport height / 900
uniform float uChroma;
uniform float uIntensity;
uniform float uCameraZ;
uniform float uDepthFloor;
uniform float uPlayhead;     // -1 when silent, 0..1 along the held thread while it plays

attribute vec2 aCorner;
attribute vec4 aChip;        // its number along the thread, and three dice
attribute vec3 aMeta;        // year, voices, seed

flat varying vec3 vColor;

${readNodes}

// Khronos PBR Neutral, then sRGB: what the renderer would do for each pixel.
vec3 toScreen(vec3 c) {
  float low = min(c.r, min(c.g, c.b));
  c -= low < 0.08 ? low - 6.25 * low * low : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.76) {
    float eased = 1.0 - 0.0576 / (peak - 0.52);
    c = mix(c * eased / peak, vec3(eased), 1.0 - 1.0 / (0.15 * (peak - eased) + 1.0));
  }
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  float year = aMeta.x;
  float voices = clamp(aMeta.y, 1.0, 6.0);
  float seed = aMeta.z;
  vec3 dice = fract(aChip.yzw + seed * vec3(113.1, 57.3, 191.7));
  float isHover = step(abs(float(gl_InstanceID) - uHover), 0.5);
  float held = isHover * uHasHover;

  float half2 = mod(aChip.x, 2.0);
  float share = 2.0 - uSplit;  // how much of its chord a chip covers
  float grown = mix(1.0, uSplit, half2);
  float slot = mix(aChip.x - half2 + 1.0, aChip.x + 0.5, uSplit);
  float along = (slot + (dice.x - 0.5) * 0.96 * share) / float(CHIPS);
  float at = along * float(NODES - 1);
  int node = min(int(at), NODES - 2);
  at -= float(node);
  vec3 from = placeOf(node), to = placeOf(node + 1);
  vec4 face = mix(vec4(texelFetch(uFaces, texelOf(node), 0)), vec4(texelFetch(uFaces, texelOf(node + 1), 0)), at) / 65535.0;

  vec4 mv = modelViewMatrix * vec4(mix(from, to, at), 1.0);
  mat3 turn = mat3(modelViewMatrix);
  vec3 way = turn * (to - from);
  vec3 tangent = normalize(way);
  vec3 side = normalize(cross(turn * (face.xyz * 2.0 - 1.0), tangent));
  vec3 normal = cross(tangent, side);

  // A note runs along every thread at its own pace and lifts the chips it passes.
  float gap = (along - (fract(uTime * (0.05 + 0.05 * fract(seed * 57.31)) + seed * 7.0) * 1.6 - 0.3)) * 7.0;
  float note = max(0.0, 1.0 - gap * gap);
  // More voices make a wider band. A recalled score gathers its chips into one line.
  float loose = 1.0 - held;
  mv.xyz += side * (dice.y - 0.5) * (1.3 + voices * 0.3) * loose;
  mv.xyz += normal * ((dice.z - 0.5) * 1.4 * loose + note * 0.55);
  normal = normalize(normal + side * (dice.x - 0.5) * 0.55 + tangent * (dice.z - 0.5) * 0.4);
  side = normalize(cross(normal, tangent));

  float least = -mv.z * 0.00085 / max(0.5, uViewScale);
  vec2 size = uChipSize * sqrt(share);
  float half_ = max(size.x * (0.7 + 0.6 * dice.z), least);
  half_ = mix(half_, length(way) * float(NODES - 1) / float(CHIPS) * 1.05 * share, held);
  float wide = max(size.y * (0.7 + 0.6 * dice.y) * (1.0 + held * 0.5), least);
  vec3 toViewer = -normalize(mv.xyz);
  float depth = mix(1.0, uDepthFloor, smoothstep(uCameraZ - 30.0, uCameraZ + 36.0, -mv.z));
  mv.xyz += (tangent * aCorner.x * half_ + side * aCorner.y * wide) * grown;

  float inEra = mix(1.0,
    smoothstep(uYearWindow.x - 18.0, uYearWindow.x, year) * (1.0 - smoothstep(uYearWindow.y, uYearWindow.y + 18.0, year)),
    uYearFade);
  gl_Position = projectionMatrix * mv;
  // Works outside the era fall back as embers, and the recalled work comes to the front.
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.999, (1.0 - inEra) * (1.0 - isHover));
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.999, isHover);

  vec3 color = texelFetch(uPigment, texelOf(node + int(at + 0.5)), 0).rgb;
  color = max(vec3(0.0), mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uChroma)) * (0.74 + 0.5 * dice.z);
  float pulse = uPlayhead < 0.0 ? 0.0 : isHover * exp(-(along - uPlayhead) * (along - uPlayhead) * 90.0);
  color = mix(color, vec3(1.0, 0.96, 0.88), held * (0.28 + pulse * 0.65));

  // Matte: sun on the side that faces it, a little sky everywhere, and nothing that shines.
  vec3 seen = normal * sign(dot(normal, toViewer));
  float key = clamp(dot(seen, uSun) * 0.72 + 0.28, 0.0, 1.0);
  float rim = pow(1.0 - abs(dot(seen, toViewer)), 3.0) * max(0.0, dot(normal, uSun) + 0.35);
  vec3 light = vec3(1.0, 0.965, 0.9) * (key * key * 1.5 + rim * 0.5) * face.w;
  light += vec3(0.8, 0.78, 0.86) * (0.16 + 0.06 * seen.y);
  light = mix(light, vec3(1.0), held);

  float dim = mix(1.0, mix(0.16, 1.1 + pulse, isHover), uHasHover) * mix(0.03, 1.0, inEra) * (1.0 + 0.35 * note);
  vColor = toScreen(color * light * uIntensity * mix(depth, 1.0, held) * dim);
}
`,
  fragmentShader: /* glsl */ `
flat varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
}
`,
};
