import * as THREE from "three";
import { HEAT_LAYERS, STORM_LAYER } from "./pigments.js";
import { clamp, composeDays, dateOf, dayAt, dayIndexOf, daysAround, smoothstep, sunDirection, weatherAt } from "./almanac.js";
import { Pace } from "../../../../shared/Pace.js";
import { HOURS } from "../../../../shared/weatherRecord.js";
import { BLOWN_PERIOD, PERIOD } from "./shaders/common.js";
import { splatterFragment, splatterVertex, strokeFragment, strokeVertex } from "./shaders/figure.js";
import {
  printFragment,
  printVertex,
  rainFragment,
  rainVertex,
  skyFragment,
  skyVertex,
  waterFragment,
  waterVertex,
} from "./shaders/elements.js";

const MAX_STRANDS = 6000;
const MAX_CLOSE_STRANDS = 144;
const CLOSE = 0.35; // height over distance at which a figure needs the fine mesh
const DROPLETS_PER_DAY = 56;
const MAX_DROPLETS = 90 * DROPLETS_PER_DAY;
const RAINDROPS = 2600;
const EYE_HEIGHT = 1.9;
const GALE = 60; // km/h that count as full wind
const STORM = 45; // km/h of peak wind that make a day a storm
const NEAR = 0.1;
const FAR = 2400;
const SKY_FADE = 7; // seconds from one painting to the next overhead

export class World {
  constructor({ stage, record, pigments }) {
    this.stage = stage;
    this.record = record;
    const { days, path } = composeDays(record);
    this.days = days;
    this.around = [];
    this.gusts = [];
    this.time = 0;
    this.blown = { x: 0, z: 0 };
    this.still = 0; // 1 calms sway and falling paint for reduced motion
    this.sky = { now: null, next: null, mix: 0 };

    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.autoClear = true;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    stage.append(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(62, 1, NEAR, FAR);
    this.mirrorCamera = new THREE.PerspectiveCamera(62, 1, NEAR, FAR);
    this.mirrorCamera.matrixWorldAutoUpdate = false;
    this.flip = new THREE.Matrix4().makeScale(1, -1, 1);

    this.air = {
      uPigments: { value: pigments },
      uTime: { value: 0 },
      uDaylight: { value: 0 },
      uTwilight: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uWind: { value: new THREE.Vector2(0.1, 0) },
      uBlown: { value: new THREE.Vector2(0, 0) },
      uHumidity: { value: 0.7 },
      uRain: { value: 0 },
      uVisibility: { value: 220 },
      uSkyLayers: { value: new THREE.Vector3(0, 0, 0) },
      uGusts: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 999, 0)) },
      uClock: { value: 0 },
      uSway: { value: 1 },
      uMirrored: { value: 0 },
    };
    this.eased = null;

    this.buildScene(path);
    this.buildTargets();
    this.pace = new Pace();
    this.resize();
  }

  /* ------------------------------------------------------------ building */

  buildScene(path) {
    const count = this.days.length;
    const spine = {
      uPath: { value: floatTexture(path, HOURS, count) },
      uHours: { value: this.hourTexture() },
      uDays: { value: this.dayTexture() },
    };
    const uniforms = { ...this.air, ...spine };

    this.scene = new THREE.Scene();
    // Two triangles, so no vertex lies straight below the eye, where a level view divides by zero.
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(FAR * 1.4, FAR * 1.4).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: waterVertex,
        fragmentShader: waterFragment,
        uniforms: { ...this.air, uReflection: { value: null }, uResolution: { value: new THREE.Vector2() } },
      }),
    );
    const paint = new THREE.ShaderMaterial({
      vertexShader: strokeVertex,
      fragmentShader: strokeFragment,
      uniforms,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
    });
    const stroke = (across, along, max) =>
      new THREE.Mesh(instanced(new THREE.PlaneGeometry(2, 1, across, along).translate(0, 0.5, 0), max), paint);
    this.strokes = stroke(3, 76, MAX_STRANDS);
    this.closeStrokes = stroke(6, 240, MAX_CLOSE_STRANDS);
    this.splatter = new THREE.Mesh(
      instanced(new THREE.PlaneGeometry(2, 2), MAX_DROPLETS),
      new THREE.ShaderMaterial({
        vertexShader: splatterVertex,
        fragmentShader: splatterFragment,
        uniforms,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
      }),
    );
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(10, 48, 24),
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: this.air,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const rainGeometry = new THREE.InstancedBufferGeometry();
    rainGeometry.setIndex([0, 1, 2, 2, 1, 3]);
    rainGeometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    rainGeometry.setAttribute("aDrop", new THREE.InstancedBufferAttribute(Float32Array.from({ length: RAINDROPS }, (_, i) => i), 1));
    this.rain = new THREE.Mesh(
      rainGeometry,
      new THREE.ShaderMaterial({
        vertexShader: rainVertex,
        fragmentShader: rainFragment,
        uniforms: this.air,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    // Nearest first, so paint in front hides the paint behind before it is shaded.
    [this.closeStrokes, this.strokes, this.splatter, this.water, sky, this.rain].forEach((mesh, order) => {
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    });
  }

  buildTargets() {
    const options = {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    };
    this.picture = new THREE.WebGLRenderTarget(4, 4, { ...options, samples: 4 });
    this.picture.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.reflection = new THREE.WebGLRenderTarget(4, 4, options);
    this.water.material.uniforms.uReflection.value = this.reflection.texture;

    this.print = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: printVertex,
        fragmentShader: printFragment,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uScene: { value: this.picture.texture },
          uDepth: { value: this.picture.depthTexture },
          uResolution: { value: new THREE.Vector2() },
          uClip: { value: new THREE.Vector2(NEAR, FAR) },
          uVisibility: this.air.uVisibility,
          uHumidity: this.air.uHumidity,
          uDaylight: this.air.uDaylight,
          uGrain: { value: 0 },
          uFade: { value: 0 },
        },
      }),
    );
    this.print.frustumCulled = false;
    this.printScene = new THREE.Scene().add(this.print);
  }

  hourTexture() {
    const { count, humidity, windSpeed, rain, temperature } = this.record;
    const data = new Uint8Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      data[i * 4] = clamp(humidity[i] * 2.55, 0, 255);
      data[i * 4 + 1] = clamp((windSpeed[i] / 10 / GALE) * 255, 0, 255);
      data[i * 4 + 2] = clamp((rain[i] / 10 / 4) * 255, 0, 255);
      data[i * 4 + 3] = clamp(((temperature[i] / 10 + 14) / 50) * 255, 0, 255);
    }
    const texture = new THREE.DataTexture(data, HOURS, count / HOURS);
    texture.needsUpdate = true;
    return texture;
  }

  dayTexture() {
    const data = new Float32Array(this.days.length * 8);
    this.days.forEach((day, i) => {
      const net = Math.hypot(day.netX, day.netZ) || 1;
      data.set([day.x, day.z, day.size, paintingOf(day)], i * 8);
      data.set([-day.netZ / net, day.netX / net, secondPaintingOf(day, i), (i * 0.618034) % 1], i * 8 + 4);
    });
    return floatTexture(data, 2, this.days.length);
  }

  /* ------------------------------------------------------------ living */

  get tempo() {
    return 1 - this.still * 0.8;
  }

  paintingAt(day) {
    return paintingOf(this.days[day]);
  }

  // The day that fills most of the view, or null when none fills enough of it.
  dominant(pose, least) {
    let chosen = null;
    let most = least;
    for (const { day, distance } of this.around) {
      const { x, z, height } = this.days[day];
      const bearing = Math.atan2(x - pose.x, -(z - pose.z));
      const presence = (height / (distance + 6)) * Math.cos(bearing - pose.yaw);
      if (presence > most) {
        most = presence;
        chosen = day;
      }
    }
    return chosen;
  }

  // A touch: paint nearby billows and a ring runs over the water.
  gust(x, z, strength = 1) {
    this.gusts.unshift({ x, z, age: 0, strength });
    this.gusts.length = Math.min(this.gusts.length, 4);
  }

  // `view` says how the camera sits on the visitor's pose: { turn, down, across } in radians.
  frame(delta, pose, clock, view) {
    this.time = (this.time + delta * this.tempo) % PERIOD;
    const day = dayAt(pose.x, pose.z);
    const weather = weatherAt(this.record, day, clock);
    this.settle(weather, day, clock, delta);
    this.aim(pose, view);
    this.gather(pose, view);

    this.air.uMirrored.value = 1;
    this.water.visible = false;
    this.renderer.setRenderTarget(this.reflection);
    this.renderer.render(this.scene, this.mirrorCamera);

    this.air.uMirrored.value = 0;
    this.water.visible = true;
    this.renderer.setRenderTarget(this.picture);
    this.renderer.render(this.scene, this.camera);

    this.print.material.uniforms.uGrain.value = this.still ? 0 : Math.floor(this.time * 14) * 0.137;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.printScene, this.camera);
    return { day, weather, daylight: this.air.uDaylight.value };
  }

  settle(weather, day, clock, delta) {
    const target = {
      windX: weather.windX / GALE,
      windZ: weather.windZ / GALE,
      humidity: weather.humidity / 100,
      rain: smoothstep(0, 2.2, weather.rain) * 0.92 + (weather.rain > 0.05 ? 0.08 : 0),
    };
    const ease = this.eased ? 1 - Math.exp(-delta * 0.9) : 1;
    this.eased ??= { ...target };
    for (const key of Object.keys(target)) this.eased[key] += (target[key] - this.eased[key]) * ease;

    const { windX, windZ, humidity, rain } = this.eased;
    const date = dateOf(day);
    const dayOfYear = day - dayIndexOf(date.getUTCFullYear(), 1, 1) + 1;
    const sun = sunDirection(dayOfYear, clock);

    this.air.uTime.value = this.time;
    this.air.uClock.value = clock;
    this.air.uSunDir.value.set(sun.x, sun.y, sun.z);
    this.air.uDaylight.value = smoothstep(-0.06, 0.24, sun.y);
    this.air.uTwilight.value = Math.exp(-(((sun.y - 0.02) / 0.12) ** 2));
    this.air.uWind.value.set(windX, windZ);
    this.blown.x = (this.blown.x + windX * 9 * delta * this.tempo) % BLOWN_PERIOD;
    this.blown.z = (this.blown.z + windZ * 9 * delta * this.tempo) % BLOWN_PERIOD;
    this.air.uBlown.value.set(this.blown.x, this.blown.z);
    this.air.uHumidity.value = humidity;
    this.air.uRain.value = rain;
    this.air.uVisibility.value = (330 - 190 * humidity * humidity) * (1 - 0.3 * rain);
    this.air.uSway.value = 1 - this.still;
    this.rain.visible = rain > 0.02;

    this.fadeSky(this.paintingAt(day), delta);

    for (const gust of this.gusts) gust.age += delta;
    this.gusts = this.gusts.filter((gust) => gust.age < 12);
    this.air.uGusts.value.forEach((slot, i) => {
      const gust = this.gusts[i];
      if (gust) slot.set(gust.x, gust.z, gust.age, gust.strength * (1 - this.still * 0.7));
      else slot.set(0, 0, 999, 0);
    });
  }

  fadeSky(layer, delta) {
    const sky = this.sky;
    sky.now ??= layer;
    if (sky.next === null && layer !== sky.now) {
      sky.next = layer;
      sky.mix = 0;
    }
    if (sky.next !== null) {
      sky.mix = Math.min(1, sky.mix + delta / SKY_FADE);
      if (sky.mix === 1) {
        sky.now = sky.next;
        sky.next = null;
        sky.mix = 0;
      }
    }
    this.air.uSkyLayers.value.set(sky.now, sky.next ?? sky.now, smoothstep(0, 1, sky.mix));
  }

  aim(pose, view) {
    const { camera, mirrorCamera } = this;
    const fov = view.across ? verticalFov(view.across, camera.aspect) : camera.aspect < 1 ? 76 : 62;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(pose.x, EYE_HEIGHT, pose.z);
    camera.rotation.set(view.down ?? pose.pitch, -(pose.yaw + view.turn), 0, "YXZ");
    camera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirrorCamera.matrixWorld.multiplyMatrices(this.flip, camera.matrixWorld);
    mirrorCamera.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, this.flip);
  }

  // Choose which days to paint from here, and with how many strokes each.
  gather(pose, view) {
    const range = this.air.uVisibility.value * 1.3;
    daysAround(this.days, pose.x, pose.z, range, this.around);
    const facing = pose.yaw + view.turn;
    const aheadX = Math.sin(facing);
    const aheadZ = -Math.cos(facing);
    const everywhere = view.down !== undefined;
    const strands = this.strokes.geometry.attributes.aStrand;
    const closeStrands = this.closeStrokes.geometry.attributes.aStrand;
    const droplets = this.splatter.geometry.attributes.aStrand;
    let s = 0;
    let c = 0;
    let d = 0;
    for (const { day, distance } of this.around) {
      const { x, z, size, reach, height } = this.days[day];
      const depth = (x - pose.x) * aheadX + (z - pose.z) * aheadZ;
      if (!everywhere && depth < -reach - 4) continue;
      const full = 8 + Math.floor(Math.max(0, size - 1.2) * 9);
      const share = distance < 80 + reach ? 1 : distance < 160 + reach ? 0.6 : 0.4;
      const wanted = Math.min(Math.ceil(full * share), MAX_STRANDS - s);
      const close = height / (distance + 6) > CLOSE && c + wanted <= MAX_CLOSE_STRANDS;
      for (let i = 0; i < wanted; i += 1) {
        if (close) closeStrands.setXY(c++, day, i);
        else strands.setXY(s++, day, i);
      }
      if (distance < 110 && d + DROPLETS_PER_DAY <= MAX_DROPLETS) {
        for (let i = 0; i < DROPLETS_PER_DAY; i += 1) droplets.setXY(d++, day, i);
      }
    }
    upload(this.strokes.geometry, strands, s);
    upload(this.closeStrokes.geometry, closeStrands, c);
    upload(this.splatter.geometry, droplets, d);
  }

  /* ------------------------------------------------------------ fitting the screen */

  // Drop resolution, never frame rate, on machines that cannot keep up.
  watchPace(seconds) {
    if (this.pace.sample(seconds)) this.resize();
  }

  resize() {
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75) * this.pace.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const w = Math.max(1, Math.floor(width * ratio));
    const h = Math.max(1, Math.floor(height * ratio));
    this.picture.setSize(w, h);
    this.reflection.setSize(Math.ceil(w * 0.6), Math.ceil(h * 0.6));
    this.water.material.uniforms.uResolution.value.set(w, h);
    this.print.material.uniforms.uResolution.value.set(w, h);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  set fade(value) {
    this.print.material.uniforms.uFade.value = value;
  }
}

// Heat picks the painting. A storm brings its own.
function paintingOf(day) {
  return day.gale >= STORM ? STORM_LAYER : Math.min(HEAT_LAYERS - 1, Math.floor(day.heat * HEAT_LAYERS));
}

function secondPaintingOf(day, i) {
  const first = Math.min(HEAT_LAYERS - 1, Math.floor(day.heat * HEAT_LAYERS));
  return clamp(first + (i % 2 ? 1 : -1), 0, HEAT_LAYERS - 1);
}

function verticalFov(across, aspect) {
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect));
}

function floatTexture(data, width, height) {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

function instanced(base, max) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.attributes.position);
  const strands = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  strands.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aStrand", strands);
  geometry.instanceCount = 0;
  return geometry;
}

function upload(geometry, attribute, count) {
  geometry.instanceCount = count;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * 2);
  attribute.needsUpdate = true;
}
