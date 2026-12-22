// Fast divergence-free harmonic wave field (analytic curl of orthogonal sine waves).
// Gives smooth, swirling acoustic currents at ~30x the GPU throughput of 3D simplex curl.
const harmonicField = /* glsl */ `
vec3 acousticFlow(vec3 p, float t) {
  vec3 a = p * 0.055 + vec3(0.0, t * 0.24, 0.0);
  vec3 b = p * 0.095 - vec3(t * 0.17, 0.0, t * 0.13);
  vec3 v1 = vec3(
    sin(a.y + cos(a.z * 1.15)),
    sin(a.z + cos(a.x * 1.15)),
    sin(a.x + cos(a.y * 1.15))
  );
  vec3 v2 = vec3(
    cos(b.z * 1.3 - sin(b.y)),
    cos(b.x * 1.3 - sin(b.z)),
    cos(b.y * 1.3 - sin(b.x))
  );
  return v1 * 0.68 + v2 * 0.32;
}
`;

export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;       // 0 = Canon helix, 1 = Harmonic latent cloud
uniform float uOvertone;    // 0 = anchored filaments, 1 = standing-wave currents
uniform float uRibbonScale; // local Spiral Array filament length scale
uniform float uRibbonWidth; // base half-width in world units
uniform float uHover;       // hovered or held work index, -1 for none
uniform float uHasHover;    // eases 0 to 1 while a work is recalled
uniform vec2 uYearWindow;   // visible year range
uniform float uYearFade;    // 0 = show all eras
uniform float uViewScale;   // viewport height / 900

attribute vec3 aLatent;
attribute vec3 aCanon;
attribute vec3 aCurve;
attribute vec3 aTangent;
attribute vec3 aColor;
attribute float aAlong;     // 0..1 along the score
attribute float aSide;      // -1 or +1 across the ribbon width
attribute vec4 aMeta;       // x=work, y=year, z=voices, w=seed

varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
varying float vDepth;
varying float vAcross;
varying float vAlong;

${harmonicField}

void main() {
  float work = aMeta.x;
  float year = aMeta.y;
  float voices = aMeta.z;
  float seed = aMeta.w;

  float isHover = step(abs(work - uHover), 0.5);
  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - seed * 0.25, 0.0, 1.0));
  vec3 anchor = mix(aCanon, aLatent, morph);

  // Mid-transition filaments lift and arc cleanly through the harmonic flow field.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) {
    anchor += acousticFlow(anchor + vec3(seed * 24.0, 0.0, seed * 13.0), uTime * 0.6) * transit * 5.2;
  }

  // Quiet breathing of the concert hall.
  float bt = uTime * 0.45 + seed * 25.0;
  anchor += vec3(
    sin(anchor.y * 0.06 + bt),
    cos(anchor.z * 0.06 + bt * 0.85),
    sin(anchor.x * 0.06 - bt * 0.7)
  ) * 0.34;

  float scale = uRibbonScale * (1.0 + isHover * uHasHover * 0.72 + uOvertone * 0.55);
  vec3 spinePos = anchor + aCurve * scale;
  vec3 tangent = aTangent;

  // Standing-wave modal oscillation + swirling acoustic current in Overtone state.
  if (uOvertone > 0.002) {
    float harmonicMode = 2.0 + floor(mod(voices + seed * 3.0, 3.0));
    float freq = 1.2 + seed * 1.4;
    float phase = uTime * freq + seed * 37.0;
    float waveAmp = cos(phase) * 1.85 * uOvertone;
    float k = 3.14159265 * harmonicMode;
    vec3 modalAxis = normalize(vec3(sin(seed * 19.3), 1.0, cos(seed * 27.1)));

    spinePos += modalAxis * sin(aAlong * k) * waveAmp;
    // Analytic tangent tilt from the standing wave without a second flow evaluation.
    tangent = normalize(tangent + modalAxis * (cos(aAlong * k) * k * waveAmp * 0.05));

    vec3 drift = acousticFlow(spinePos + vec3(0.0, 0.0, seed * 14.0 + aAlong * 5.0), uTime * 0.55);
    spinePos += drift * 5.6 * uOvertone;
  }

  vec4 mv = modelViewMatrix * vec4(spinePos, 1.0);
  vec3 viewTan = mat3(modelViewMatrix) * tangent;

  // Camera-facing ribbon extrusion in view space so filaments never collapse edge-on.
  vec2 dir = viewTan.xy;
  float dirLen = length(dir);
  vec2 perp = dirLen > 1e-5 ? vec2(-dir.y, dir.x) / dirLen : vec2(0.0, 1.0);

  float taper = 0.16 + 0.84 * pow(sin(clamp(aAlong, 0.0, 1.0) * 3.14159265), 0.45);
  float voiceScale = 0.68 + clamp(voices, 1.0, 6.0) * 0.10;
  float minWorld = max(0.022, (-mv.z) * 0.00095 / max(0.5, uViewScale));
  float halfWidth = max(minWorld, uRibbonWidth * taper * voiceScale * (1.0 + isHover * uHasHover * 2.1 + uOvertone * 0.18));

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
  float tipSoft = smoothstep(0.0, 0.06, vAlong) * (1.0 - smoothstep(0.94, 1.0, vAlong));

  // Travelling acoustic pulse along the hovered/held ribbon while Web Audio plays.
  float pulse = 0.0;
  if (vGlow > 0.5 && uPlayhead >= 0.0) {
    float dist = abs(vAlong - uPlayhead);
    pulse = exp(-dist * dist * 90.0);
  }

  color = mix(color, vec3(1.0, 0.96, 0.88), vGlow * uHasHover * (0.28 + pulse * 0.65));

  float depthFade = mix(1.0, uDepthFloor, smoothstep(uCameraZ - 34.0, uCameraZ + 50.0, vDepth));
  float dim = mix(1.0, mix(0.26, 1.7 + pulse * 0.7, vGlow), uHasHover);
  vec3 lit = (color * keyLight + vec3(sheen) * mix(color, vec3(1.0), 0.35)) * depthFade * uIntensity * vAlpha * dim;
  // Blend the final sub-pixel rim cleanly toward the concert-hall ground (#030307 linear).
  vec3 ground = vec3(0.0009, 0.0009, 0.0021);
  gl_FragColor = vec4(mix(ground, lit, edgeFade * (0.35 + 0.65 * tipSoft)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
