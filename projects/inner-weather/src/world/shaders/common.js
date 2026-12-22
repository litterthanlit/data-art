import { DUSK_LAYER } from "../pigments.js";

// uTime starts again after this many seconds, so it never grows too large for a 32-bit float.
export const PERIOD = 3600;
// uBlown starts again after this many metres.
export const BLOWN_PERIOD = 400;

// Shared by every material, so the air, the water and the fog are always the same colour.
export const AIR = /* glsl */ `
uniform mediump sampler2DArray uPigments;
uniform float uTime;
uniform float uDaylight;   // 0 night, 1 full day
uniform float uTwilight;   // 1 while the sun crosses the horizon
uniform vec3 uSunDir;
uniform vec2 uWind;        // where the wind blows to, 1 is a gale
uniform vec2 uBlown;       // metres the wind has carried the rain and foam so far
uniform float uHumidity;   // 0..1
uniform float uRain;       // 0..1
uniform float uVisibility; // metres
uniform vec3 uSkyLayers;   // painting now, painting next, mix

const float TAU = 6.2831853;

// Turns completed at this many turns a second, rounded so that uTime can start again unseen.
// The rate must be the same for a whole figure: if neighbours differ, they drift apart for ever.
float turns(float rate) { return uTime * floor(rate * ${PERIOD}.0 + 0.5) / ${PERIOD}.0; }

float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec2 hash2(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}
vec4 hash4(vec2 p) { return vec4(hash2(p), hash2(p + 19.19)); }

vec3 saturateColour(vec3 c, float amount) {
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return max(vec3(0.0), mix(vec3(grey), c, amount));
}

// A painting dragged down the sky: colour changes with the compass, barely with height.
vec3 smear(float turn, float height, float layer) {
  vec2 uv = vec2(turn * 2.0 + 2.0 * turns(0.0003), 0.35 + height * 0.22);
  vec3 broad = textureLod(uPigments, vec3(uv, layer), 6.3).rgb;
  vec3 drag = textureLod(uPigments, vec3(uv.x * 3.0, uv.y * 0.35, layer), 4.2).rgb;
  return mix(broad, drag, 0.35);
}

vec3 airColour(vec3 dir) {
  float turn = atan(dir.z, dir.x) / TAU;
  float height = max(dir.y, 0.0);
  vec3 paint = mix(smear(turn, height, uSkyLayers.x), smear(turn, height, uSkyLayers.y), uSkyLayers.z);
  vec3 dusk = textureLod(uPigments, vec3(turn * 2.0, 0.25 + height * 0.5, ${DUSK_LAYER}.0), 5.0).rgb;

  vec3 paper = vec3(0.875, 0.905, 0.915);
  vec3 night = vec3(0.004, 0.005, 0.016);
  float low = exp(-height * 5.0);

  vec3 day = mix(paper, saturateColour(paint, 1.25), 0.10 + 0.34 * smoothstep(0.05, 0.8, height));
  vec3 dark = night + saturateColour(paint, 1.6) * (0.006 + 0.075 * exp(-height * 9.0));
  vec3 air = mix(dark, day, uDaylight);
  vec3 burn = mix(saturateColour(dusk, 1.35), saturateColour(paint, 1.4), 0.3);
  air = mix(air, burn, uTwilight * (0.30 + 0.62 * low));

  float toSun = max(dot(dir, uSunDir), 0.0);
  float halo = pow(toSun, mix(60.0, 14.0, uHumidity));
  float disc = smoothstep(mix(0.9992, 0.9965, uHumidity), 0.9998, toSun) * step(-0.09, uSunDir.y);
  vec3 sun = mix(vec3(1.0, 0.16, 0.03), vec3(1.0, 0.93, 0.80), smoothstep(0.0, 0.45, uSunDir.y));
  float up = smoothstep(-0.14, 0.03, uSunDir.y);
  air += sun * up * (halo * (0.16 + 0.55 * uTwilight) + disc * 2.4);
  return mix(air, air * vec3(0.72, 0.76, 0.82), uRain * 0.55);
}

vec3 throughAir(vec3 colour, vec3 toPoint) {
  float distance = length(toPoint);
  float veil = 1.0 - exp(-pow(distance / uVisibility, 1.7));
  if (veil < 0.004) return colour;
  vec3 dir = toPoint / max(distance, 0.001);
  return mix(colour, airColour(normalize(vec3(dir.x, max(dir.y, 0.0), dir.z))), veil);
}
`;

// Rings that spread from a touch. xy place, z age in seconds, w strength.
export const GUSTS = /* glsl */ `
uniform vec4 uGusts[4];

vec2 gustPush(vec2 place) {
  vec2 push = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 away = place - uGusts[i].xy;
    float distance = length(away);
    float ring = (distance - uGusts[i].z * 22.0) / 7.0;
    push += away / max(distance, 0.5) * exp(-ring * ring) * uGusts[i].w * exp(-uGusts[i].z * 0.45);
  }
  return push;
}
`;
