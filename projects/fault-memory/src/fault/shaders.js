import { packLight } from "../../../../shared/Glow.js";
import { flow } from "../../../../shared/flow.js";

// Crystal shards, and translucent curtains of dark glass where the slabs plunge. With 42,000 shards on the
// screen, what a corner hands to its pixels costs the most, so a shard sends four numbers and its place.

const geothermalPalette = /* glsl */ `
// True geothermal depth colour language (linear RGB):
//   0–50 km   crustal silver-bone & cool limestone slate
//   50–260 km smoked amber & burnished ochre
//   260–500 km molten terracotta & volcanic crimson
//   500–680 km deep mantle carmine into dark plum-violet
vec3 geothermalAlbedo(float d) {
  vec3 crust = vec3(0.30, 0.33, 0.38);     // cool volcanic bone-slate
  vec3 upper = vec3(0.62, 0.22, 0.025);    // smoked amber & burnished ochre
  vec3 mid   = vec3(0.58, 0.035, 0.022);   // deep molten volcanic crimson
  vec3 deep  = vec3(0.26, 0.018, 0.19);    // transition-zone obsidian plum-violet

  vec3 c = mix(crust, upper, smoothstep(0.03, 0.22, d));
  c = mix(c, mid, smoothstep(0.24, 0.58, d));
  c = mix(c, deep, smoothstep(0.60, 0.96, d));
  return c;
}
`;

// Rings of elastic S-waves from six real megathrust hypocentres. JavaScript moves them, once per frame.
const shockwaves = /* glsl */ `
uniform vec4 uWaves[6];        // where each began, and how far its ring has come
uniform float uWaveForce[6];

float shockAt(vec3 p, float edge) {
  float shock = 0.0;
  for (int i = 0; i < 6; i++) {
    float gap = (distance(p, uWaves[i].xyz) - uWaves[i].w) * edge;
    shock = max(shock, exp(-gap * gap) * uWaveForce[i]);
  }
  return shock;
}
`;

// Ink on paper is not light in the scene. It passes the tone curve on its own and is written in the
// colours of the screen.
const onPaper = /* glsl */ `
#include <tonemapping_pars_fragment>
vec4 onPaper(vec3 ink, vec3 under, float cover, float alpha) {
  return sRGBTransferOETF(vec4(mix(under, NeutralToneMapping(ink), cover), alpha));
}
`;

export const shardVertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;          // 0 = Mantle slabs, 1 = Mechanics UMAP
uniform float uDepthMin;       // Depth Peeler threshold in km (0 = show all)
uniform float uHover;          // hovered or held event index, -1 for none
uniform float uHoverFamily;    // hovered event's aftershock family id, -1 for none
uniform float uHasHover;       // eases 0 to 1 while something is recalled

attribute vec3 aMantle;
attribute vec3 aMechanics;
attribute vec4 aSlabNormal;
attribute vec4 aSlabTangent;
attribute vec4 aProps;         // depth in km, magnitude, aftershock family, seed

varying vec3 vViewPos;
flat varying vec4 vShard;      // depth and size, 0 to 1, then shock, then 1 = recalled or 0.55 = of its family

${shockwaves}
${flow}

void main() {
  float depthKm = aProps.x;
  float seed = aProps.w;
  float d = clamp(depthKm / 680.0, 0.0, 1.0);
  float m = clamp((aProps.y - 4.5) / 4.6, 0.0, 1.0);

  float isHover = step(abs(float(gl_InstanceID) - uHover), 0.5);
  float isFamily = step(0.0, uHoverFamily) * step(abs(aProps.z - uHoverFamily), 0.5) * (1.0 - isHover);

  // Depth Peeler cleanly slices away shallow crust shards above uDepthMin.
  float peel = uDepthMin <= 0.5 ? 1.0 : smoothstep(uDepthMin - 14.0, uDepthMin + 10.0, depthKm);
  peel = max(peel, isHover);
  peel *= step(0.02, peel);

  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.24 - seed * 0.24, 0.0, 1.0));
  vec3 center = mix(aMantle, aMechanics, morph);

  // Mid-morph shards lift along sweeping geological arcs.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) center += flow(center + vec3(seed * 18.0), uTime * 3.0) * transit * 6.0;

  // The slab's own frame, with a slight cant to each crystal.
  vec3 N = normalize(aSlabNormal.xyz);
  vec3 T = normalize(aSlabTangent.xyz - N * dot(aSlabTangent.xyz, N));
  vec3 B = cross(N, T);
  float cant = (seed - 0.5) * 0.55;
  float cc = cos(cant);
  float sc = sin(cant);

  float shock = uMorph < 0.85 ? shockAt(aMantle, 0.82) * (1.0 - smoothstep(0.2, 0.85, uMorph)) : 0.0;
  // The wave shoves the slab along its normal. Below it, the rock breathes.
  center += N * (shock * (0.75 + m * 0.95) + sin(uTime * 0.7 + seed * 31.4) * 0.09);

  float size = (0.20 + m * m * 1.05) * (0.82 + seed * 0.36) * peel;
  size *= 1.0 + (isHover * 1.45 + isFamily * 0.42) * uHasHover + shock * 0.35;
  vec3 corner = (T * cc + B * sc) * position.x + N * position.y + (B * cc - T * sc) * position.z;

  vec4 mv = modelViewMatrix * vec4(center + corner * size, 1.0);
  gl_Position = projectionMatrix * mv;
  // The recalled rupture comes to the front, so no rock hides it.
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.998, isHover);
  vViewPos = -mv.xyz;

  vShard = vec4(d, m, shock, max(isHover, isFamily * 0.55));
}
`;

export const shardFragmentShader = /* glsl */ `
uniform float uHasHover;
uniform float uCameraZ;
uniform float uPaper;
uniform vec3 uSheet;    // the colour of the paper

const vec3 INK = vec3(0.012, 0.01, 0.008);
const vec3 KEY = vec3(0.3813, 0.7625, 0.5265);     // cool light from above
const vec3 BELOW = vec3(-0.1788, -0.9339, 0.3179); // warm light from the magma
const vec3 BEHIND = vec3(-0.6786, 0.2495, -0.6786);

varying vec3 vViewPos;
flat varying vec4 vShard;

${geothermalPalette}
${packLight}
${onPaper}

void main() {
  float d = vShard.x;
  float m = vShard.y;
  float shock = vShard.z;
  float recalled = vShard.w;

  // Flat facet normal, read from the surface so corners can be shared between facets. The shard is lit
  // from within: light falls on the side turned away, and a pale rim veils every facet.
  vec3 facing = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
  vec3 N = -facing;
  float dist = length(vViewPos);
  vec3 V = vViewPos / dist;

  vec3 albedo = geothermalAlbedo(d) * (0.88 + m * 0.28);
  // Highlights take the colour of their depth, so deep crimson stays rich and never washes pink.
  vec3 tint = mix(vec3(0.72, 0.78, 0.88), vec3(0.95, 0.34, 0.16), smoothstep(0.08, 0.65, d));
  tint = mix(tint, vec3(0.75, 0.18, 0.45), smoothstep(0.65, 0.98, d));
  vec3 rim = mix(vec3(0.42, 0.48, 0.62), vec3(0.88, 0.18, 0.14), smoothstep(0.1, 0.65, d));
  vec3 heat = mix(vec3(0.85, 0.18, 0.04), vec3(0.68, 0.06, 0.32), smoothstep(0.58, 0.98, d)) * 0.42;

  float key = max(dot(N, KEY), 0.0);
  float spark = pow(max(dot(N, normalize(KEY + V)), 0.0), mix(28.0, 82.0, d));
  float veil = 0.5 + 0.5 * pow(1.0 - max(dot(facing, V), 0.0), 3.2);
  vec3 lit = albedo * (0.34 + key * 0.92 + max(dot(N, BEHIND), 0.0) * 0.24);
  lit += albedo * vec3(0.92, 0.22, 0.06) * max(dot(N, BELOW), 0.0) * (0.28 + d * 0.68);
  lit += tint * spark * (0.38 + m * 0.32);
  lit += rim * veil * (0.22 + d * 0.38) * mix(1.0, 0.3, uPaper);
  lit += heat * (smoothstep(0.36, 0.94, d) * (0.14 + 0.42 * veil) + pow(m, 2.5) * 0.28);

  // The front of a wave burns pale gold.
  if (shock > 0.01) {
    vec3 gold = lit + vec3(1.55, 0.98, 0.36) * shock * (0.85 + veil * 0.75);
    lit = mix(gold, mix(lit, INK, min(1.0, shock)), uPaper);
  }

  // The recalled rupture and its real aftershocks stand out.
  float dim = mix(1.0, mix(0.24, 1.0, step(0.1, recalled)), uHasHover);
  if (recalled > 0.8) {
    lit = mix(lit, mix(vec3(1.35, 1.15, 0.82), INK, uPaper), mix(0.55, 0.9, uPaper) * uHasHover);
  } else if (recalled > 0.3) {
    vec3 ember = lit * 1.32 + vec3(0.88, 0.52, 0.16) * (0.26 + veil * 0.38);
    lit = mix(lit, mix(ember, vec3(0.5, 0.09, 0.008), uPaper), uHasHover);
  }

  // Far shards sink into the ground colour, or thin out on the paper.
  float near = 1.0 - 0.88 * smoothstep(uCameraZ - 32.0, uCameraZ + 52.0, dist);
  if (uPaper > 0.5) gl_FragColor = onPaper(lit, uSheet, sqrt(near) * dim, 1.0);
  else gl_FragColor = vec4(packLight(mix(vec3(0.0009, 0.0009, 0.0021), lit * dim, near)), 1.0);
}
`;

export const slabVertexShader = /* glsl */ `
attribute float aDepth;

varying vec3 vNormal;
varying vec3 vViewPos;
varying float vDepthKm;
varying float vShock;

${shockwaves}

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = mat3(modelViewMatrix) * normal;
  vViewPos = -mv.xyz;
  vDepthKm = aDepth;
  vShock = shockAt(position, 0.65);
}
`;

export const slabFragmentShader = /* glsl */ `
uniform float uOpacity;
uniform float uDepthMin;
uniform float uPaper;

varying vec3 vNormal;
varying vec3 vViewPos;
varying float vDepthKm;
varying float vShock;

${geothermalPalette}
${packLight}
${onPaper}

void main() {
  if (uOpacity < 0.01 || vDepthKm < uDepthMin) discard;

  float d = clamp(vDepthKm / 680.0, 0.0, 1.0);
  float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPos))), 2.2);
  vec3 rock = geothermalAlbedo(d);
  float alpha = min(0.88, uOpacity * (0.15 + fresnel * 0.34 + vShock * 0.42));

  if (uPaper > 0.5) {
    // On paper the curtain is a thin wash of its own colour.
    gl_FragColor = onPaper(mix(rock, vec3(0.03, 0.025, 0.02), min(1.0, vShock)), vec3(0.0), 1.0, alpha * 0.6);
    gl_FragColor.rgb *= gl_FragColor.a;
  } else {
    // Dark volcanic glass.
    vec3 glass = rock * (0.20 + fresnel * 0.55) + vec3(1.35, 0.96, 0.48) * vShock * 0.95;
    gl_FragColor = vec4(packLight(glass) * alpha, alpha);
  }
}
`;
