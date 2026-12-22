import { packLight } from "../../../../shared/Glow.js";
import { flow } from "../../../../shared/flow.js";

// Every score is one thread. In the Canon it bends along the coil, and as the works gather and loosen it
// follows a current through its place instead, longer and longer, until the Overtone is all sweeping hair.
export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;       // 0 = Canon helix, 1 = Harmonic latent cloud
uniform float uOvertone;    // 0 = anchored threads, 1 = long strands in the current
uniform float uRibbonScale; // size of the score's own curve
uniform float uRibbonWidth; // base half width in world units
uniform float uHover;       // hovered or held work index, -1 for none
uniform float uHasHover;    // eases 0 to 1 while a work is recalled
uniform vec2 uYearWindow;   // visible year range
uniform float uYearFade;    // 0 = show all eras
uniform float uViewScale;   // viewport height / 900
uniform float uCoilRise;    // height the coil climbs per radian
uniform highp sampler2D uCurve;   // one texel per node: the score's path through the Spiral Array
uniform sampler2D uPigment;       // and its colour
uniform float uIntensity;
uniform float uChroma;
uniform float uCameraZ;
uniform float uDepthFloor;
uniform float uPlayhead;    // -1 when silent, 0..1 along the held thread while it plays

attribute float aNode;      // 0 to NODES - 1 along the score
attribute float aTaper;     // how thick a thread is there, 0 to 1
attribute float aSide;      // -1 or +1 across the thread
attribute vec3 aLatent;
attribute vec3 aCanon;
attribute vec3 aMeta;       // year, voices, seed

centroid varying vec3 vLight;
centroid varying vec3 vPlace;        // across the thread, along it, and where its note is

const vec3 KEY = vec3(0.4286, 0.7714, 0.4703);
const vec3 BACK = vec3(-0.6963, -0.1741, -0.6963);

${flow}

ivec2 texel(int node) {
  return ivec2(node + (gl_InstanceID % PER_ROW) * NODES, gl_InstanceID / PER_ROW);
}

void main() {
  int node = int(aNode);
  float along = aNode / float(NODES - 1);
  float reach = along - 0.5;
  float year = aMeta.x;
  float voices = aMeta.y;
  float seed = aMeta.z;
  float odd = fract(seed * 57.31);

  float isHover = step(abs(float(gl_InstanceID) - uHover), 0.5);
  float held = isHover * uHasHover;
  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - seed * 0.25, 0.0, 1.0));

  // Along the coil.
  float radius = length(aCanon.xz);
  float turn = reach * (8.0 + 22.0 * odd * odd) / radius;
  float c = cos(turn), s = sin(turn);
  vec3 coil = vec3(aCanon.x * c - aCanon.z * s, aCanon.y + turn * uCoilRise, aCanon.x * s + aCanon.z * c);
  vec3 coilWay = vec3(-coil.z, uCoilRise, coil.x) / radius;

  // Along the current: four strides from the work's place, up or down stream.
  float strand = mix(7.0 + 9.0 * odd, 38.0 + 40.0 * odd * odd, uOvertone);
  vec3 strayed = aLatent + (vec3(odd, seed, fract(seed * 91.7)) - 0.5) * (1.0 + 4.0 * uOvertone);
  vec3 current = strayed;
  vec3 currentWay = vec3(1.0, 0.0, 0.0);
  if (morph > 0.001) {
    float stride = reach * strand / 4.0;
    for (int i = 0; i < 4; i++) {
      currentWay = flow(current + currentWay * stride * 0.35 * float(i > 0), uTime);
      current += currentWay * stride;
    }
  }

  vec3 p = mix(coil, current, morph);
  vec3 way = mix(coilWay, currentWay, morph);

  // Between the two shapes the threads lift and arc.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) p += flow(p * 1.4 + vec3(seed * 24.0, 0.0, seed * 13.0), uTime * 2.0) * transit * 6.5;

  // The score's own path sways the thread, and a standing wave plucks it.
  float size = uRibbonScale * (1.0 + held * 0.72 + uOvertone * 0.4);
  p += texelFetch(uCurve, texel(node), 0).xyz * size;
  way = way * mix(12.0, strand, morph) +
    (texelFetch(uCurve, texel(min(node + 1, NODES - 1)), 0).xyz - texelFetch(uCurve, texel(max(node - 1, 0)), 0).xyz) *
      size * float(NODES - 1) * 0.5;

  float modes = 3.14159265 * (2.0 + floor(mod(voices + seed * 3.0, 3.0)));
  float swing = cos(uTime * (1.2 + seed * 1.4) + seed * 37.0) * mix(0.1, 0.9, uOvertone);
  vec3 pluck = normalize(vec3(sin(seed * 19.3), 1.0, cos(seed * 27.1))) * swing;
  p += pluck * sin(along * modes);
  way += pluck * cos(along * modes) * modes;

  // Quiet breathing of the concert hall.
  float breath = uTime * 0.45 + seed * 25.0;
  p += vec3(sin(p.y * 0.06 + breath), cos(p.z * 0.06 + breath * 0.85), sin(p.x * 0.06 - breath * 0.7)) * 0.3;

  // The thread turns its face to the viewer, so it never collapses edge on.
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 tangent = normalize(mat3(modelViewMatrix) * way);
  float flat_ = length(tangent.xy);
  vec2 across = flat_ > 1e-4 ? vec2(-tangent.y, tangent.x) / flat_ : vec2(0.0, 1.0);

  float width = uRibbonWidth * aTaper * (0.62 + clamp(voices, 1.0, 6.0) * 0.12) * (1.0 + held * 2.1);
  float least = -mv.z * 0.00078 / max(0.5, uViewScale);
  float shown = max(width, least);
  mv.xy += across * aSide * shown;

  float inEra = mix(1.0,
    smoothstep(uYearWindow.x - 18.0, uYearWindow.x, year) * (1.0 - smoothstep(uYearWindow.y, uYearWindow.y + 18.0, year)),
    uYearFade);

  gl_Position = projectionMatrix * mv;
  // Works outside the era fall back as embers, and the recalled work comes to the front.
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.999, (1.0 - inEra) * (1.0 - isHover));
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.999, isHover);

  // Lit as hair is (Kajiya and Kay, 1989): a thread shines most where it runs across the light. That
  // changes only along the thread, so it is worked out here and the pixels stay cheap.
  vec3 color = texelFetch(uPigment, texel(node), 0).rgb;
  color = max(vec3(0.0), mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uChroma));
  float pulse = uPlayhead < 0.0 ? 0.0 : isHover * exp(-(along - uPlayhead) * (along - uPlayhead) * 90.0);
  color = mix(color, vec3(1.0, 0.96, 0.88), held * (0.28 + pulse * 0.65));

  vec3 toViewer = -normalize(mv.xyz);
  float key = dot(tangent, KEY);
  float gloss = dot(tangent, normalize(KEY + toViewer));
  float back = dot(tangent, normalize(BACK + toViewer));
  float body = 0.12 + 0.88 * (1.0 - key * key);
  // Threads lie in each other's shadow, their ends less so.
  float shade = mix(0.3 + 0.7 * fract(seed * 23.17), 1.0, reach * reach * 2.4);

  float depth = mix(1.0, uDepthFloor, smoothstep(uCameraZ - 30.0, uCameraZ + 34.0, -mv.z));
  float dim = mix(1.0, mix(0.16, 1.9 + pulse, isHover), uHasHover);
  // A thread held at the least width carries less light than its true width would.
  float light = uIntensity * depth * dim * mix(0.03, 1.0, inEra) * mix(1.0, width / shown, 0.55);

  vLight = color * (body + pow(1.0 - back * back, 7.0) * 0.3);
  vLight += mix(color, vec3(1.0, 0.95, 0.86), 0.3) * pow(1.0 - gloss * gloss, 23.0) * shade * 0.6;
  vLight *= shade * light;
  vPlace = vec3(aSide, along, fract(uTime * (0.05 + 0.05 * odd) + seed * 7.0) * 1.6 - 0.3);
}
`;

export const fragmentShader = /* glsl */ `
centroid varying vec3 vLight;
centroid varying vec3 vPlace;
${packLight}
void main() {
  float round_ = 1.0 - 0.6 * vPlace.x * vPlace.x;
  // A note runs along every thread, at its own pace.
  float gap = (vPlace.y - vPlace.z) * 6.0;
  float note = max(0.0, 1.0 - gap * gap);
  gl_FragColor = vec4(packLight(vLight * round_ * (1.0 + 2.6 * note * note * note)), 1.0);
}
`;
