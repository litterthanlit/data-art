import * as THREE from "three";
import { ball, hash, ranks, sizeOf, spread, whirl } from "./layouts.js";
import { inkOf, inks, rgb } from "./palette.js";
import { fragmentShader, vertexShader } from "./shaders.js";

const KEY = { night: [0.02, 0.02, 0.03], paper: [0.07, 0.066, 0.06] };
const FLOATS = 11; // from, to, owner

// All the tags as one set of bars, drawn twice: first their ink outline, a little behind, then the paint.
export class TagField {
  constructor() {
    this.count = 0;
    this.object = new THREE.Group();
    this.shared = {
      uTags: { value: null },
      uViewer: { value: new THREE.Vector3(0, 0, 100) },
      uYears: { value: new THREE.Vector2(0, 9999) },
      uMorph: { value: 0 },
      uLive: { value: 0 },
      uStill: { value: 0 },
      uTime: { value: 0 },
      uHover: { value: -1 },
      uHasHover: { value: 0 },
      uWrite: { value: 1 },
      uPixels: { value: 900 },
      uInks: { value: inks(false).map((hex) => new THREE.Vector3(...rgb(hex))) },
      uKey: { value: new THREE.Vector3(...KEY.night) },
      uKeyOfSlowest: { value: new THREE.Vector3(...KEY.night) },
      uBack: { value: new THREE.Vector3(...rgb("#030307")) },
    };
    this.uniforms = this.shared;
  }

  load(tags) {
    const { count, cloud, lines, meta } = tags;
    this.count = count;
    this.lines = lines;
    this.width = meta.width;
    this.years = meta.year;
    this.whirl = whirl(count);
    this.ball = ball(count);
    this.cloud = spread(cloud);
    this.slowness = ranks(meta.seconds.map((seconds, i) => seconds || 8 + hash(i)));
    this.pace = ranks(meta.pace);
    this.size = meta.width.map((width, i) => sizeOf(width, this.slowness[i]));
    this.seed = meta.id.map((id) => hash(id % 9973));
    this.ends = lines.map((line) => line.reduce((most, value, i) => (i % 5 === 2 ? Math.max(most, value) : most), 0.001));

    const data = new Float32Array(count * 16);
    for (let i = 0; i < count; i += 1) {
      data.set([...this.whirl.subarray(i * 3, i * 3 + 3), this.size[i]], i * 16);
      data.set([...this.cloud.subarray(i * 3, i * 3 + 3), meta.width[i] / 2], i * 16 + 4);
      data.set([this.slowness[i], inkOf(this.pace[i]), meta.year[i], this.seed[i]], i * 16 + 8);
      data.set([...this.ball.subarray(i * 3, i * 3 + 3), Math.min(40, Math.max(2.5, meta.seconds[i] || 12))], i * 16 + 12);
    }
    const texture = new THREE.DataTexture(data, 4, count, THREE.RGBAFormat, THREE.FloatType);
    texture.needsUpdate = true;
    this.shared.uTags.value = texture;

    const bars = new THREE.InstancedInterleavedBuffer(this.bars(meta), FLOATS);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    geometry.setAttribute("from", new THREE.InterleavedBufferAttribute(bars, 4, 0));
    geometry.setAttribute("to", new THREE.InterleavedBufferAttribute(bars, 4, 4));
    geometry.setAttribute("owner", new THREE.InterleavedBufferAttribute(bars, 3, 8));
    geometry.instanceCount = bars.count;
    this.geometry = geometry;
    for (const outline of [0, 1]) {
      const material = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
        // Soft edges set how much of a pixel is covered. The picture itself stays opaque.
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        uniforms: { ...this.shared, uOutline: { value: outline } },
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
  }

  // A slow hand leaves a wider line, and where it lingers the paint runs.
  bars(meta) {
    const out = [];
    this.lines.forEach((line, tag) => {
      const radius = meta.radius[tag];
      const end = this.ends[tag];
      let along = 0;
      let drips = 0;
      for (let i = 0; i < line.length; i += 5) {
        const [x, y, t, speed, starts] = line.subarray(i, i + 5);
        const more = i + 5 < line.length && !line[i + 9];
        if (more || starts) {
          const [nx, ny, nt] = more ? line.subarray(i + 5, i + 8) : [x, y, t];
          out.push(x, y, t / end, radius * (0.9 + 0.16 * Math.min(2, 1 / speed)), nx, ny, nt / end, 0, tag, along % 17, 0);
          along += Math.hypot(nx - x, ny - y) * 7;
        }
        const chance = hash(tag * 131 + i, 3);
        if (speed < 0.75 && drips < 4 && chance < 0.16) {
          drips += 1;
          const from = y + radius * 0.6;
          out.push(x, from, t / end, radius * 0.17, x, from + radius * (1.6 + 3.6 * hash(i, tag)), t / end, 0, tag, along % 17, 1);
        }
        if (chance > 0.86) {
          const turn = hash(i, tag + 5) * 6.283;
          const away = radius * (1.25 + 1.1 * hash(i, tag + 9));
          const fx = x + Math.cos(turn) * away;
          const fy = y + Math.sin(turn) * away;
          out.push(fx, fy, t / end, radius * (0.05 + 0.11 * hash(i, tag + 2)), fx, fy, t / end, 0, tag, 0, 1);
        }
      }
    });
    return new Float32Array(out);
  }

  // The same places the shader finds, for the pointer and the labels.
  anchorOf(i, morph, out) {
    const live = this.shared.uLive.value;
    const at = (axis) => {
      const j = i * 3 + axis;
      return (this.whirl[j] * (1 - live) + this.ball[j] * live) * (1 - morph) + this.cloud[j] * morph;
    };
    return out.set(at(0), at(1), at(2));
  }

  setHover(index) {
    this.shared.uHover.value = index ?? -1;
  }

  setYears(window) {
    this.shared.uYears.value.set(...(window ?? [0, 9999]));
  }

  setPaper(sheet) {
    const paper = sheet !== null;
    this.shared.uInks.value.forEach((ink, i) => ink.set(...rgb(inks(paper)[i])));
    this.shared.uKey.value.set(...(paper ? KEY.paper : KEY.night));
    this.shared.uKeyOfSlowest.value.set(...(paper ? [0.95, 0.94, 0.91] : KEY.night)); // ink cannot outline ink
    this.shared.uBack.value.set(...rgb(sheet ?? "#030307"));
  }

  dispose() {
    this.geometry?.dispose();
    this.shared.uTags.value?.dispose();
    for (const mesh of this.object.children) mesh.material.dispose();
  }
}
