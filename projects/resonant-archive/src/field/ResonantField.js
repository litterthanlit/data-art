import * as THREE from "three";
import { fragmentShader, vertexShader } from "./shaders.js";

const SUBDIV = 17; // smooth spline nodes per filament (upsampled from 16 harmonic segments)

export class ResonantField {
  constructor() {
    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uOvertone: { value: 0 },
        uRibbonScale: { value: 2.75 },
        uRibbonWidth: { value: 0.044 },
        uHover: { value: -1 },
        uHasHover: { value: 0 },
        uYearWindow: { value: new THREE.Vector2(-9999, 9999) },
        uYearFade: { value: 0 },
        uViewScale: { value: 1 },
        uIntensity: { value: 1.18 },
        uChroma: { value: 1.44 },
        uCameraZ: { value: 106 },
        uDepthFloor: { value: 0.30 },
        uPlayhead: { value: -1 },
      },
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.uniforms = this.material.uniforms;
    this.seeds = new Float32Array(0);
    this.archive = null;
  }

  load(archive) {
    const { count, segments, latent, canon, curve, colors, years, voices } = archive;
    const vertsPerWork = SUBDIV * 2;
    const totalVerts = count * vertsPerWork;
    const trisPerWork = (SUBDIV - 1) * 2;
    const indices = new Uint32Array(count * trisPerWork * 3);

    const aLatent = new Float32Array(totalVerts * 3);
    const aCanon = new Float32Array(totalVerts * 3);
    const aCurve = new Float32Array(totalVerts * 3);
    const aTangent = new Float32Array(totalVerts * 3);
    const aColor = new Float32Array(totalVerts * 3);
    const aAlong = new Float32Array(totalVerts);
    const aSide = new Float32Array(totalVerts);
    const aMeta = new Float32Array(totalVerts * 4);
    const seeds = new Float32Array(count);

    const ctrl = new Float32Array(segments * 3);
    const smooth = new Float32Array(segments * 3);
    const sampled = new Float32Array(SUBDIV * 3);
    let idxOffset = 0;

    for (let work = 0; work < count; work += 1) {
      const seed = fract(Math.sin(work * 12.9898 + 78.233) * 43758.5453);
      seeds[work] = seed;
      const lx = latent[work * 3];
      const ly = latent[work * 3 + 1];
      const lz = latent[work * 3 + 2];
      const cx = canon[work * 3];
      const cy = canon[work * 3 + 1];
      const cz = canon[work * 3 + 2];
      const year = years[work];
      const voiceCount = voices[work];

      // 1. Read quantized Spiral Array control points and apply 3-pass Gaussian smoothing
      //    so abrupt bar-to-bar jumps become graceful, flowing harmonic arcs.
      for (let s = 0; s < segments; s += 1) {
        const base = (work * segments + s) * 3;
        ctrl[s * 3] = curve[base] / 127;
        ctrl[s * 3 + 1] = curve[base + 1] / 127;
        ctrl[s * 3 + 2] = curve[base + 2] / 127;
      }
      smoothCurve(ctrl, smooth, segments, 3);

      // 2. Align each ribbon's base flow gently tangent to the Canon helix angle with subtle
      //    organic roll, so ribbons weave like spun threads rather than random confetti.
      const helixAngle = Math.atan2(cz, cx) + Math.PI * 0.5;
      const yaw = helixAngle + (seed - 0.5) * 0.85;
      const pitch = (fract(seed * 13.37) - 0.5) * 0.55;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      // 3. Catmull–Rom upsampling to SUBDIV silky spine nodes.
      for (let i = 0; i < SUBDIV; i += 1) {
        const u = (i / (SUBDIV - 1)) * (segments - 1);
        const seg = Math.min(segments - 2, Math.floor(u));
        const f = u - seg;
        const p0 = Math.max(0, seg - 1) * 3;
        const p1 = seg * 3;
        const p2 = (seg + 1) * 3;
        const p3 = Math.min(segments - 1, seg + 2) * 3;

        const rx0 = catmull(ctrl[p0], ctrl[p1], ctrl[p2], ctrl[p3], f);
        const ry0 = catmull(ctrl[p0 + 1], ctrl[p1 + 1], ctrl[p2 + 1], ctrl[p3 + 1], f);
        const rz0 = catmull(ctrl[p0 + 2], ctrl[p1 + 2], ctrl[p2 + 2], ctrl[p3 + 2], f);

        const ry1 = ry0 * cosP - rz0 * sinP;
        const rz1 = ry0 * sinP + rz0 * cosP;
        sampled[i * 3] = rx0 * cosY + rz1 * sinY;
        sampled[i * 3 + 1] = ry1;
        sampled[i * 3 + 2] = -rx0 * sinY + rz1 * cosY;
      }

      const vBase = work * vertsPerWork;

      for (let i = 0; i < SUBDIV; i += 1) {
        const prev = Math.max(0, i - 1);
        const next = Math.min(SUBDIV - 1, i + 1);
        let tx = sampled[next * 3] - sampled[prev * 3];
        let ty = sampled[next * 3 + 1] - sampled[prev * 3 + 1];
        let tz = sampled[next * 3 + 2] - sampled[prev * 3 + 2];
        const tLen = Math.hypot(tx, ty, tz) || 1;
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;

        // Smoothly interpolate real harmonic sRGB pigments along the 16 score segments.
        const u = (i / (SUBDIV - 1)) * (segments - 1);
        const s0 = Math.min(segments - 1, Math.floor(u));
        const s1 = Math.min(segments - 1, s0 + 1);
        const frac = u - s0;
        const c0 = (work * segments + s0) * 3;
        const c1 = (work * segments + s1) * 3;
        const r = (colors[c0] + (colors[c1] - colors[c0]) * frac) / 255;
        const g = (colors[c0 + 1] + (colors[c1 + 1] - colors[c0 + 1]) * frac) / 255;
        const b = (colors[c0 + 2] + (colors[c1 + 2] - colors[c0 + 2]) * frac) / 255;
        const along = i / (SUBDIV - 1);

        for (let edge = 0; edge < 2; edge += 1) {
          const v = vBase + i * 2 + edge;
          const v3 = v * 3;
          const v4 = v * 4;

          aLatent[v3] = lx;
          aLatent[v3 + 1] = ly;
          aLatent[v3 + 2] = lz;

          aCanon[v3] = cx;
          aCanon[v3 + 1] = cy;
          aCanon[v3 + 2] = cz;

          aCurve[v3] = sampled[i * 3];
          aCurve[v3 + 1] = sampled[i * 3 + 1];
          aCurve[v3 + 2] = sampled[i * 3 + 2];

          aTangent[v3] = tx;
          aTangent[v3 + 1] = ty;
          aTangent[v3 + 2] = tz;

          aColor[v3] = r;
          aColor[v3 + 1] = g;
          aColor[v3 + 2] = b;

          aAlong[v] = along;
          aSide[v] = edge === 0 ? -1 : 1;

          aMeta[v4] = work;
          aMeta[v4 + 1] = year;
          aMeta[v4 + 2] = voiceCount;
          aMeta[v4 + 3] = seed;
        }

        if (i < SUBDIV - 1) {
          const a = vBase + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices[idxOffset++] = a;
          indices[idxOffset++] = b;
          indices[idxOffset++] = c;
          indices[idxOffset++] = b;
          indices[idxOffset++] = d;
          indices[idxOffset++] = c;
        }
      }
    }

    const latentAttr = new THREE.BufferAttribute(aLatent, 3);
    this.geometry.setAttribute("position", latentAttr);
    this.geometry.setAttribute("aLatent", latentAttr);
    this.geometry.setAttribute("aCanon", new THREE.BufferAttribute(aCanon, 3));
    this.geometry.setAttribute("aCurve", new THREE.BufferAttribute(aCurve, 3));
    this.geometry.setAttribute("aTangent", new THREE.BufferAttribute(aTangent, 3));
    this.geometry.setAttribute("aColor", new THREE.BufferAttribute(aColor, 3));
    this.geometry.setAttribute("aAlong", new THREE.BufferAttribute(aAlong, 1));
    this.geometry.setAttribute("aSide", new THREE.BufferAttribute(aSide, 1));
    this.geometry.setAttribute("aMeta", new THREE.BufferAttribute(aMeta, 4));
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    this.archive = archive;
    this.seeds = seeds;
  }

  anchorOf(work, morph, target) {
    const seed = this.seeds[work];
    const t = smoothstep(clamp(morph * 1.25 - seed * 0.25));
    const { latent, canon } = this.archive;
    const i = work * 3;
    return target.set(
      canon[i] + (latent[i] - canon[i]) * t,
      canon[i + 1] + (latent[i + 1] - canon[i + 1]) * t,
      canon[i + 2] + (latent[i + 2] - canon[i + 2]) * t
    );
  }

  setHover(work) {
    this.uniforms.uHover.value = work ?? -1;
    this.uniforms.uHasHover.value = work === null || work === undefined ? 0 : 1;
  }

  setEra(window) {
    if (window) this.uniforms.uYearWindow.value.set(window[0], window[1]);
    this.uniforms.uYearFade.value = window ? 1 : 0;
  }

  setPlayhead(value) {
    this.uniforms.uPlayhead.value = value;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

function smoothCurve(src, tmp, count, passes) {
  for (let pass = 0; pass < passes; pass += 1) {
    for (let s = 0; s < count; s += 1) {
      const prev = Math.max(0, s - 1) * 3;
      const curr = s * 3;
      const next = Math.min(count - 1, s + 1) * 3;
      for (let axis = 0; axis < 3; axis += 1) {
        tmp[curr + axis] = src[prev + axis] * 0.25 + src[curr + axis] * 0.5 + src[next + axis] * 0.25;
      }
    }
    src.set(tmp);
  }
}

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function fract(value) {
  return value - Math.floor(value);
}

function clamp(value) {
  return Math.min(1, Math.max(0, value));
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}
