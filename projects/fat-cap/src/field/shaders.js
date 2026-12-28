// One instance is one piece of a stroke: a solid bar with round ends, standing out from the wall.
export const vertexShader = /* glsl */ `
precision highp float;
in vec4 rim;    // which end, direction from that end's middle, ring: 0 face, 1 wall top, 2 wall foot, 3 back
in vec4 from;   // x, y, moment 0 to 1, radius, in tag heights
in vec4 to;
in vec3 about;  // speed at each end, kind: 0 line, 1 drip, 2 fleck
uniform mat4 modelViewMatrix, projectionMatrix;
uniform mat3 normalMatrix;
uniform vec3 uPlate;        // how far this layer reaches past the line, where it lies, how thick it is
uniform float uLayer, uStretch, uHead, uTail, uWidth, uDeep;
out vec2 vAt;
out float vSpeed;
out float vBelow;
flat out float vKind;
flat out float vRing;
out vec3 vNormal;

void main() {
  bool end = rim.x > 0.5;
  vec4 at = end ? to : from;
  vec2 along = to.xy - from.xy;
  along = length(along) > 1e-5 ? normalize(along) : vec2(1.0, 0.0);
  vec2 out2 = along * rim.y + vec2(-along.y, along.x) * rim.z;

  float radius = at.w * step(at.z, uHead) * step(uTail, at.z + 1e-4);
  float wet = exp(-max(uHead - at.z, 0.0) * 26.0) * step(uHead, 0.999);
  radius *= 1.0 + 0.35 * wet;
  radius *= mix(1.0, 0.8, uStretch);
  bool backing = uLayer > 1.5;
  if (backing) radius *= 1.0 - smoothstep(0.0, 0.35, uStretch);
  if (radius > 0.0) radius += uPlate.x * (about.z > 0.5 ? 0.35 : 1.0) * (backing ? 1.0 - smoothstep(0.0, 0.35, uStretch) : 1.0);
  if (about.z > 1.5 && uLayer > 0.5) radius = 0.0;

  // The later the hand came by, the further out the paint lies.
  float reach = mix(0.34, 1.5, uStretch);
  float lies = at.z * reach - uStretch * reach * 0.5;
  // The round ends lean with the stroke, so its face is one slope and not a flight of steps.
  float length2 = length(to.xy - from.xy);
  if (length2 > 1e-4) lies += clamp((to.z - from.z) * reach / length2, -1.6, 1.6) * rim.y * radius * (1.0 - smoothstep(0.02, 0.2, abs(to.z - from.z)));
  float top = backing ? uPlate.y - uDeep : lies + uPlate.y;
  float foot = uLayer > 0.5 ? top - uPlate.z : mix(-uDeep, lies - 0.16, smoothstep(0.0, 0.3, uStretch));
  if (about.z > 1.5) foot = top - 0.02;
  float z = rim.w < 1.5 ? top : foot;

  vec2 place = at.xy + out2 * radius;
  vAt = place;
  vSpeed = end ? about.y : about.x;
  vBelow = top - z;
  vKind = about.z;
  vRing = rim.w;
  vec3 normal = rim.w < 0.5 ? vec3(0.0, 0.0, 1.0) : rim.w > 2.5 ? vec3(0.0, 0.0, -1.0) : vec3(out2.x, -out2.y, 0.0);
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(place.x - uWidth * 0.5, 0.5 - place.y, z, 1.0);
  if (radius <= 0.0 || from.z > uHead || to.z < uTail) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const fragmentShader = /* glsl */ `
precision highp float;
in vec2 vAt;
in float vSpeed;
in float vBelow;
flat in float vKind;
flat in float vRing;
in vec3 vNormal;
uniform vec3 uFill[3];
uniform vec3 uSide, uFlat;
uniform float uLayer;
out vec4 color;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13 + p.y * 3.7);
}

float cloud(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec3 n = normalize(vNormal);
  float grain = hash(floor(vAt * 420.0));
  vec3 ink;
  if (uLayer > 0.5) {
    ink = uFlat * (0.97 + 0.06 * grain);
    if (vRing > 0.5 && vBelow > 0.016) ink *= 0.72;
  } else if (vRing > 0.5 && vKind < 1.5 && vBelow > 0.016) {
    ink = uSide * (0.88 + 0.34 * n.y + 0.12 * n.x) * (0.96 + 0.08 * grain);
  } else {
    // Two colours of spray meet as dots, never as a smooth blend.
    float s = clamp(vSpeed + (cloud(vAt * 5.0) - 0.5) * 0.35, 0.0, 1.0) * 2.0;
    float dots = smoothstep(0.15, 0.85, fract(s));
    int i = int(min(floor(s), 1.0));
    ink = mix(uFill[i], uFill[i + 1], s >= 2.0 ? 1.0 : step(grain, dots));
    ink *= 0.97 + 0.05 * cloud(vAt * 26.0);
  }
  color = vec4(ink, 1.0);
}
`;
