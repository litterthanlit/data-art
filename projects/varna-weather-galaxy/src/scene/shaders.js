// Every hour is a short stretch of thread, drawn as a few grains between it and the hour after. The first
// half of the grains keep to the thread and the rest hang around it as dust, further out in humid air.
export const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uMorph;        // 0 = galaxy, 1 = climb
uniform float uStorm;        // 0 = the thread holds, 1 = every hour blows away on its own wind
uniform float uHours;
uniform float uGrains;
uniform float uReader;       // the hour being read now
uniform float uTrail;        // hours the light behind the reader lasts
uniform float uHover;        // the recalled day, -1 for none
uniform float uHasHover;     // eases 0 to 1 while a day is recalled
uniform vec2 uWindow;        // hours that stay lit when a year is chosen
uniform float uWindowed;     // eases 0 to 1 when a year is chosen
uniform vec4 uLens;          // which measure sets the colour: temperature, humidity, pressure, wind
uniform float uRainLens;     // or rain
uniform vec3 uRamp[5];
uniform float uSize;
uniform float uPixelRatio;
uniform float uViewScale;    // viewport height / 900
uniform vec2 uViewport;      // in device pixels
uniform float uCameraZ;
uniform float uPaper;        // 0 = light in the dark, 1 = ink on paper

attribute vec3 aGalaxyNext;
attribute vec3 aClimb;
attribute vec3 aClimbNext;
attribute vec4 aWeather;     // temperature, humidity, pressure, wind, each 0 to 1
attribute vec3 aAir;         // rain 0 to 1, then the direction the wind blows
attribute float aGrain;

varying vec3 vLight;
varying float vAlpha;
varying vec2 vStreak;        // the streak across the sprite, as a share of its size
varying float vWidth;

const float PI = 3.14159265;

uvec3 scramble(uvec3 v) {    // PCG3D, Jarzynski and Olano 2020
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}

vec3 chance(uint salt) {
  return vec3(scramble(uvec3(uint(gl_VertexID), uint(aGrain), salt))) / 4294967295.0;
}

vec3 ramp(float x) {
  float step_ = clamp(x, 0.0, 1.0) * 4.0;
  int i = int(min(step_, 3.0));
  return mix(uRamp[i], uRamp[i + 1], step_ - float(i));
}

void main() {
  float hour = float(gl_VertexID);
  float humidity = aWeather.y;
  float wind = aWeather.w;
  float rain = aAir.x;
  vec3 a = chance(1u);
  vec3 b = chance(2u);
  float dust = step(uGrains * 0.5, aGrain);

  // The galaxy unspools into the climb from the inside out.
  float along = (aGrain + a.x) / uGrains;
  float climb = smoothstep(0.0, 1.0, clamp(uMorph * 1.6 - 0.6 * hour / uHours, 0.0, 1.0));
  vec3 p = mix(mix(position, aGalaxyNext, along), mix(aClimb, aClimbNext, along), climb);

  float mist = smoothstep(0.65, 1.0, humidity);
  vec3 scatter = (b * 2.0 - 1.0) * (0.35 + 0.65 * a.y);
  p += scatter * mix(0.04 + mist * 0.1, 0.35 + mist * 0.95, dust);

  // Wind carries each grain off and returns it. Rain falls as it goes.
  vec3 blow = vec3(aAir.y, 0.0, aAir.z);
  float ride = fract(uTime * (0.05 + 0.13 * wind) + a.z);
  float reach = wind * (0.55 + uStorm * uStorm * 15.0);
  p += blow * reach * ride;
  p.y += uStorm * reach * ride * (a.y - 0.4) * 0.55;
  p.y -= rain * ride * (0.5 + uStorm * 8.0);
  float away = mix(1.0, sin(ride * PI), clamp(reach * 0.5 + rain * uStorm, 0.0, 1.0));

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  vec3 pull = blow * wind * (0.12 + uStorm * 1.7) - vec3(0.0, rain * (0.25 + uStorm * 1.6), 0.0);
  vec4 tip = projectionMatrix * modelViewMatrix * vec4(p + pull, 1.0);
  vec2 across = (tip.xy / tip.w - gl_Position.xy / gl_Position.w) * 0.5 * uViewport;
  float far = length(across);
  float streak = min(far, 26.0 * uPixelRatio);

  float held = step(abs(floor(hour / 24.0) - uHover), 0.5) * uHasHover;
  float behind = uReader - hour;
  float trail = step(0.0, behind) * exp(-max(behind, 0.0) / uTrail);

  float width = uSize * mix(1.0, 0.8, dust) * (1.0 + rain * 0.5 + held * 1.1 + trail * 0.6);
  width *= uPixelRatio * uViewScale * (60.0 / -mv.z);
  float shown = max(width, 1.25 * uPixelRatio);
  gl_PointSize = shown + streak;
  vWidth = shown / gl_PointSize;
  vStreak = far > 0.0 ? vec2(across.x, -across.y) / far * (streak / gl_PointSize) : vec2(0.0);

  float value = dot(aWeather, uLens) + rain * uRainLens;
  float inYear = step(uWindow.x, hour) * step(hour, uWindow.y - 0.5);
  float lit = mix(1.0, mix(0.07, 1.25, inYear), uWindowed);
  lit *= mix(1.0, mix(0.3, 2.6, held), uHasHover);
  float depth = mix(1.0, 0.34, smoothstep(uCameraZ - 32.0, uCameraZ + 40.0, -mv.z));

  vec3 light = ramp(value) * lit * depth;
  light += vec3(0.55, 0.76, 1.0) * rain * 0.55 * lit * depth;
  light += vec3(1.0, 0.82, 0.58) * trail * 1.3;
  vec3 ink = mix(ramp(value), vec3(0.02, 0.09, 0.5), rain * 0.5);
  ink = mix(ink, vec3(0.01, 0.008, 0.006), trail * 0.85);
  vLight = mix(light, ink, uPaper);
  // A streak spreads the same light over more pixels, and a grain under a pixel holds less of it.
  float spread = shown / (shown + streak * 0.55);
  vAlpha = away * mix(0.85, 0.3, dust) * min(1.0, width / shown) * spread * mix(1.0, 0.45, uWindowed * (1.0 - inYear));
  float laid = vAlpha * min(1.0, max(lit * sqrt(depth), trail));  // where light would dim, ink thins
  vAlpha = mix(vAlpha, laid * (2.0 - laid), uPaper);
}
`;

export const fragmentShader = /* glsl */ `
uniform float uVeil;  // 0 = pure light that adds up to white, 1 = pigment that covers what is behind it
uniform float uPaper;

varying vec3 vLight;
varying float vAlpha;
varying vec2 vStreak;
varying float vWidth;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  float reach = dot(vStreak, vStreak);
  float t = reach > 0.0 ? clamp(dot(q, vStreak) / reach, -0.5, 0.5) : 0.0;
  float d = length(q - vStreak * t) / (vWidth * 0.5);
  float grain = 1.0 - smoothstep(0.35, 1.0, d);
  if (grain <= 0.0) discard;
  float alpha = grain * vAlpha;
  vec3 color = linearToOutputTexel(vec4(vLight, 1.0)).rgb;
  color = mix(color, sqrt(color), uPaper);  // two layers of ink make its full colour, more go deeper
  gl_FragColor = vec4(color * alpha, alpha * uVeil);
}
`;
