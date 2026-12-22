// A slow current that never bunches up or thins out, so whatever it carries stays evenly spread. It is two
// ABC flows (Arnold, Beltrami, Childress): twelve sines, where noise of the same character costs hundreds
// of operations. Speeds average about 1.
export const flow = /* glsl */ `
vec3 flow(vec3 p, float t) {
  vec3 a = p * 0.072 + vec3(t * 0.041, 1.7 - t * 0.033, t * 0.027);
  vec3 b = p.zxy * 0.163 + vec3(4.1 - t * 0.052, t * 0.047, 2.3);
  vec3 sa = sin(a), ca = cos(a), sb = sin(b), cb = cos(b);
  vec3 wide = vec3(sa.z + ca.y, sa.x + ca.z, sa.y + ca.x);
  vec3 fine = vec3(sb.x + cb.z, sb.y + cb.x, sb.z + cb.y);
  return wide * 0.48 + fine * 0.26;
}
`;
