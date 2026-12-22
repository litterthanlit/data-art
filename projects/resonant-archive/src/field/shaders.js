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

  // Threads lie flat on the body their threads make together: round the coil, or round the whole.
  vec3 face = normalize(mix(vec3(canon.x, 8.0, canon.z), p + vec3(0.0, 6.0, 0.0), morph) + 1e-3);

  // Between the two shapes the threads lift and arc.
  float transit = sin(morph * PI);
  if (transit > 0.002) p += flow(p * 1.4 + vec3(seed * 24.0, 0.0, seed * 13.0), uTime * 2.0) * transit * 6.5;

  // The score's own path sways the thread, and a standing wave plucks it.
  p += texelFetch(uCurve, texel, 0).xyz * uCurveScale * (1.0 + uOvertone * 0.4);
  float modes = PI * (2.0 + floor(mod(voices + seed * 3.0, 3.0)));
  float swing = cos(uTime * (1.2 + seed * 1.4) + seed * 37.0) * mix(0.1, 0.9, uOvertone);
  p += normalize(vec3(sin(seed * 19.3), 1.0, cos(seed * 27.1))) * swing * sin(along * modes);

  // Quiet breathing of the concert hall.
  float breath = uTime * 0.45 + seed * 25.0;
  p += vec3(sin(p.y * 0.06 + breath), cos(p.z * 0.06 + breath * 0.85), sin(p.x * 0.06 - breath * 0.7)) * 0.3;

  oPlace = uvec4(pack3(p / REACH), 0u);
  // Light settles over a few frames, or powder would blink as thin threads cross the sun.
  float lit = mix(float(texelFetch(uBefore, texel, 0).w), sun(p, seed) * 65535.0, uSettle);
  oFace = uvec4(pack3(face), uint(lit + 0.5));
}
`;

const readNodes = (work) => /* glsl */ `
uniform highp usampler2D uPlaces;
ivec2 texelOf(int node) {
  return ivec2(node + (${work} % PER_ROW) * NODES, ${work} / PER_ROW);
}
vec3 placeOf(int node) {
  return (vec3(texelFetch(uPlaces, texelOf(node), 0).xyz) / 32767.5 - 1.0) * REACH;
}
`;

export const shadeShader = {
  vertexShader: /* glsl */ `
uniform mat3 uToSun;
attribute float aNode;
${readNodes("gl_InstanceID")}
void main() {
  vec3 at = uToSun * placeOf(int(aNode));
  gl_Position = vec4(at.xy / ${SHADE_REACH.toFixed(1)}, -at.z / REACH, 1.0);
}
`,
  fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
};

const film = /* glsl */ `
// AgX by Troy Sobotka, fitted by Benjamin Wrensch, with a deeper toe. Bright colours fade out as they do on film.
vec3 film(vec3 c) {
  c = mat3(0.856627, 0.137319, 0.111898, 0.095121, 0.761242, 0.076799, 0.048252, 0.101439, 0.811302) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 c2 = c * c, c4 = c2 * c2;
  c = 15.5 * c4 * c2 - 40.14 * c4 * c + 31.96 * c4 - 6.868 * c2 * c + 0.4298 * c2 + 0.1191 * c - 0.00232;
  c = pow(max(c, 0.0), vec3(1.28));
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.22);
  return clamp(mat3(1.1271, -0.14133, -0.14133, -0.110607, 1.157824, -0.110607, -0.016494, -0.016494, 1.251936) * c, 0.0, 1.0);
}
`;

const grain = /* glsl */ `
flat varying vec3 vColor;
flat varying float vRound;
flat varying vec4 vCut;
void main() {
  float shade = 1.0;
  if (vRound > 2.2) {
    vec2 at = gl_PointCoord * 2.0 - 1.0;
    float rest = 1.0 - dot(at, at);
    if (vRound > 4.0) rest -= max(0.0, dot(at, vCut.xy)) + max(0.0, dot(at, vCut.zw)); // dust is broken, not round
    if (rest < 0.0) discard;
    shade = 0.72 + 0.4 * dot(vec3(at.x, -at.y, sqrt(rest)), vec3(-0.42, 0.62, 0.66));
  }
  gl_FragColor = vec4(vColor * shade, 1.0);
}
`;

// A thread is a trail of loose powder, thick along its heart and thinning outward. Each grain has one colour and
// one light, so both are worked out here and the pixels only make it round.
export const grainShader = {
  vertexShader: /* glsl */ `
uniform highp usampler2D uFaces;
uniform sampler2D uPigment;  // one texel per node: the colour of its harmony
uniform vec3 uSun;
uniform float uTime;
uniform float uHasHover;     // eases 0 to 1 while a work is recalled
uniform vec2 uYearWindow;    // visible year range
uniform float uYearFade;     // 0 = show all eras
uniform float uCameraZ;
uniform float uGrain;        // middling radius of a grain in world units
uniform float uPixels;       // height of the picture in pixels
uniform vec2 uNudge;         // shift of the whole frame, for smooth edges

attribute vec4 aDice;
attribute vec3 aMeta;        // year, voices, seed

flat varying vec3 vColor;
flat varying float vRound;   // width in pixels
flat varying vec4 vCut;      // two sides worn off the grain

${readNodes("gl_InstanceID")}
${film}
// Turns an even die into one that lands mostly near 0 and now and then far out, up to 1 either way.
float drift(float die, float power) {
  float way = die * 2.0 - 1.0;
  return sign(way) * pow(abs(way), power);
}

void main() {
  float voices = clamp(aMeta.y, 1.0, 6.0);
  float seed = aMeta.z;
  vec4 dice = fract(aDice + seed * vec4(113.1, 57.3, 191.7, 77.7));
  vec4 more = fract(dice.wzxy * vec4(97.13, 61.7, 43.3, 131.9));

  // Steps of the golden ratio spread any number of grains evenly along the thread.
  float along = fract(float(gl_VertexID + 1) * 0.6180340 + seed * 7.31);
  float at = along * float(NODES - 1);
  int node = min(int(at), NODES - 2);
  at -= float(node);
  vec3 from = placeOf(node), to = placeOf(node + 1);
  vec4 face = mix(vec4(texelFetch(uFaces, texelOf(node), 0)), vec4(texelFetch(uFaces, texelOf(node + 1), 0)), at) / 65535.0;

  vec4 mv = modelViewMatrix * vec4(mix(from, to, at), 1.0);
  mat3 turn = mat3(modelViewMatrix);
  vec3 tangent = normalize(turn * (to - from));
  vec3 side = normalize(cross(turn * (face.xyz * 2.0 - 1.0), tangent));
  vec3 normal = cross(tangent, side);

  // A note runs along every thread at its own pace and lifts the powder it passes.
  float gap = (along - (fract(uTime * (0.05 + 0.05 * fract(seed * 57.31)) + seed * 7.0) * 1.6 - 0.3)) * 7.0;
  float note = max(0.0, 1.0 - gap * gap);

  // More voices make a wider trail, and its ends fray.
  float ends = along * 2.0 - 1.0;
  float fray = 1.0 + 2.2 * ends * ends * ends * ends;
  vec3 out_ = side * drift(dice.x, 6.5) + normal * drift(dice.y, 5.5);
  vec3 loose = side * dot(out_, side) * (1.15 + voices * 0.25) * fray + normal * (dot(out_, normal) * 1.3 * fray + note * 0.5);
  mv.xyz += loose + tangent * (dice.w - 0.5) * 0.5;

  // A lens in focus a little before the middle. What lies nearer or further scatters over the disc it would blur into.
  float zoom = uCameraZ / 110.0;
  float blur = max(0.0, abs(-mv.z / zoom - 96.0) - 8.0) * 0.011 * zoom;
  float angle = more.x * 6.2831853;
  mv.xy += vec2(cos(angle), sin(angle)) * sqrt(more.y) * blur;

  float inEra = mix(1.0,
    smoothstep(uYearWindow.x - 18.0, uYearWindow.x, aMeta.x) * (1.0 - smoothstep(uYearWindow.y, uYearWindow.y + 18.0, aMeta.x)),
    uYearFade);
  gl_Position = projectionMatrix * mv;
  vCut = dice.yzwx * 2.0 - 1.0;
  vRound = uGrain * exp((dice.z + more.z - 1.0) * 1.35) * projectionMatrix[1][1] * uPixels / gl_Position.w;
  gl_PointSize = max(vRound, 1.0);
  // Works outside the era fall back as embers.
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.999, 1.0 - inEra);
  gl_Position.xy += uNudge * gl_Position.w;

  // Grains finer than a pixel melt into one tone, as dust does, and only the larger ones stand out. Left as they
  // are, they would take turns in the pixel and flicker.
  float apart = smoothstep(0.7, 1.9, vRound);

  // Each thread has its own strength, so the sweep of it shows.
  vec3 color = texelFetch(uPigment, texelOf(node + int(at + more.w)), 0).rgb;
  color = max(vec3(0.0), mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.12));
  color *= exp((more.x + more.w - 1.0) * 0.8 * apart + (fract(seed * 319.7) + fract(seed * 733.1) - 1.0) * 1.25);

  // Warm sun on the side that faces it and cool sky everywhere. Grains low in the trail lie in the shade of the rest.
  float high = dot(out_, uSun) * mix(0.4, 1.0, apart);
  float key = smoothstep(-0.12, 1.02, dot(normal, uSun) * 0.86 + clamp(high * 2.0, -0.2, 0.2));
  float open = mix(0.42, 1.0, smoothstep(-0.7, 0.55, high));
  vec3 light = vec3(1.0, 0.93, 0.82) * key * mix(0.55, 1.0, key) * 4.6 * face.w * face.w * open;
  light += mix(vec3(0.14, 0.133, 0.14), vec3(0.224, 0.266, 0.35), normal.y * 0.5 + 0.5) * (0.35 + 0.65 * face.w) * mix(0.6, 1.0, open);
  light *= mix(1.0, 0.5, smoothstep(uCameraZ - 24.0, uCameraZ + 40.0, -mv.z));

  float dim = mix(1.0, 0.13, uHasHover) * mix(0.04, 1.0, inEra) * (1.0 + 0.3 * note);
  // A lone grain finer than a pixel lights only part of it.
  dim *= mix(1.0, min(1.0, vRound * vRound), smoothstep(0.08, 0.4, length(out_)));
  vColor = film(color * light * dim);
}
`,
  fragmentShader: grain,
};

// The recalled score. Its powder leaves the thread, faces the viewer and draws the tune, high notes high and the
// first on the left. However near or far it is, the tune is as wide on screen.
export const tuneShader = {
  vertexShader: /* glsl */ `
uniform sampler2D uPigment;
uniform int uWork;
uniform float uDrawn;        // 0 = still in its thread, 1 = the whole tune
uniform float uPlayhead;     // -1 when silent, 0..1 along the tune while it plays
uniform float uPixels;
uniform vec2 uNudge;

attribute vec3 aSpot;        // along, height, 1 in the top line and 0 under it
attribute vec4 aDrift;       // up, toward the viewer, two dice

flat varying vec3 vColor;
flat varying float vRound;
flat varying vec4 vCut;

${readNodes("uWork")}
${film}
vec3 seen(int node) { return (modelViewMatrix * vec4(placeOf(node), 1.0)).xyz; }

void main() {
  float along = aSpot.x;
  float at = along * float(NODES - 1);
  int node = min(int(at), NODES - 2);
  vec3 home = mix(seen(node), seen(node + 1), at - float(node)) + vec3(aDrift.wx, aDrift.y) * 1.4;

  // The tune leans a little the way its thread does.
  vec3 middle = seen(NODES / 2);
  middle.z = min(middle.z, -8.0);
  vec2 way = seen(NODES - 1).xy - seen(0).xy;
  vec2 across = normalize(vec2(1.0, 0.7 * way.x * way.y / (dot(way, way) + 1e-3)));
  vec2 up = vec2(-across.y, across.x);
  float span = -middle.z * 0.36;

  float beat = uPlayhead < 0.0 ? 0.0 : exp(-(along - uPlayhead) * (along - uPlayhead) * 700.0);
  float ends = along * 2.0 - 1.0;
  float width = mix(0.06, 0.085, aSpot.z) * (1.0 - 0.7 * ends * ends * ends * ends) * (1.0 + beat * 1.5);
  vec3 tune = middle + vec3(across * (along - 0.5) + up * (aSpot.y * 0.15 + aDrift.x * width), aDrift.y * width) * span;

  // It is drawn from the first note to the last, and each grain swings a little on its way.
  float drawn = smoothstep(0.0, 1.0, clamp(uDrawn * 1.7 - along * 0.6 - aDrift.z * 0.1, 0.0, 1.0));
  vec3 mv = mix(home, tune, drawn);
  mv.xy += (vec2(aDrift.z, aDrift.w) - 0.5) * sin(drawn * 3.14159265) * span * 0.12;

  gl_Position = projectionMatrix * vec4(mv, 1.0);
  vRound = mix(0.00095, 0.0013, aSpot.z) * exp((aDrift.z - 0.5) * 1.5) * (1.0 + beat * 0.6) * min(1.0, drawn * 4.0 + 0.3) * step(0.001, uDrawn) * span * projectionMatrix[1][1] * uPixels / gl_Position.w;
  vCut = aDrift.zwzw * vec4(2.0, 2.0, -2.0, 2.0) - vec4(1.0, 1.0, -1.0, 1.0);
  gl_PointSize = max(vRound, 1.0);
  gl_Position.z = (-0.99 - mv.z * 0.003) * gl_Position.w; // in front of every thread, and in order within itself
  gl_Position.xy += uNudge * gl_Position.w;

  vec3 color = texelFetch(uPigment, texelOf(node), 0).rgb;
  // The heart of the top line is palest, and its colour comes out in the dust around it.
  float heart = aSpot.z * exp(-aDrift.x * aDrift.x * 900.0);
  color = mix(color, vec3(1.0, 0.94, 0.84), max(heart * 0.42, beat * 0.8));
  float light = mix(0.95, 2.2, aSpot.z) * (1.0 + aDrift.x * 2.0) * exp((aDrift.w - 0.5) * 1.1) * (1.0 + beat * 5.0);
  vColor = film(color * light) * step(0.001, uDrawn);
}
`,
  fragmentShader: grain,
};
