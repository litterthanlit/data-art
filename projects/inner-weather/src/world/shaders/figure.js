import { RAIN_LAYER, TEAR_LAYER } from "../pigments.js";
import { AIR, GUSTS } from "./common.js";

// Reading one day's spine. uPath and uHours have a column per hour and a row per day.
const SPINE = /* glsl */ `
uniform highp sampler2D uPath;   // x, y, z, twist
uniform highp sampler2D uHours;  // humidity, wind, rain, temperature, all 0..1
uniform highp sampler2D uDays;   // [x, z, size, painting] [across.x, across.z, second painting, seed]
uniform float uSway;

vec4 hourPoint(int hour, int day) { return texelFetch(uPath, ivec2(clamp(hour, 0, 23), day), 0); }

vec4 spine(float t, int day) {
  float at = clamp(t, 0.0, 1.0) * 23.0;
  int i = int(min(floor(at), 22.0));
  float f = at - float(i);
  vec4 a = hourPoint(i - 1, day), b = hourPoint(i, day), c = hourPoint(i + 1, day), d = hourPoint(i + 2, day);
  return 0.5 * ((2.0 * b) + (c - a) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (3.0 * b - a - 3.0 * c + d) * f * f * f);
}

vec4 hourWeather(float t, int day) {
  float at = clamp(t, 0.0, 1.0) * 23.0;
  int i = int(floor(at));
  return mix(texelFetch(uHours, ivec2(i, day), 0), texelFetch(uHours, ivec2(min(i + 1, 23), day), 0), at - float(i));
}

// Paint gives way around the visitor and billows as a gust goes through it.
vec3 giveWay(vec3 world, float t) {
  vec2 away = world.xz - cameraPosition.xz;
  float near = 1.0 - smoothstep(1.0, 7.0, length(vec3(away, (world.y - 2.0) * 0.6)));
  world.xz += normalize(away + 0.001) * near * 2.6;
  world.xz += gustPush(world.xz) * (0.4 + 2.6 * t);
  return world;
}
`;

export const strokeVertex = /* glsl */ `
${AIR}
${GUSTS}
${SPINE}
attribute vec2 aStrand; // day, strand

varying vec3 vWorld;
varying vec3 vAcross;       // metres across the stroke, metres along it, width
varying float vT;
flat varying vec4 vPaint;   // painting, texture offset xy, texture angle
flat varying vec2 vBrush;   // kind, size of the day
varying vec4 vHour;

// offset across the spine, width, first hour, last hour
const vec4 STRANDS[8] = vec4[8](
  vec4( 0.00, 1.00, 0.00, 1.00),
  vec4( 0.62, 0.62, 0.05, 0.86),
  vec4(-0.90, 0.050, 0.00, 0.97),
  vec4(-0.70, 0.44, 0.12, 0.94),
  vec4( 0.35, 0.060, 0.06, 1.00),
  vec4( 1.05, 0.26, 0.28, 1.00),
  vec4(-1.20, 0.13, 0.10, 0.74),
  vec4( 1.35, 0.035, 0.00, 0.88)
);
// 0 paint, 1 ink, 2 chalk
const int KINDS[8] = int[8](0, 0, 1, 0, 2, 0, 1, 0);

void main() {
  int day = int(aStrand.x + 0.5);
  int strand = int(aStrand.y + 0.5);
  vec4 place = texelFetch(uDays, ivec2(0, day), 0);
  vec4 manner = texelFetch(uDays, ivec2(1, day), 0);
  vec4 h = hash4(vec2(manner.w * 61.0, aStrand.y * 7.3 + 1.7));
  vec4 s = STRANDS[strand % 8];
  float round = float(strand / 8); // large storms go round the table again, wider each time
  float size = place.z;

  float t = mix(s.z + h.x * 0.05, s.w - h.y * 0.05, position.y);
  vec4 p = spine(t, day);
  vec3 tangent = normalize(spine(t + 0.012, day).xyz - spine(t - 0.012, day).xyz + vec3(0.0, 1e-4, 0.0));
  vec3 across = vec3(manner.x, 0.0, manner.y);
  across = normalize(across - tangent * dot(across, tangent));
  vec3 outward = cross(tangent, across);

  vec4 weather = hourWeather(t, day);
  float turn = p.w * 1.6 + (h.z - 0.5) * 2.2 + round * 1.9 + t * (h.w - 0.5) * 5.0;
  vec3 side = across * cos(turn) + outward * sin(turn);
  vec3 face = cross(side, tangent);

  float breath = TAU * turns((0.25 + size * 0.28) / TAU);
  float spread = (1.5 + round * 2.4) * pow(size, 0.9);
  float orbit = turn * 0.6 + h.y * TAU;
  vec3 offset = (across * cos(orbit) + outward * sin(orbit)) * s.x * spread * (0.45 + t * 1.25);
  offset += face * sin(t * 9.0 - breath + h.x * TAU) * uSway * (0.06 + weather.y * 0.9) * t * size;

  // Humid hours load the brush and make the stroke wide. Pressure of the hand comes from the wind.
  float brush = s.y * pow(size, 1.05) * mix(1.8, 7.0, weather.x * weather.x) * (0.65 + 0.9 * weather.y);
  float taper = smoothstep(0.0, 0.10, position.y) * (1.0 - smoothstep(0.55, 1.0, position.y) * 0.85);
  float width = max(brush * (0.12 + taper), 0.035 * pow(size, 0.5));

  float v = position.x;
  vec3 world = vec3(place.x, 0.0, place.y) + p.xyz + offset;
  world += side * v * width * 0.5 + face * (v * v - 0.35) * width * 0.24;
  world = giveWay(world, t);

  vWorld = world;
  vT = t;
  vHour = weather;
  vAcross = vec3(v * width, position.y * (6.0 + 15.0 * size), width);
  float painting = (strand % 8 == 3 || strand % 8 == 5) ? manner.z : place.w;
  if (weather.z > 0.3 && strand % 8 == 5) painting = ${RAIN_LAYER}.0;
  vPaint = vec4(painting, h.xy * 7.0, (h.z - 0.5) * 1.4);
  vBrush = vec2(float(KINDS[strand % 8]), size);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const strokeFragment = /* glsl */ `
${AIR}
uniform float uClock;
uniform float uMirrored;

varying vec3 vWorld;
varying vec3 vAcross;
varying float vT;
flat varying vec4 vPaint;
flat varying vec2 vBrush;
varying vec4 vHour;

void main() {
  if (vWorld.y < 0.0) discard;
  // Dividing here, not per vertex, keeps the paint straight where a stroke narrows.
  float width = vAcross.z;
  float v = vAcross.x / width;
  float along = vAcross.y;
  float cover = clamp(0.13 * sqrt(max(width, 0.2)), 0.05, 0.32);

  // Tear the edge with the artist's own ink. Dry air means a dry brush, and the load runs out.
  float torn = texture(uPigments, vec3(vec2(v * cover * 0.8, along * 0.010) + vPaint.yz + 3.1, ${TEAR_LAYER}.0)).g;
  float fine = texture(uPigments, vec3(vec2(v * cover * 2.6, along * 0.022) + vPaint.zy, ${TEAR_LAYER}.0)).g;
  float dryness = mix(0.85, 0.25, vHour.x) + smoothstep(0.45, 1.0, vT) * 0.45;
  bool line = vBrush.x > 0.5 || width < 0.3;
  float load = (1.0 - abs(v)) * 1.7 + 0.16 - (torn * 0.62 + fine * 0.38) * dryness * (line ? 0.55 : 1.0);
  float soft = max(fwidth(load), 0.002);
  float alpha = clamp(load / soft + 0.5, 0.0, 1.0);
  if (alpha < mix(0.02, 0.5, uMirrored)) discard;

  vec2 uv = vec2(v * cover, along * 0.021);
  float c = cos(vPaint.w), s = sin(vPaint.w);
  mat2 lean = mat2(c, -s, s, c);
  vec2 flow = lean * vec2(0.0, 0.002 + vBrush.y * 0.0021);
  uv = lean * uv - 2.0 * vec2(turns(flow.x * 0.5), turns(flow.y * 0.5)) + vPaint.yz;
  bool back = gl_FrontFacing == (uMirrored > 0.5);
  if (back) uv = uv.yx + 0.37;
  vec3 paint = texture(uPigments, vec3(uv, vPaint.x), -0.4).rgb;

  // Ridges the bristles leave behind, lit by the sun or by the paint itself at night.
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 toEye = normalize(cameraPosition - vWorld);
  if (dot(normal, toEye) < 0.0) normal = -normal;
  float ridge = texture(uPigments, vec3(vec2(v * cover * 4.0, along * 0.004) + vPaint.zy, ${TEAR_LAYER}.0)).g - 0.5;
  normal = normalize(normal + ridge * 0.35);
  float facing = dot(normal, toEye);
  float fold = mix(0.55, 1.08, smoothstep(0.0, 0.75, facing));
  float lit = 0.5 + 0.5 * dot(normal, uSunDir);
  vec3 keyDir = normalize(mix(vec3(-uSunDir.x, 0.7, -uSunDir.z), uSunDir + vec3(0.0, 0.25, 0.0), smoothstep(-0.1, 0.1, uSunDir.y)));
  float gloss = pow(max(dot(reflect(-keyDir, normal), toEye), 0.0), 38.0) * (0.10 + 0.5 * vHour.z + 0.28 * vHour.x);

  vec3 colour = saturateColour(paint, 1.18) * fold * mix(1.0, 0.78 + 0.34 * lit, uDaylight);
  if (vBrush.x > 1.5) colour = vec3(0.94, 0.95, 0.93) * mix(0.75, 1.0, fold);
  else if (vBrush.x > 0.5) colour = mix(vec3(0.05, 0.10, 0.92) * 1.3, vec3(0.012, 0.011, 0.018), uDaylight);

  // The hour the world is in climbs every day at once.
  float now = abs(vT * 23.0 - uClock);
  float glow = exp(-now * now * 0.55);
  colour *= mix(1.18 + glow * 1.9, 1.0 + glow * 0.12, uDaylight);
  colour += gloss * mix(vec3(0.5, 0.55, 0.9), vec3(1.0, 0.97, 0.9), uDaylight);

  gl_FragColor = vec4(throughAir(colour, vWorld - cameraPosition), alpha);
}
`;

// Droplets thrown off the strokes, carried by that hour's wind.
export const splatterVertex = /* glsl */ `
${AIR}
${GUSTS}
${SPINE}
attribute vec2 aStrand; // day, droplet

varying vec3 vWorld;
varying vec2 vDisc;
flat varying vec4 vDrop; // painting, uv xy, seed

void main() {
  int day = int(aStrand.x + 0.5);
  vec4 place = texelFetch(uDays, ivec2(0, day), 0);
  vec4 manner = texelFetch(uDays, ivec2(1, day), 0);
  vec4 h = hash4(vec2(manner.w * 83.0, aStrand.y * 3.1 + 0.7));
  vec4 k = hash4(vec2(aStrand.y * 5.7, manner.w * 29.0));
  float t = 0.08 + h.x * 0.9;
  vec4 p = spine(t, day);
  vec4 weather = hourWeather(t, day);
  vec3 blown = normalize(spine(t + 0.03, day).xyz - spine(t - 0.03, day).xyz + 1e-4);

  float life = fract(h.y + turns(0.012 + weather.y * 0.07) * uSway);
  vec3 scatter = (k.xyz - 0.5) * (1.2 + 3.4 * place.z);
  vec3 world = vec3(place.x, 0.0, place.y) + p.xyz + scatter * (0.35 + life);
  world += vec3(blown.x, blown.y * 0.25, blown.z) * life * (2.0 + 13.0 * weather.y * place.z);
  world.y = mix(world.y, abs(world.y) * (1.0 - life), weather.z);
  world = giveWay(world, t);

  float grain = pow(h.z, 9.0) * 0.36 * sqrt(place.z) + 0.018;
  grain *= smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.75, 1.0, life));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  world += (right * position.x + up * position.y * (1.0 + 1.8 * weather.z)) * grain;

  vWorld = world;
  vDisc = position.xy;
  vDrop = vec4(k.w < 0.3 ? manner.z : place.w, h.xw * 5.0, k.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const splatterFragment = /* glsl */ `
${AIR}
varying vec3 vWorld;
varying vec2 vDisc;
flat varying vec4 vDrop;

void main() {
  if (vWorld.y < 0.0) discard;
  // A blot of the artist's ink, not a disc.
  float blot = textureLod(uPigments, vec3(vDisc * 0.035 + vDrop.yz, ${TEAR_LAYER}.0), 1.0).g;
  vec2 slant = vDisc * vec2(1.0, 0.7 + 0.8 * vDrop.w);
  float edge = 0.86 - blot * 0.42 - length(slant);
  float alpha = clamp(edge / max(fwidth(edge), 0.002) + 0.5, 0.0, 1.0);
  if (alpha < 0.02) discard;
  vec3 paint = textureLod(uPigments, vec3(vDrop.yz, vDrop.x), 4.0).rgb;
  vec3 colour = saturateColour(paint, 1.5) * mix(1.5, 1.0, uDaylight);
  gl_FragColor = vec4(throughAir(colour, vWorld - cameraPosition), alpha);
}
`;
