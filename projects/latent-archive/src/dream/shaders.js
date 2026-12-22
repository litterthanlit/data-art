import { packLight } from "../../../../shared/Glow.js";
import { flow } from "../../../../shared/flow.js";

// A current that folds what it carries into veils. The cross product of two noises' slopes never bunches
// up or thins out, and both slopes come from one walk over the simplex grid (after Gustavson and McEwan's
// psrdnoise, 2022), for about a third of the work of a full curl.
const veil = /* glsl */ `
vec4 permute(vec4 x) { return mod((x * 34.0 + 10.0) * x, 289.0); }

vec3 slope(vec4 turn, vec4 z, vec4 w3, vec4 w4, vec3 x0, vec3 x1, vec3 x2, vec3 x3) {
  vec4 flat_ = sqrt(max(vec4(0.0), 1.0 - z * z));
  vec4 gx = cos(turn) * flat_, gy = sin(turn) * flat_;
  vec3 g0 = vec3(gx.x, gy.x, z.x), g1 = vec3(gx.y, gy.y, z.y), g2 = vec3(gx.z, gy.z, z.z), g3 = vec3(gx.w, gy.w, z.w);
  vec4 fall = -8.0 * w3 * vec4(dot(g0, x0), dot(g1, x1), dot(g2, x2), dot(g3, x3));
  return fall.x * x0 + fall.y * x1 + fall.z * x2 + fall.w * x3 + w4.x * g0 + w4.y * g1 + w4.z * g2 + w4.w * g3;
}

vec3 veil(vec3 v) {
  vec3 i = floor(v + dot(v, vec3(1.0 / 3.0)));
  vec3 x0 = v - i + dot(i, vec3(1.0 / 6.0));
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g, l.zxy);
  vec3 i2 = max(g, l.zxy);
  vec3 x1 = x0 - i1 + 1.0 / 6.0;
  vec3 x2 = x0 - i2 + 1.0 / 3.0;
  vec3 x3 = x0 - 0.5;
  i = mod(i, 289.0);
  vec4 h = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec4 w = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 w3 = w * w * w;
  vec4 w4 = w3 * w;
  vec3 a = slope(h * 3.883222077, 0.9965 - h * 0.00692, w3, w4, x0, x1, x2, x3);
  vec3 b = slope(h * 2.399963 + 1.0, 1.0 - 2.0 * fract(h * 0.618034), w3, w4, x0, x1, x2, x3);
  vec3 way = cross(a, b) * 1764.0;
  return way / (1.0 + 0.3 * length(way));  // where it rushes it is held back, so no grain is flung out
}
`;

// Each vertex is an artwork and each instance one of its sixteen cells of colour.
export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;      // 0 = archive helix, 1 = latent cloud
uniform float uDream;      // 0 = anchored, 1 = full hallucination
uniform float uTile;       // world size of one cell of a miniature
uniform float uPointSize;
uniform float uPixelRatio;
uniform float uViewScale;  // viewport height / 900, keeps density constant across screens
uniform float uHover;      // hovered artwork index, -1 for none
uniform float uHasHover;   // eases 0 to 1 while an artwork is recalled
uniform vec2 uYearWindow;  // visible year range
uniform float uYearFade;   // 0 = show all eras
uniform vec3 uRight;
uniform vec3 uUp;
uniform sampler2D uPigment;
uniform float uIntensity;
uniform float uChroma;     // 1 = the stored colour, above 1 pushes each pigment away from its own grey
uniform float uCameraZ;    // camera distance, the centre of the depth fade
uniform float uDepthFloor; // brightness of the farthest pigment

attribute vec3 aHelix;
attribute vec2 aMeta;      // year, seed

varying vec3 vLight;
varying float vEdge;       // where the grain ends, from its middle

const vec3 KEY = vec3(-0.51, 0.68, 0.53);

${flow}
${veil}

void main() {
  float year = aMeta.x;
  float seed = aMeta.y;
  int cell = gl_InstanceID;
  vec2 place = vec2(float(cell % GRID), float(cell / GRID)) - 0.5 * float(GRID - 1);
  float cellSeed = fract(seed * 17.0 + place.x * 0.37 - place.y * 0.71);

  float morph = smoothstep(0.0, 1.0, clamp(uMorph * 1.25 - seed * 0.25, 0.0, 1.0));
  vec3 anchor = mix(aHelix, position, morph);

  // Mid-morph the pigment lifts off and arcs between the two memories.
  float transit = sin(morph * 3.14159265);
  if (transit > 0.002) anchor += flow(anchor + vec3(seed * 40.0, 0.0, seed * 17.0), uTime * 2.0) * transit * 9.0;

  // Quiet breathing of each miniature.
  float breath = uTime * 0.4 + seed * 25.0;
  anchor += vec3(sin(anchor.y * 0.09 + breath), cos(anchor.z * 0.09 + breath * 0.85), sin(anchor.x * 0.09 - breath * 0.7)) * 0.3;

  // Hallucination: every cell leaves its tile and rides a slow current. Each rides a slightly different
  // one, so the works draw out into veils.
  vec3 p = anchor;
  if (uDream > 0.002) {
    float stride = uDream * (0.55 + 0.45 * cellSeed) * 7.6;
    vec3 own = vec3(0.0, uTime * 0.018, cellSeed * 0.42);
    for (int i = 0; i < 3; i++) p += veil(p * 0.017 + own) * stride;
  }
  p += (uRight * place.x - uUp * place.y) * uTile * (1.0 + uDream * 2.2 * cellSeed);

  float isHover = step(abs(float(gl_VertexID) - uHover), 0.5);
  float inEra = mix(1.0,
    smoothstep(uYearWindow.x - 30.0, uYearWindow.x, year) * (1.0 - smoothstep(uYearWindow.y, uYearWindow.y + 30.0, year)),
    uYearFade);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // Opaque pigment needs depth priority: works outside the era fall to the back and the
  // recalled work comes to the front, so nothing hides what the viewer asked to see.
  gl_Position.z = mix(gl_Position.z, gl_Position.w * 0.999, (1.0 - inEra) * (1.0 - isHover));
  gl_Position.z = mix(gl_Position.z, -gl_Position.w * 0.999, isHover);

  float size = uPointSize * (1.0 + isHover * uHasHover * 1.4) * (0.85 + uDream * (0.4 * cellSeed - 0.18));
  gl_PointSize = max(1.0, size * uPixelRatio * uViewScale * (60.0 / -mv.z));
  // A grain of two or three pixels cut round leaves gaps that read as a mesh. Small grains stay square.
  vEdge = mix(0.71, 0.5, smoothstep(2.0, 5.0, gl_PointSize));

  int texel = gl_VertexID * GRID * GRID + cell;
  vec3 color = texelFetch(uPigment, ivec2(texel % PER_ROW, texel / PER_ROW), 0).rgb;
  color = max(vec3(0.0), mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, uChroma));
  color = mix(color, vec3(1.0), isHover * uHasHover * 0.35);

  // One lamp above and to the left gives the cloud a lit side and a dark one.
  float lamp = 0.55 + 0.6 * smoothstep(-34.0, 34.0, dot(mat3(modelViewMatrix) * p, KEY));
  // Now and then a grain turns and catches it.
  float glint = pow(max(0.0, sin(uTime * (0.5 + 0.7 * cellSeed) + cellSeed * 251.0 + seed * 97.0)), 90.0);
  float depth = mix(1.0, uDepthFloor, smoothstep(uCameraZ - 30.0, uCameraZ + 40.0, -mv.z));
  float dim = mix(1.0, mix(0.3, 1.8, isHover), uHasHover);
  vLight = (color + (color * 2.4 + 0.1) * glint * (0.3 + 0.5 * uDream)) * lamp * depth * uIntensity * mix(0.035, 1.0, inEra) * dim;
}
`;

// Pigment is matter, not light: each grain is an opaque soft dome.
export const fragmentShader = /* glsl */ `
varying vec3 vLight;
varying float vEdge;
${packLight}
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > vEdge) discard;
  gl_FragColor = vec4(packLight(vLight * (1.0 - 0.9 * d)), 1.0);
}
`;
