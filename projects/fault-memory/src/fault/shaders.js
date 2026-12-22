// Cinema PBR crystal shard shaders + translucent dark-obsidian subduction curtain shaders.
// Zero heavy noise loops: analytic S-wave shockwaves and fast harmonic transit run at 60fps.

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

// Fast divergence-free wave arc used only during Mantle <-> Mechanics morph transit.
vec3 tectonicTransit(vec3 p, float t) {
  vec3 a = p * 0.05 + vec3(0.0, t * 0.25, 0.0);
  return vec3(
    sin(a.y + cos(a.z * 1.1)),
    sin(a.z + cos(a.x * 1.1)),
    sin(a.x + cos(a.y * 1.1))
  );
}
`;

export const shardVertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;          // 0 = Mantle slabs, 1 = Mechanics UMAP
uniform float uTremor;         // 0 = calm, 1 = active elastic S-wave replay
uniform float uDepthMin;       // Depth Peeler threshold in km (0 = show all)
uniform float uHover;          // hovered or held event index, -1 for none
uniform float uHoverFamily;    // hovered event's aftershock family id, -1 for none
uniform float uHasHover;       // eases 0 to 1 while something is recalled
uniform vec3 uWaves[6];        // 6 real historic megathrust hypocenters

attribute vec3 aMantle;
attribute vec3 aMechanics;
attribute vec3 aSlabNormal;
attribute vec3 aSlabTangent;
attribute vec4 aProps;         // x=depthKm, y=mag, z=index, w=seed
attribute float aFamily;

varying vec3 vViewPos;
varying float vDepthNorm;
varying float vMagNorm;
varying float vShock;
varying float vHighlight;      // 0 = normal, 0.5 = family member, 1.0 = hovered/held
varying float vPeel;

${geothermalPalette}

void main() {
  float depthKm = aProps.x;
  float mag = aProps.y;
  float idx = aProps.z;
  float seed = aProps.w;

  float depthNorm = clamp(depthKm / 680.0, 0.0, 1.0);
  float magNorm = clamp((mag - 4.5) / 4.6, 0.0, 1.0);

  float isHover = step(abs(idx - uHover), 0.5);
  float isFamily = step(0.0, uHoverFamily) * step(abs(aFamily - uHoverFamily), 0.5) * (1.0 - isHover);

  // Depth Peeler cleanly slices away shallow crust shards above uDepthMin.
  float peel = uDepthMin <= 0.5
    ? 1.0
    : smoothstep(uDepthMin - 14.0, uDepthMin + 10.0, depthKm);
  peel = max(peel, isHover);

  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.24 - seed * 0.24, 0.0, 1.0));
  vec3 center = mix(aMantle, aMechanics, morph);

  // Mid-morph shards lift along sweeping geological arcs.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) {
    center += tectonicTransit(center + vec3(seed * 18.0), uTime * 0.5) * transit * 4.6;
  }

  // Build local Houdini slab orthonormal frame (T, B, N) with subtle crystalline cant.
  vec3 N = normalize(aSlabNormal);
  vec3 T = normalize(aSlabTangent - N * dot(aSlabTangent, N));
  vec3 B = cross(N, T);

  float cant = (seed - 0.5) * 0.55;
  float cc = cos(cant);
  float sc = sin(cant);
  vec3 T2 = T * cc + B * sc;
  vec3 B2 = -T * sc + B * cc;

  // Elastic S-wave shock ripples radiating from 6 real historic megathrust hypocenters.
  float shock = 0.0;
  float waveStrength = 0.14 + 0.86 * uTremor;
  if (waveStrength > 0.01 && uMorph < 0.85) {
    for (int i = 0; i < 6; i++) {
      float dist = distance(aMantle, uWaves[i]);
      float waveR = mod(uTime * (6.5 + uTremor * 7.0) + float(i) * 9.3, 46.0);
      float gap = (dist - waveR) * 0.82;
      float ring = exp(-gap * gap);
      float atten = (1.0 - smoothstep(6.0, 46.0, waveR)) * smoothstep(0.0, 2.5, waveR);
      shock = max(shock, ring * atten);
    }
    shock *= (1.0 - smoothstep(0.2, 0.85, uMorph)) * waveStrength;
  }

  // Physical displacement along fault normal as S-wave sweeps through the slab.
  center += N * shock * (0.75 + magNorm * 0.95);

  // Subtle living subterranean tremor breath.
  float breathe = sin(uTime * 0.7 + seed * 31.4) * 0.09;
  center += N * breathe;

  // Energy-scaled crystalline shard size with crisp crevices between mineral facets.
  float baseScale = (0.20 + pow(magNorm, 2.0) * 1.05) * (0.82 + seed * 0.36);
  baseScale *= (1.0 + (isHover * 1.45 + isFamily * 0.42) * uHasHover + shock * 0.35);
  baseScale *= peel;

  // Transform the chiseled crystal corner into organism space.
  vec3 localOffset = (T2 * position.x + N * position.y + B2 * position.z) * baseScale;

  vec3 pos = center + localOffset;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  // Bring hovered rupture cleanly to foreground depth so surrounding rock never occludes it.
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.998, isHover);

  vViewPos = -mv.xyz;
  vDepthNorm = depthNorm;
  vMagNorm = magNorm;
  vShock = shock;
  vHighlight = max(isHover, isFamily * 0.55);
  vPeel = peel;
}
`;

export const shardFragmentShader = /* glsl */ `
uniform float uHasHover;
uniform float uCameraZ;
uniform float uPaper;   // 0 = lit in the dark, 1 = ink on paper
uniform vec3 uSheet;    // the colour of the paper

const vec3 INK = vec3(0.012, 0.01, 0.008);
const float VEIL = 0.5; // how much of the pale rim light covers a facet seen face on

varying vec3 vViewPos;
varying float vDepthNorm;
varying float vMagNorm;
varying float vShock;
varying float vHighlight;
varying float vPeel;

${geothermalPalette}

void main() {
  if (vPeel < 0.02) discard;

  // Flat facet normal, read from the surface so corners can be shared between facets. The shard is lit
  // from within: light falls on the side turned away, and a pale rim veils every facet.
  vec3 facing = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
  vec3 N = -facing;
  vec3 V = normalize(vViewPos);
  float dist = length(vViewPos);

  vec3 albedo = geothermalAlbedo(vDepthNorm);
  albedo *= (0.88 + vMagNorm * 0.28);

  // --- Unreal / Blender 3-point cinema PBR lighting ---
  // 1. Cool silver-white studio overhead key light
  vec3 Lkey = normalize(vec3(0.42, 0.84, 0.58));
  float diffKey = max(dot(N, Lkey), 0.0);
  vec3 Hkey = normalize(Lkey + V);
  float shininess = mix(28.0, 82.0, vDepthNorm);
  float specKey = pow(max(dot(N, Hkey), 0.0), shininess);

  // 2. Warm subterranean magma bounce light rising from deep below
  vec3 Lmagma = normalize(vec3(-0.18, -0.94, 0.32));
  float diffMagma = max(dot(N, Lmagma), 0.0);
  vec3 magmaCol = vec3(0.92, 0.22, 0.06);

  // 3. Cool obsidian back-rim light separating crystal silhouettes from pitch black
  vec3 Lrim = normalize(vec3(-0.68, 0.25, -0.68));
  float diffRim = max(dot(N, Lrim), 0.0);
  float fresnel = mix(pow(1.0 - max(dot(facing, V), 0.0), 3.2), 1.0, VEIL);

  // Specular tinted by mineral depth so deep crimson obsidian stays rich and never washes pink.
  vec3 specTint = mix(vec3(0.72, 0.78, 0.88), vec3(0.95, 0.34, 0.16), smoothstep(0.08, 0.65, vDepthNorm));
  specTint = mix(specTint, vec3(0.75, 0.18, 0.45), smoothstep(0.65, 0.98, vDepthNorm));

  vec3 lit = albedo * (0.09 + (1.0 - VEIL) * 0.5 + diffKey * 0.92 + diffRim * 0.24);
  lit += albedo * magmaCol * diffMagma * (0.28 + vDepthNorm * 0.68);
  lit += specTint * specKey * (0.38 + vMagNorm * 0.32);
  lit += mix(vec3(0.42, 0.48, 0.62), vec3(0.88, 0.18, 0.14), smoothstep(0.1, 0.65, vDepthNorm)) * fresnel * (0.22 + vDepthNorm * 0.38) * mix(1.0, 0.3, uPaper);

  // Deep-focus subsurface magma glow along grazed crystal edges
  float magmaCore = smoothstep(0.36, 0.94, vDepthNorm) * (0.14 + 0.42 * fresnel) + pow(vMagNorm, 2.5) * 0.28;
  lit += mix(vec3(0.85, 0.18, 0.04), vec3(0.68, 0.06, 0.32), smoothstep(0.58, 0.98, vDepthNorm)) * magmaCore * 0.42;

  // Crisp incandescent pale-gold elastic S-wave ring
  if (vShock > 0.01) {
    vec3 gold = lit + vec3(1.55, 0.98, 0.36) * vShock * (0.85 + fresnel * 0.75);
    lit = mix(gold, mix(lit, INK, min(1.0, vShock)), uPaper);
  }

  // Hover & real aftershock-family emphasis
  float dim = mix(1.0, mix(0.24, 1.0, step(0.1, vHighlight)), uHasHover);
  if (vHighlight > 0.8) {
    lit = mix(lit, mix(vec3(1.35, 1.15, 0.82), INK, uPaper), mix(0.55, 0.9, uPaper) * uHasHover);
  } else if (vHighlight > 0.3) {
    vec3 ember = lit * 1.32 + vec3(0.88, 0.52, 0.16) * (0.26 + fresnel * 0.38);
    lit = mix(lit, mix(ember, vec3(0.5, 0.09, 0.008), uPaper), uHasHover);
  }

  // Exponential subterranean atmospheric depth fog toward #030307 linear ground
  float fog = 1.0 - smoothstep(uCameraZ - 32.0, uCameraZ + 52.0, dist);
  vec3 ground = vec3(0.0009, 0.0009, 0.0021);
  float near = clamp(fog * 0.88 + 0.12, 0.0, 1.0);

  gl_FragColor = vec4(mix(mix(ground, lit * dim, near), lit, uPaper), 1.0);
  #include <tonemapping_fragment>
  // Paper is no light in the scene, so shards fade into it after the tone curve.
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uSheet, gl_FragColor.rgb, sqrt(near) * dim), uPaper);
  #include <colorspace_fragment>
}
`;

export const slabVertexShader = /* glsl */ `
uniform float uTime;
uniform float uTremor;
uniform vec3 uWaves[6];

attribute float aDepth;

varying vec3 vNormal;
varying vec3 vViewPos;
varying float vDepthKm;
varying float vShock;

void main() {
  float shock = 0.0;
  float waveStrength = 0.16 + 0.84 * uTremor;
  if (waveStrength > 0.01) {
    for (int i = 0; i < 6; i++) {
      float dist = distance(position, uWaves[i]);
      float waveR = mod(uTime * (6.5 + uTremor * 7.0) + float(i) * 9.3, 46.0);
      float gap = (dist - waveR) * 0.65;
      float ring = exp(-gap * gap);
      float atten = (1.0 - smoothstep(6.0, 46.0, waveR)) * smoothstep(0.0, 3.0, waveR);
      shock = max(shock, ring * atten);
    }
    shock *= waveStrength;
  }

  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vNormal = normalize(mat3(modelViewMatrix) * normal);
  vViewPos = -mv.xyz;
  vDepthKm = aDepth;
  vShock = shock;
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

void main() {
  if (uOpacity < 0.01 || vDepthKm < uDepthMin) discard;

  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(vViewPos);

  float d = clamp(vDepthKm / 680.0, 0.0, 1.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);

  // Dark volcanic-glass obsidian curtain core with subtle geothermal sheen & S-wave rings
  vec3 base = geothermalAlbedo(d) * (0.20 + fresnel * 0.55);
  vec3 wave = vec3(1.35, 0.96, 0.48) * vShock * 0.95;
  float alpha = uOpacity * (0.15 + fresnel * 0.34 + vShock * 0.42);

  // On paper the curtain is a thin wash of its own colour.
  vec3 wash = mix(geothermalAlbedo(d), vec3(0.03, 0.025, 0.02), min(1.0, vShock));
  gl_FragColor = vec4(mix(base + wave, wash, uPaper), clamp(alpha * mix(1.0, 0.6, uPaper), 0.0, 0.88));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
