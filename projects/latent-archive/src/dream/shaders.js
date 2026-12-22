// Simplex noise + curl (after Ashima Arts / Stefan Gustavson, MIT).
const noise = /* glsl */ `
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

// Value in w, slope in xyz.
vec4 snoise(vec3 v) {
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
  vec4 m2 = m * m;
  vec4 m4 = m2 * m2;
  vec4 along = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  vec4 fall = -8.0 * m2 * m * along;
  vec3 slope = fall.x * x0 + fall.y * x1 + fall.z * x2 + fall.w * x3
    + m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
  return 42.0 * vec4(slope, dot(m4, along));
}

// The curl of three noise fields, from their exact slopes: three noise reads instead of twelve.
vec3 curl(vec3 p) {
  vec3 a = snoise(p).xyz;
  vec3 b = snoise(p + vec3(31.4, 17.1, 7.7)).xyz;
  vec3 c = snoise(p + vec3(-13.3, 47.9, 23.1)).xyz;
  return vec3(c.y - b.z, a.z - c.x, b.x - a.y);
}
`;

export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;      // 0 = archive helix, 1 = latent cloud
uniform float uDream;      // 0 = anchored, 1 = full hallucination
uniform float uTile;       // world size of one artwork miniature
uniform float uPointSize;
uniform float uPixelRatio;
uniform float uViewScale;  // viewport height / 900, keeps density constant across screens
uniform float uHover;      // hovered artwork index, -1 for none
uniform float uHasHover;   // eases 0 to 1 while an artwork is recalled
uniform vec2 uYearWindow;  // visible year range
uniform float uYearFade;   // 0 = show all eras
uniform vec3 uRight;
uniform vec3 uUp;

attribute vec3 aLatent;
attribute vec3 aHelix;
attribute vec2 aCell;
attribute vec3 aColor;
attribute float aYear;
attribute float aWork;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
varying float vDepth;
varying float vSize;

${noise}

void main() {
  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - aSeed * 0.25, 0.0, 1.0));
  vec3 anchor = mix(aHelix, aLatent, morph);

  // Mid-morph the pigment lifts off and arcs between the two memories.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) {
    anchor += curl(anchor * 0.035 + vec3(aSeed * 3.0, uTime * 0.03, 0.0)) * transit * 4.5;
  }

  // Quiet breathing of each miniature.
  anchor += vec3(
    snoise(anchor * 0.05 + vec3(uTime * 0.07, 0.0, aSeed)).w,
    snoise(anchor * 0.05 + vec3(0.0, uTime * 0.07, aSeed + 11.0)).w,
    snoise(anchor * 0.05 + vec3(aSeed + 23.0, 0.0, uTime * 0.07)).w
  ) * 0.45;

  // Hallucination: advect through a slow curl field, cells shed from their tile.
  float cellSeed = fract(aSeed * 17.0 + aCell.x * 0.37 + aCell.y * 0.71);
  float dream = uDream * (0.55 + 0.45 * cellSeed);
  vec3 flow = anchor;
  if (uDream > 0.002) {
    for (int i = 0; i < 3; i++) {
      flow += curl(flow * 0.022 + vec3(0.0, uTime * 0.018, cellSeed * 0.6)) * 4.2 * dream;
    }
  }

  float tile = uTile * (1.0 + uDream * 1.6 * cellSeed);
  vec3 position = flow + (uRight * aCell.x + uUp * aCell.y) * tile;

  float isHover = step(abs(aWork - uHover), 0.5);
  float inEra = mix(1.0,
    smoothstep(uYearWindow.x - 30.0, uYearWindow.x, aYear) *
    (1.0 - smoothstep(uYearWindow.y, uYearWindow.y + 30.0, aYear)),
    uYearFade);

  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // Opaque pigment needs depth priority: works outside the era fall to the back and the
  // recalled work comes to the front, so nothing hides what the viewer asked to see.
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.999, (1.0 - inEra) * (1.0 - isHover));
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.999, isHover);

  float size = uPointSize * (1.0 + isHover * uHasHover * 1.4) * (0.85 + uDream * 0.35 * cellSeed);
  gl_PointSize = max(1.0, size * uPixelRatio * uViewScale * (60.0 / -mv.z));
  vSize = gl_PointSize;

  vColor = aColor;
  vGlow = isHover;
  vDepth = -mv.z;
  vAlpha = mix(0.035, 1.0, inEra) * (0.86 + 0.14 * sin(uTime * 0.6 + aSeed * 40.0));
}
`;

export const fragmentShader = /* glsl */ `
uniform float uIntensity;
uniform float uHasHover;
uniform float uChroma;    // 1 = the stored colour, above 1 pushes each pigment away from its own grey
uniform float uCameraZ;   // camera distance, the centre of the depth fade
uniform float uDepthFloor; // brightness of the farthest pigment

varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
varying float vDepth;
varying float vSize;

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  // A grain of two or three pixels cut round leaves gaps that read as a mesh. Small grains stay square.
  if (d > mix(0.71, 0.5, smoothstep(2.0, 5.0, vSize))) discard;
  float core = 1.0 - smoothstep(0.0, 0.5, d);

  // The cells are sRGB bytes. Decode them so the output pass does not encode them twice,
  // which washed every pigment toward white.
  vec3 color = srgbToLinear(vColor);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(vec3(0.0), mix(vec3(luma), color, uChroma));
  color = mix(color, vec3(1.0), vGlow * uHasHover * 0.35);

  // Pigment is matter, not light: each grain is an opaque soft dome that darkens with distance.
  float dome = 0.55 + 0.45 * core;
  float depthFade = mix(1.0, uDepthFloor, smoothstep(uCameraZ - 30.0, uCameraZ + 46.0, vDepth));
  float dim = mix(1.0, mix(0.35, 1.8, vGlow), uHasHover);
  gl_FragColor = vec4(color * dome * depthFade * uIntensity * vAlpha * dim, 1.0);
}
`;
