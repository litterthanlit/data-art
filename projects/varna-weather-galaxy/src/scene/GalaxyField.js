import * as THREE from "three";
import { HOURS } from "../../../../shared/weatherRecord.js";
import { RANGES, dayCentres, windThread } from "../weather/spiral.js";
import { LENSES } from "./lenses.js";
import { fragmentShader, vertexShader } from "./shaders.js";

const LENS_EASE = 3.2;
const LIGHT_VEIL = 0.5;

export class GalaxyField {
  constructor() {
    this.count = 0; // days, the things a visitor can recall
    this.geometry = new THREE.InstancedBufferGeometry();
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uStorm: { value: 0 },
        uHours: { value: 1 },
        uGrains: { value: 1 },
        uReader: { value: 0 },
        uTrail: { value: 1 },
        uHover: { value: -1 },
        uHasHover: { value: 0 },
        uWindow: { value: new THREE.Vector2(0, 1) },
        uWindowed: { value: 0 },
        uLens: { value: new THREE.Vector4(1, 0, 0, 0) },
        uRainLens: { value: 0 },
        uRamp: { value: LENSES.temperature.ramp.map((hex) => new THREE.Color(hex)) },
        uSize: { value: 2.1 },
        uPixelRatio: { value: 1 },
        uViewScale: { value: 1 },
        uViewport: { value: new THREE.Vector2(1, 1) },
        uCameraZ: { value: 92 },
        uVeil: { value: LIGHT_VEIL },
        uPaper: { value: 0 },
      },
    });
    this.uniforms = this.material.uniforms;
    this.object = new THREE.Points(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.setLens("temperature");
  }

  // `grains` is how many grains of light draw each hour.
  load(record, grains) {
    const { count, galaxy, climb } = windThread(record);
    const { geometry, uniforms } = this;

    // Each hour reads its own place and the next hour's from the same buffer.
    for (const [name, points] of [["position", galaxy], ["aClimb", climb]]) {
      const buffer = new THREE.InterleavedBuffer(points, 3);
      geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 3, 0));
      geometry.setAttribute(name === "position" ? "aGalaxyNext" : `${name}Next`, new THREE.InterleavedBufferAttribute(buffer, 3, 3));
    }

    const weather = new Uint16Array((count + 1) * 4);
    const air = new Int16Array((count + 1) * 4);
    const share = (value, [low, high]) => Math.min(1, Math.max(0, (value - low) / (high - low)));
    for (let i = 0; i < count; i += 1) {
      weather[i * 4] = 65535 * share(record.temperature[i] / 10, RANGES.temperature);
      weather[i * 4 + 1] = 65535 * share(record.humidity[i], RANGES.humidity);
      weather[i * 4 + 2] = 65535 * share(record.pressure[i] / 10, RANGES.pressure);
      weather[i * 4 + 3] = 65535 * share(record.windSpeed[i] / 10, RANGES.wind);
      // The record names where the wind comes from. North is away from the viewer.
      const from = THREE.MathUtils.degToRad(record.windFrom[i]);
      air[i * 4] = 32767 * Math.sqrt(share(record.rain[i] / 10, RANGES.rain));
      air[i * 4 + 1] = 32767 * -Math.sin(from);
      air[i * 4 + 2] = 32767 * Math.cos(from);
    }
    geometry.setAttribute("aWeather", new THREE.BufferAttribute(weather, 4, true));
    geometry.setAttribute("aAir", new THREE.BufferAttribute(air, 4, true));
    geometry.setAttribute("aGrain", new THREE.InstancedBufferAttribute(Float32Array.from({ length: grains }, (_, i) => i), 1));
    geometry.instanceCount = grains;
    geometry.setDrawRange(0, count);

    uniforms.uHours.value = count;
    uniforms.uGrains.value = grains;
    uniforms.uWindow.value.set(0, count);
    this.count = count / HOURS;
    this.galaxy = dayCentres(galaxy, this.count);
    this.climb = dayCentres(climb, this.count);
  }

  // CPU mirror of the shader's blend between the two shapes, for the middle of a day.
  anchorOf(day, morph, target) {
    const t = Math.min(1, Math.max(0, morph * 1.6 - (0.6 * day) / this.count));
    const mix = t * t * (3 - 2 * t);
    const { galaxy, climb } = this;
    const i = day * 3;
    return target.set(
      galaxy[i] + (climb[i] - galaxy[i]) * mix,
      galaxy[i + 1] + (climb[i + 1] - galaxy[i + 1]) * mix,
      galaxy[i + 2] + (climb[i + 2] - galaxy[i + 2]) * mix
    );
  }

  setHover(day) {
    this.uniforms.uHover.value = day ?? -1;
  }

  setLens(name) {
    this.lensName = name;
    const order = ["temperature", "humidity", "pressure", "wind"];
    this.lens = {
      weights: new THREE.Vector4(...order.map((key) => (key === name ? 1 : 0))),
      rain: name === "rain" ? 1 : 0,
      ramp: LENSES[name][this.uniforms.uPaper.value ? "ink" : "ramp"].map((hex) => new THREE.Color(hex)),
    };
  }

  // Light adds up to a glow. Ink darkens what is under it.
  setPaper(on) {
    const { uniforms } = this;
    this.material.blendSrc = on ? THREE.DstColorFactor : THREE.OneFactor;
    uniforms.uPaper.value = on ? 1 : 0;
    uniforms.uVeil.value = on ? 1 : LIGHT_VEIL;
    this.setLens(this.lensName);
    uniforms.uRamp.value.forEach((color, i) => color.copy(this.lens.ramp[i]));
  }

  // `hours` is [first, end), or null for the whole record.
  setWindow(hours) {
    this.windowed = hours !== null;
    if (hours) this.uniforms.uWindow.value.set(...hours);
  }

  // Colour and year choices ease in rather than switch.
  advance(delta) {
    const { uniforms, lens } = this;
    const ease = 1 - Math.exp(-delta * LENS_EASE);
    uniforms.uLens.value.lerp(lens.weights, ease);
    uniforms.uRainLens.value += (lens.rain - uniforms.uRainLens.value) * ease;
    uniforms.uRamp.value.forEach((color, i) => color.lerp(lens.ramp[i], ease));
    uniforms.uWindowed.value += ((this.windowed ? 1 : 0) - uniforms.uWindowed.value) * ease;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
