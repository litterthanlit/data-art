import { clamp, smoothstep } from "../world/almanac.js";

const VOICES = 5; // nearest days that sing
const SCALE = [0, 2, 3, 7, 9, 12, 14, 15, 19, 21]; // dorian without its sharpest corners
const ROOT = 55; // Hz

// Everything heard is made from the weather where you stand: the wind and rain of this hour, and one
// quiet voice for each day close by, pitched by that day's air pressure. No recordings.
export class WeatherChoir {
  constructor() {
    this.context = null;
    this.enabled = false;
    this.voices = [];
  }

  setEnabled(value) {
    this.enabled = value;
    if (value) this.build();
    if (!this.context) return;
    if (value) this.context.resume();
    this.master.gain.setTargetAtTime(value ? 0.8 : 0, this.context.currentTime, value ? 1.8 : 0.25);
  }

  build() {
    if (this.context) return;
    const context = new AudioContext();
    this.context = context;
    this.master = gain(context, 0);
    const limiter = new DynamicsCompressorNode(context, { threshold: -14, ratio: 6, attack: 0.01, release: 0.3 });
    this.master.connect(limiter).connect(context.destination);

    const hall = new ConvolverNode(context, { buffer: hallResponse(context, 5.5) });
    this.wet = gain(context, 0.75);
    this.wet.connect(hall).connect(this.master);

    const noise = noiseLoop(context, 6);
    this.low = this.windBand(noise, 180, 0.8);
    this.high = this.windBand(noise, 900, 2.4);
    this.shower = this.windBand(noise, 5200, 0.5);

    // The ground note: two open fifths that beat slowly against each other.
    this.ground = gain(context, 0.0);
    this.groundFilter = new BiquadFilterNode(context, { type: "lowpass", frequency: 260, Q: 0.6 });
    [1, 1.4983, 2.004, 0.5].forEach((ratio, i) => {
      const tone = new OscillatorNode(context, { type: i === 3 ? "sine" : "sawtooth", frequency: ROOT * ratio, detune: i * 4 - 5 });
      tone.connect(gain(context, i === 3 ? 0.5 : 0.16)).connect(this.groundFilter);
      tone.start();
    });
    this.groundFilter.connect(this.ground);
    this.ground.connect(this.master);
    this.ground.connect(this.wet);

    this.voices = Array.from({ length: VOICES }, () => this.voice());
  }

  windBand(noise, frequency, q) {
    const { context } = this;
    const filter = new BiquadFilterNode(context, { type: "bandpass", frequency, Q: q });
    const level = gain(context, 0);
    const pan = new StereoPannerNode(context);
    noise.connect(filter).connect(level).connect(pan);
    pan.connect(this.master);
    pan.connect(this.wet);
    return { filter, level, pan };
  }

  voice() {
    const { context } = this;
    const level = gain(context, 0);
    const place = new PannerNode(context, { panningModel: "HRTF", distanceModel: "linear", rolloffFactor: 0 });
    const tones = [1, 2.003, 3.01].map((ratio, i) => {
      const tone = new OscillatorNode(context, { type: "sine", frequency: 220 * ratio });
      tone.connect(gain(context, [0.6, 0.22, 0.07][i])).connect(level);
      tone.start();
      return { tone, ratio };
    });
    level.connect(place);
    place.connect(gain(context, 0.35)).connect(this.master);
    place.connect(this.wet);
    return { day: null, level, place, tones };
  }

  // Called a few times a second with what the visitor stands in.
  listen({ weather, pose, near, days, daylight }) {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime;
    const ease = (param, value, time = 0.7) => param.setTargetAtTime(value, now, time);
    const speed = Math.hypot(weather.windX, weather.windZ);
    const gale = clamp(speed / 60, 0, 1);
    const from = Math.atan2(-weather.windX, weather.windZ);
    const side = Math.sin(from - pose.yaw);
    const rain = smoothstep(0, 3, weather.rain);

    ease(this.low.level.gain, 0.05 + gale * 0.75);
    ease(this.low.filter.frequency, 130 + gale * 420);
    ease(this.low.pan.pan, side * 0.5);
    ease(this.high.level.gain, gale ** 1.6 * 0.42);
    ease(this.high.filter.frequency, 520 + gale * 1500 + Math.sin(now * 0.7) * 160);
    ease(this.high.pan.pan, side * 0.8);
    ease(this.shower.level.gain, rain * 0.2);
    ease(this.ground.gain, 0.05 + 0.045 * (1 - daylight), 2);
    ease(this.groundFilter.frequency, 150 + clamp(weather.temperature + 8, 0, 44) * 13, 2);

    near.slice(0, VOICES).forEach(({ day, distance }, i) => {
      const voice = this.voices.find((v) => v.day === day) ?? this.voices.find((v) => !near.slice(0, VOICES).some((n) => n.day === v.day)) ?? this.voices[i];
      if (voice.day !== day) {
        voice.day = day;
        const step = Math.floor(clamp((days[day].pressure - 985) / 45, 0, 0.999) * SCALE.length);
        const pitch = ROOT * 2 ** (1 + SCALE[step] / 12);
        for (const { tone, ratio } of voice.tones) tone.frequency.setTargetAtTime(pitch * ratio, now, 0.4);
      }
      const x = days[day].x - pose.x;
      const z = days[day].z - pose.z;
      const bearing = Math.atan2(x, -z) - pose.yaw;
      ease(voice.place.positionX, Math.sin(bearing), 0.15);
      ease(voice.place.positionZ, -Math.cos(bearing), 0.15);
      ease(voice.level.gain, 0.14 * (1 - smoothstep(4, 42, distance)), 0.9);
    });
  }
}

function gain(context, value) {
  return new GainNode(context, { gain: value });
}

function noiseLoop(context, seconds) {
  const length = context.sampleRate * seconds;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = new AudioBufferSourceNode(context, { buffer, loop: true });
  source.start();
  return source;
}

function hallResponse(context, seconds) {
  const length = context.sampleRate * seconds;
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let soft = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.42 * t);
      data[i] = soft * (1 - t) ** 3.2;
    }
  }
  return buffer;
}
