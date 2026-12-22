import { RAIN_LAYER, TEAR_LAYER } from "../pigments.js";
import { AIR, GUSTS } from "./common.js";

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
  gl_Position.z = gl_Position.w;
}
`;

export const skyFragment = /* glsl */ `
${AIR}
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  gl_FragColor = vec4(airColour(vec3(dir.x, abs(dir.y), dir.z)), 1.0);
}
`;

export const waterVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = vec3(position.x + cameraPosition.x, 0.0, position.z + cameraPosition.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

// The reflection was drawn with a mirrored camera, so a point and its reflection share a pixel.
export const waterFragment = /* glsl */ `
${AIR}
${GUSTS}
uniform sampler2D uReflection;
uniform vec2 uResolution;
varying vec3 vWorld;

vec2 wave(vec2 p, vec2 dir, float length, float rate) {
  float phase = TAU * (dot(p, dir) / length + turns(rate));
  return dir * cos(phase + 0.7 * sin(dot(p, dir.yx * vec2(1.0, -1.0)) * TAU / (length * 2.7)));
}

vec2 raindrops(vec2 p) {
  vec2 tilt = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    vec2 q = p * (0.9 + float(layer) * 0.55) + float(layer) * 7.7;
    vec2 cell = floor(q);
    float beat = uTime * 0.9 + hash2(cell).x * 9.0;
    vec2 h = hash2(cell + floor(beat) * 1.37);
    vec2 away = fract(q) - (0.25 + 0.5 * h);
    float distance = length(away);
    float age = fract(beat);
    float ring = (distance - age * 0.42) * 26.0;
    tilt += away / max(distance, 0.02) * sin(ring * 2.0) * exp(-ring * ring * 0.4) * (1.0 - age) * step(h.x, uRain * 1.4);
  }
  return tilt;
}

void main() {
  vec3 toPoint = vWorld - cameraPosition;
  float distance = length(toPoint);
  vec3 toEye = -toPoint / distance;
  float gale = length(uWind);

  vec2 p = vWorld.xz;
  // The swell keeps its headings and the wind only raises it. Turning a wave a kilometre from the
  // origin would sweep it sideways faster than the wind itself.
  vec2 tilt = wave(p, vec2(0.196, 0.981), 5.3, -0.175) * 0.5;
  tilt += wave(p, vec2(-0.447, 0.894), 2.3, -0.302) * 0.32;
  tilt += wave(p, vec2(0.857, 0.514), 0.9, -0.493) * 0.18;
  tilt *= (0.010 + 0.085 * gale * gale + 0.02 * gale) / (1.0 + distance * 0.025);
  tilt += raindrops(p) * 0.05 * uRain / (1.0 + distance * 0.12);
  tilt += gustPush(p) * 0.09;
  // The visitor's own wake.
  float wake = length(p - cameraPosition.xz);
  tilt += normalize(p - cameraPosition.xz + 0.001) * sin(wake * 3.4 - TAU * turns(0.477)) * 0.035 * exp(-wake * 0.33);

  vec2 screen = gl_FragCoord.xy / uResolution;
  vec2 bend = vec2(tilt.x * viewMatrix[0][0] + tilt.y * viewMatrix[2][0], length(tilt) * sign(tilt.x + tilt.y));
  float blur = clamp(gale * 2.2 + distance * 0.004, 0.0, 3.5);
  vec2 at = clamp(screen + bend * vec2(0.5, 0.9), 0.002, 0.998);
  vec3 mirror = textureLod(uReflection, at, blur).rgb * 0.5;
  mirror += textureLod(uReflection, clamp(at + vec2(0.0, 0.006 + 0.02 * gale), 0.002, 0.998), blur + 0.6).rgb * 0.25;
  mirror += textureLod(uReflection, clamp(at - vec2(0.0, 0.006 + 0.02 * gale), 0.002, 0.998), blur + 0.6).rgb * 0.25;

  float graze = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 3.0);
  vec3 deep = mix(vec3(0.003, 0.004, 0.012), vec3(0.52, 0.57, 0.60), uDaylight);
  vec3 colour = mix(deep, mirror, mix(0.42, 0.97, graze));

  // Wind drags torn white across the surface once it is strong enough to break it.
  vec2 streak = (p - uBlown * 0.25) * vec2(0.06, 0.02);
  float foam = texture(uPigments, vec3(streak, ${TEAR_LAYER}.0)).g;
  foam = smoothstep(0.62, 0.8, foam) * smoothstep(0.28, 0.85, gale) * exp(-distance * 0.012);
  colour = mix(colour, mix(vec3(0.16, 0.2, 0.5), vec3(0.95), uDaylight), foam * 0.75);

  gl_FragColor = vec4(throughAir(colour, toPoint), 1.0);
}
`;

export const rainVertex = /* glsl */ `
${AIR}
attribute float aDrop;
varying vec3 vWorld;
varying vec2 vStroke;
flat varying vec4 vDrop;

const vec3 BOX = vec3(40.0, 24.0, 40.0); // uBlown starts again after a whole number of boxes

void main() {
  vec4 h = hash4(vec2(aDrop, 4.2));
  float fall = 9.0 + h.w * 7.0;
  vec3 slope = normalize(vec3(uWind.x * 9.0, -fall, uWind.y * 9.0));
  vec3 origin = h.xyz * BOX + vec3(uBlown.x, -BOX.y * turns(fall / BOX.y), uBlown.y);
  vec3 centre = cameraPosition + vec3(0.0, 9.0, 0.0);
  vec3 world = centre + mod(origin - centre, BOX) - BOX * 0.5;
  vec3 toEye = normalize(cameraPosition - world);
  vec3 side = normalize(cross(slope, toEye));
  float here = step(h.w * 0.98 + 0.01, uRain * 1.15);
  world += slope * (position.y - 0.5) * (0.7 + h.x * 1.6) + side * position.x * (0.012 + 0.04 * h.y * h.y);
  vWorld = world;
  vStroke = position.xy;
  vDrop = vec4(h.xyz * 5.0, h.w);
  gl_Position = here > 0.5 ? projectionMatrix * viewMatrix * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const rainFragment = /* glsl */ `
${AIR}
varying vec3 vWorld;
varying vec2 vStroke;
flat varying vec4 vDrop;
void main() {
  if (vWorld.y < 0.0) discard;
  vec3 paint = textureLod(uPigments, vec3(vDrop.xy, ${RAIN_LAYER}.0), 3.0).rgb;
  vec3 colour = mix(saturateColour(paint, 1.4) * 1.3, paint * 0.7, uDaylight);
  float alpha = (1.0 - abs(vStroke.x)) * smoothstep(0.0, 0.3, vStroke.y) * (1.0 - smoothstep(0.8, 1.0, vStroke.y));
  gl_FragColor = vec4(throughAir(colour, vWorld - cameraPosition), alpha);
}
`;

export const printVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Near things are torn paper, far things are airbrush. Humidity decides where one becomes the other.
export const printFragment = /* glsl */ `
uniform sampler2D uScene;
uniform highp sampler2D uDepth;
uniform vec2 uResolution;
uniform vec2 uClip;        // near, far
uniform float uVisibility;
uniform float uHumidity;
uniform float uDaylight;
uniform float uGrain;
uniform float uFade;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float metres(vec2 uv) {
  float z = texture2D(uDepth, uv).r * 2.0 - 1.0;
  return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
}

vec3 airbrush(vec2 uv, float lod, float turn) {
  vec2 reach = exp2(lod) * 0.85 / uResolution;
  vec3 sum = textureLod(uScene, uv, lod).rgb * 2.0;
  for (int i = 0; i < 6; i++) {
    float a = turn + float(i) * 1.0471976;
    sum += textureLod(uScene, uv + vec2(cos(a), sin(a)) * reach, lod).rgb;
  }
  return sum / 8.0;
}

void main() {
  float noise = hash(gl_FragCoord.xy + 0.5);
  float distance = metres(vUv);
  float haze = smoothstep(uVisibility * mix(0.55, 0.12, uHumidity), uVisibility * 1.5, distance);
  float lod = haze * mix(2.2, 3.8, uHumidity);
  vec3 colour = lod > 0.05 ? airbrush(vUv, lod, noise * 6.2831853) : textureLod(uScene, vUv, 0.0).rgb;

  vec3 bloom = airbrush(vUv, 4.0, noise * 6.28) * 0.5 + airbrush(vUv, 5.5, noise * 6.28) * 0.5;
  float night = 1.0 - uDaylight;
  bloom = max(bloom - 0.07, 0.0);
  float glare = dot(bloom, vec3(0.3333));
  colour += max(mix(vec3(glare), bloom, 1.7), 0.0) * mix(0.02, 0.42, night);

  // Roll bright paint off instead of clipping it to white.
  float peak = max(colour.r, max(colour.g, colour.b));
  colour *= peak > 0.82 ? (0.82 + 0.18 * (1.0 - exp(-(peak - 0.82) * 2.2))) / peak : 1.0;

  float grain = hash(floor(gl_FragCoord.xy) + fract(uGrain) * 91.7) - 0.5;
  colour *= 1.0 + grain * mix(0.16, 0.075, uDaylight);
  gl_FragColor = vec4(colour * uFade, 1.0);
  #include <colorspace_fragment>
}
`;
