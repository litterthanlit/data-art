import * as THREE from "three";

// Builds a chiseled, flat-faceted 3D basalt/obsidian tectonic fracture shard (12 triangles).
// Non-indexed with exact per-face normals so studio key, magma bounce, and Fresnel rim lights
// catch sharp mineral bevels as the viewer orbits.
export function createShardGeometry() {
  // Elongated diamond-prism fracture plate:
  //   X = strike length, Z = dip width, Y = slab thickness (beveled ridge top & bottom)
  const v = [
    [1.15, 0.0, 0.0],    // 0: front strike tip
    [0.18, 0.04, 0.46],  // 1: right shoulder
    [-0.95, 0.0, 0.14],  // 2: rear right bevel
    [-1.08, -0.02, -0.18], // 3: rear strike tip
    [-0.12, 0.03, -0.44], // 4: left shoulder
    [0.06, 0.24, 0.02],  // 5: upper chiseled ridge apex
    [-0.04, -0.22, -0.02], // 6: lower chiseled keel apex
  ];

  // 10 crisp beveled mineral facets (5 upper, 5 lower) = 10 triangles per shard (30 verts).
  const faces = [
    [5, 0, 1],
    [5, 1, 2],
    [5, 2, 3],
    [5, 3, 4],
    [5, 4, 0],
    [6, 1, 0],
    [6, 2, 1],
    [6, 3, 2],
    [6, 4, 3],
    [6, 0, 4],
  ];

  const positions = new Float32Array(faces.length * 9);
  const normals = new Float32Array(faces.length * 9);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let f = 0; f < faces.length; f += 1) {
    const [i0, i1, i2] = faces[f];
    a.set(...v[i0]);
    b.set(...v[i1]);
    c.set(...v[i2]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();

    const base = f * 9;
    positions[base] = a.x;
    positions[base + 1] = a.y;
    positions[base + 2] = a.z;
    positions[base + 3] = b.x;
    positions[base + 4] = b.y;
    positions[base + 5] = b.z;
    positions[base + 6] = c.x;
    positions[base + 7] = c.y;
    positions[base + 8] = c.z;

    for (let k = 0; k < 3; k += 1) {
      normals[base + k * 3] = n.x;
      normals[base + k * 3 + 1] = n.y;
      normals[base + k * 3 + 2] = n.z;
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return geometry;
}
