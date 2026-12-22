import * as THREE from "three";

// A chiselled, flat-faceted basalt shard. Its ten facets share seven corners, and the fragment shader
// takes each facet's normal from the surface itself, so 42,000 shards stay light to draw.
//   X = strike length, Z = dip width, Y = slab thickness (bevelled ridge top and bottom)
const CORNERS = [
  [1.15, 0.0, 0.0], // front strike tip
  [0.18, 0.04, 0.46], // right shoulder
  [-0.95, 0.0, 0.14], // rear right bevel
  [-1.08, -0.02, -0.18], // rear strike tip
  [-0.12, 0.03, -0.44], // left shoulder
  [0.06, 0.24, 0.02], // upper ridge apex
  [-0.04, -0.22, -0.02], // lower keel apex
];

const FACETS = [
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

export function createShardGeometry() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(CORNERS.flat(), 3));
  geometry.setIndex(FACETS.flat());
  return geometry;
}
