// Simplex noise + curl (after Ashima Arts / Stefan Gustavson, MIT).
const noise = /* glsl */ `
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 curl(vec3 p) {
  const float e = 0.1;
  vec3 dx = vec3(e, 0.0, 0.0);
  vec3 dy = vec3(0.0, e, 0.0);
  vec3 dz = vec3(0.0, 0.0, e);
  vec3 a = vec3(snoise(p), snoise(p + vec3(31.4, 17.1, 7.7)), snoise(p + vec3(-13.3, 47.9, 23.1)));
  vec3 ax = vec3(snoise(p + dx), snoise(p + dx + vec3(31.4, 17.1, 7.7)), snoise(p + dx + vec3(-13.3, 47.9, 23.1)));
  vec3 ay = vec3(snoise(p + dy), snoise(p + dy + vec3(31.4, 17.1, 7.7)), snoise(p + dy + vec3(-13.3, 47.9, 23.1)));
  vec3 az = vec3(snoise(p + dz), snoise(p + dz + vec3(31.4, 17.1, 7.7)), snoise(p + dz + vec3(-13.3, 47.9, 23.1)));
  vec3 dFx = (ax - a) / e;
  vec3 dFy = (ay - a) / e;
  vec3 dFz = (az - a) / e;
  return vec3(dFy.z - dFz.y, dFz.x - dFx.z, dFx.y - dFy.x);
}
`;

export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;       // 0 = Canon helix, 1 = Harmonic latent cloud
uniform float uOvertone;    // 0 = anchored filaments, 1 = standing-wave currents
uniform float uRibbonScale; // local Spiral Array filament length scale
uniform float uRibbonWidth; // base half-width in world units
uniform float uHover;       // hovered or held work index, -1 for none
uniform vec2 uYearWindow;   // visible year range
uniform float uYearFade;    // 0 = show all eras
uniform float uViewScale;   // viewport height / 900

attribute vec3 aLatent;
attribute vec3 aCanon;
attribute vec3 aCurve;
attribute vec3 aTangent;
attribute vec3 aColor;
attribute float aAlong;     // 0..1 along the 16-segment score
attribute float aSide;      // -1 or +1 across the ribbon width
attribute vec4 aMeta;       // x=work, y=year, z=voices, w=seed

varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
varying float vDepth;
varying float vAcross;
varying float vAlong;

${noise}

vec3 computeSpine(vec3 anchor, vec3 curve, float along, float voices, float seed, float isHover) {
  float scale = uRibbonScale * (1.0 + isHover * 0.72 + uOvertone * 0.55);
  vec3 p = anchor + curve * scale;

  // Standing-wave modal oscillation + curl acoustic current in Overtone state.
  if (uOvertone > 0.002) {
    float harmonicMode = 2.0 + floor(mod(voices + seed * 3.0, 3.0));
    float freq = 1.2 + seed * 1.4;
    float wave = sin(along * 3.14159265 * harmonicMode) * cos(uTime * freq + seed * 37.0);
    vec3 modalAxis = normalize(vec3(sin(seed * 19.3), 1.0, cos(seed * 27.1)));
    p += modalAxis * wave * 1.85 * uOvertone;

    vec3 flow = p;
    for (int i = 0; i < 2; i++) {
      flow += curl(flow * 0.024 + vec3(0.0, uTime * 0.022, seed * 0.5 + along * 0.35)) * 4.4 * uOvertone;
    }
    p = mix(p, flow, uOvertone);
  }
  return p;
}

void main() {
  float work = aMeta.x;
  float year = aMeta.y;
  float voices = aMeta.z;
  float seed = aMeta.w;

  float isHover = step(abs(work - uHover), 0.5);
  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - seed * 0.25, 0.0, 1.0));
  vec3 anchor = mix(aCanon, aLatent, morph);

  // Mid-transition filaments lift and arc cleanly through a curl field.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) {
    anchor += curl(anchor * 0.032 + vec3(seed * 3.0, uTime * 0.03, 0.0)) * transit * 4.8;
  }

  // Subtle acoustic breathing.
  anchor += vec3(
    snoise(anchor * 0.045 + vec3(uTime * 0.06, 0.0, seed)),
    snoise(anchor * 0.045 + vec3(0.0, uTime * 0.06, seed + 11.0)),
    snoise(anchor * 0.045 + vec3(seed + 23.0, 0.0, uTime * 0.06))
  ) * 0.38;

  vec3 spinePos = computeSpine(anchor, aCurve, aAlong, voices, seed, isHover);
  vec3 aheadPos = computeSpine(anchor, aCurve + aTangent * 0.08, min(1.0, aAlong + 0.05), voices, seed, isHover);

  vec4 mv = modelViewMatrix * vec4(spinePos, 1.0);
  vec4 mvAhead = modelViewMatrix * vec4(aheadPos, 1.0);

  // Camera-facing ribbon extrusion in view space so filaments never collapse edge-on.
  vec2 dir = mvAhead.xy - mv.xy;
  float dirLen = length(dir);
  vec2 perp = dirLen > 1e-5 ? vec2(-dir.y, dir.x) / dirLen : vec2(0.0, 1.0);

  float taper = 0.16 + 0.84 * pow(sin(clamp(aAlong, 0.0, 1.0) * 3.14159265), 0.45);
  float voiceScale = 0.68 + clamp(voices, 1.0, 6.0) * 0.10;
  float minWorld = max(0.022, (-mv.z) * 0.00095 / max(0.5, uViewScale));
  float halfWidth = max(minWorld, uRibbonWidth * taper * voiceScale * (1.0 + isHover * 2.1 + uOvertone * 0.18));

  mv.xy += perp * aSide * halfWidth;

  float inEra = mix(
    1.0,
    smoothstep(uYearWindow.x - 18.0, uYearWindow.x, year) *
      (1.0 - smoothstep(uYearWindow.y, uYearWindow.y + 18.0, year)),
    uYearFade
  );

  gl_Position = projectionMatrix * mv;
  // Opaque ribbons use explicit depth priority so outside-era works fall back as embers
  // and the recalled work comes cleanly to the front.
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.999, (1.0 - inEra) * (1.0 - isHover));
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.999, isHover);

  vColor = aColor;
  vGlow = isHover;
  vDepth = -mv.z;
  vAcross = aSide;
  vAlong = aAlong;
  vAlpha = mix(0.045, 1.0, inEra) * (0.88 + 0.12 * sin(uTime * 0.55 + seed * 40.0 + aAlong * 3.0));
}
`;

export const fragmentShader = /* glsl */ `
uniform float uIntensity;
uniform float uHasHover;
uniform float uChroma;
uniform float uCameraZ;
uniform float uDepthFloor;
uniform float uPlayhead;    // -1 when silent, 0..1 along the active filament during playback

varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
varying float vDepth;
varying float vAcross;
varying float vAlong;

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void main() {
  // Decode sRGB pigment bytes to linear space before neutral tone mapping.
  vec3 color = srgbToLinear(vColor);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(vec3(0.0), mix(vec3(luma), color, uChroma));

  // Sub-pixel edge anti-aliasing via screen-space derivatives so 1px threads never stairstep.
  float edge = abs(vAcross);
  float aa = max(fwidth(vAcross), 0.04);
  float edgeFade = 1.0 - smoothstep(1.0 - aa * 1.35, 1.0, edge);

  // Anisotropic cylindrical silk-string lighting with directional key sheen.
  float ridge = sqrt(max(0.0, 1.0 - edge * edge));
  float keyLight = clamp(0.58 + 0.42 * (ridge * 0.85 - vAcross * 0.28), 0.25, 1.15);
  float sheen = pow(ridge, 7.0) * 0.34;
  float tipSoft = smoothstep(0.0, 0.06, vAlong) * smoothstep(1.0, 0.94, vAlong);

  // Travelling acoustic pulse along the hovered/held ribbon while Web Audio plays.
  float pulse = 0.0;
  if (vGlow > 0.5 && uPlayhead >= 0.0) {
    float dist = abs(vAlong - uPlayhead);
    pulse = exp(-dist * dist * 90.0);
  }

  color = mix(color, vec3(1.0, 0.96, 0.88), vGlow * (0.28 + pulse * 0.65));

  float depthFade = mix(uDepthFloor, 1.0, smoothstep(uCameraZ + 50.0, uCameraZ - 34.0, vDepth));
  float dim = mix(1.0, mix(0.26, 1.7 + pulse * 0.7, vGlow), uHasHover);
  vec3 lit = (color * keyLight + vec3(sheen) * mix(color, vec3(1.0), 0.35)) * depthFade * uIntensity * vAlpha * dim;
  // Blend the final sub-pixel rim cleanly toward the concert-hall ground (#030307 linear).
  vec3 ground = vec3(0.0009, 0.0009, 0.0021);
  gl_FragColor = vec4(mix(ground, lit, edgeFade * (0.35 + 0.65 * tipSoft)), 1.0);
}
`;
