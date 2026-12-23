// Every piece of a stroke is a flat card that faces the viewer and draws a rounded bar of paint on itself.
export const vertexShader = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 corner;
in vec4 from;   // x, y, moment 0 to 1, radius, all but the moment in tag heights
in vec4 to;
in vec3 owner;  // tag, distance along the stroke, whether it is a drip or a fleck
uniform sampler2D uTags;
uniform mat4 modelViewMatrix, projectionMatrix;
uniform vec3 uViewer;
uniform vec2 uYears;
uniform float uMorph, uLive, uStill, uTime, uHover, uHasHover, uWrite, uOutline, uPixels;
uniform vec3 uInks[8];
uniform vec3 uKey, uKeyOfSlowest;
out vec2 vAt;
flat out vec4 vBar; // length, radius, grains a unit, seed
flat out vec3 vInk;
flat out float vFade;

void main() {
  int tag = int(owner.x + 0.5);
  vec4 a = texelFetch(uTags, ivec2(0, tag), 0); // place in the whirl, height
  vec4 d = texelFetch(uTags, ivec2(3, tag), 0); // place on the ball, seconds
  vec4 b = texelFetch(uTags, ivec2(1, tag), 0); // place in the cloud, half its width
  vec4 c = texelFetch(uTags, ivec2(2, tag), 0); // slowness, ink, year, seed
  float held = abs(owner.x - uHover) < 0.5 ? uHasHover : 0.0;
  float other = abs(owner.x - uHover) < 0.5 ? 0.0 : uHasHover;

  vec3 home = mix(mix(a.xyz, d.xyz, uLive), b.xyz, uMorph);
  vec3 outward = normalize(vec3(a.x, -0.22 * length(a.xz), a.z));
  vec3 face = normalize(mix(mix(normalize(mix(outward, normalize(d.xyz), uLive)), normalize(uViewer - home), uMorph), normalize(uViewer - home), held) + vec3(0.0, 0.0, 1e-4));
  vec3 right = normalize(cross(abs(face.y) > 0.995 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0), face));
  vec3 up = cross(face, right);
  float roll = (c.w - 0.5) * 0.42 * (1.0 - held);
  vec3 across = right * cos(roll) + up * sin(roll);
  vec3 above = up * cos(roll) - right * sin(roll);
  float live = uLive * (1.0 - uMorph) * (1.0 - held);
  float size = a.w * mix(mix(0.86, 0.8, uLive), 1.0, uMorph) * (1.0 + 0.55 * held);
  float deep = 1.0 + 1.1 * held + 1.4 * live;

  vec3 p = home + across * (from.x - b.w) * size + above * (0.5 - from.y) * size + face * from.z * deep;
  vec3 q = home + across * (to.x - b.w) * size + above * (0.5 - to.y) * size + face * to.z * deep;
  float radius = from.w * size;

  // In Live every hand writes in its own seconds, rests, wipes the tag from its start and begins again.
  float rest = 7.0;
  float wipe = 0.35 * d.w;
  float now = mod(uTime + c.w * 97.0, d.w + rest + wipe);
  float head = now / d.w;
  float tail = (now - d.w - rest) / wipe;
  float wet = step(from.z, head) * step(tail, from.z);
  wet *= 1.0 + 0.55 * exp(-max(head - from.z, 0.0) * d.w * 3.0);
  radius *= mix(1.0, mix(wet, 1.0, uStill), live);
  radius *= mix(1.0, step(from.z, uWrite), held);
  if (c.z < uYears.x - 0.5 || c.z > uYears.y + 0.5) radius = 0.0;
  float key = uOutline * (owner.z > 0.5 ? 0.0 : 1.0);
  float wide = radius * (1.0 + 0.34 * key);

  vec4 v = modelViewMatrix * vec4(p, 1.0);
  vec4 w = modelViewMatrix * vec4(q, 1.0);
  vec2 along = w.xy - v.xy;
  float span = length(along);
  along = span > 1e-4 ? along / span : vec2(1.0, 0.0);
  float reach = wide * 1.16;
  float s = corner.x * 0.5 + 0.5;
  vec4 at = mix(v, w, s);
  at.xy += along * corner.x * reach + vec2(-along.y, along.x) * corner.y * reach;
  gl_Position = projectionMatrix * at;
  vec4 back = projectionMatrix * vec4(at.xy, at.z - key * radius * 0.85, 1.0);
  gl_Position.z = back.z / back.w * gl_Position.w;
  gl_Position.z = mix(gl_Position.z, gl_Position.z * 0.05 - gl_Position.w * 0.94, step(0.02, held));
  if (radius <= 0.0 || (uOutline > 0.5 && key < 0.5)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);

  float scale = uPixels * projectionMatrix[1][1] * 0.5 / max(-at.z, 0.1);
  vAt = vec2(mix(-reach, span + reach, s), corner.y * reach);
  vBar = vec4(span, wide, exp2(floor(log2(clamp(scale * 0.8, 2.0, 40.0)))), c.w * 91.0 + owner.y);
  float far = smoothstep(length(uViewer) - 24.0, length(uViewer) + 34.0, -at.z);
  vFade = max(far * 0.62 * (1.0 - held), other * 0.86);
  vInk = uOutline > 0.5 ? (c.y < 0.5 ? uKeyOfSlowest : uKey) : uInks[int(c.y + 0.5)];
}
`;

export const fragmentShader = /* glsl */ `
precision highp float;
in vec2 vAt;
flat in vec4 vBar;
flat in vec3 vInk;
flat in float vFade;
uniform vec3 uBack;
out vec4 color;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13 + p.y * 3.7);
}

void main() {
  float a = vAt.x - clamp(vAt.x, 0.0, vBar.x);
  float d = length(vec2(a, vAt.y)) / vBar.y;
  float grain = hash(floor(vAt * vBar.z) + floor(vBar.w * 53.0));
  // The can leaves a solid middle and a speckled edge.
  float edge = 0.92 + 0.2 * grain * grain;
  float solid = clamp((edge - d) / max(fwidth(d), 1e-3) + 0.5, 0.0, 1.0);
  if (solid < 0.04) discard;
  vec3 ink = vInk * (1.0 + 0.07 * (grain - 0.5));
  color = vec4(mix(ink, uBack, vFade), solid);
}
`;
