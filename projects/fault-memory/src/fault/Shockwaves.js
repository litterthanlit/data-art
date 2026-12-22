import { MathUtils, Vector4 } from "three";

const REACH = 46; // how far a ring runs before it starts again
const HEAD_START = 9.3; // between one megathrust and the next

// The rings that run through the slabs from six real megathrusts. The shards and the curtains share them.
export class Shockwaves {
  constructor() {
    this.run = 0;
    this.uniforms = {
      uWaves: { value: Array.from({ length: 6 }, () => new Vector4()) },
      uWaveForce: { value: new Array(6).fill(0) },
    };
  }

  load(megathrusts = []) {
    this.uniforms.uWaves.value.forEach((wave, i) => {
      if (megathrusts[i]?.pos) wave.set(...megathrusts[i].pos, 0);
    });
  }

  // `tremor` is 0 in calm and 1 in the replay, where the rings run twice as fast and hit in full.
  advance(delta, tremor) {
    this.run += delta * (6.5 + tremor * 7);
    this.uniforms.uWaves.value.forEach((wave, i) => {
      wave.w = (this.run + i * HEAD_START) % REACH;
      const fade = (1 - MathUtils.smoothstep(wave.w, 6, REACH)) * MathUtils.smoothstep(wave.w, 0, 2.5);
      this.uniforms.uWaveForce.value[i] = fade * (0.14 + 0.86 * tremor);
    });
  }
}
