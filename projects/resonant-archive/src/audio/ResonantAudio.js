// Procedural Web Audio acoustic engine for auditioning real 16-bar harmonic reductions.
// Muted by default; creates its AudioContext lazily on explicit user opt-in.

const STEP_MS = 460; // contemplative pacing (~7.4s per 16-bar phrase)

export class ResonantAudio {
  constructor({ onProgress = () => {} } = {}) {
    this.enabled = false;
    this.onProgress = onProgress;
    this.ctx = null;
    this.master = null;
    this.dry = null;
    this.wet = null;
    this.timer = null;
    this.activeWork = null;
    this.voicings = null;
    this.segments = 16;
    this.step = 0;
    this.loop = false;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    if (!this.enabled) {
      this.stop();
      if (this.ctx?.state === "running") this.ctx.suspend().catch(() => {});
      return;
    }
    this.ensureContext();
    if (this.ctx?.state === "suspended") this.ctx.resume().catch(() => {});
    if (this.voicings && this.activeWork !== null) {
      this.startSequence();
    }
  }

  audition(workIndex, voicings, { loop = false } = {}) {
    if (workIndex === null || workIndex === undefined || !voicings) {
      this.activeWork = null;
      this.voicings = null;
      this.stop();
      return;
    }

    const sameWork = this.activeWork === workIndex;
    this.activeWork = workIndex;
    this.voicings = voicings;
    this.segments = Math.floor(voicings.length / 4);
    this.loop = loop;

    if (!this.enabled) return;
    if (sameWork && this.timer !== null) return;
    this.startSequence();
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.onProgress(-1);
  }

  startSequence() {
    this.stop();
    this.ensureContext();
    if (!this.ctx || !this.voicings) return;
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});

    this.step = 0;
    this.triggerStep();
    this.timer = window.setInterval(() => this.triggerStep(), STEP_MS);
  }

  triggerStep() {
    if (!this.enabled || !this.voicings || !this.ctx) {
      this.stop();
      return;
    }
    if (this.step >= this.segments) {
      if (this.loop) {
        this.step = 0;
      } else {
        this.stop();
        return;
      }
    }

    const base = this.step * 4;
    const notes = [];
    for (let i = 0; i < 4; i += 1) {
      const midi = this.voicings[base + i];
      if (midi >= 24 && midi <= 108) notes.push(midi);
    }

    if (notes.length) {
      this.playChord(notes);
    }
    this.onProgress((this.step + 0.5) / this.segments); // the middle of this part of the score
    this.step += 1;
  }

  playChord(notes) {
    const now = this.ctx.currentTime;
    const count = notes.length;
    const perVoice = 0.24 / Math.sqrt(count);

    notes.forEach((midi, idx) => {
      const freq = 440 * 2 ** ((midi - 69) / 12);
      // Slight human arpeggio roll across voices (14ms) so chords bloom like a felt piano.
      const onset = now + idx * 0.014;
      const decay = midi < 52 ? 1.55 : 1.15;

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.setValueAtTime(freq, onset);
      osc2.frequency.setValueAtTime(freq * 2.001, onset); // faint warm overtone

      const overtoneGain = this.ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.08, onset);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0008, onset + 0.35);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, onset);
      env.gain.linearRampToValueAtTime(perVoice, onset + 0.022);
      env.gain.exponentialRampToValueAtTime(0.0005, onset + decay);

      osc1.connect(env);
      osc2.connect(overtoneGain);
      overtoneGain.connect(env);
      env.connect(this.dry);
      env.connect(this.wet);

      osc1.start(onset);
      osc2.start(onset);
      osc1.stop(onset + decay + 0.05);
      osc2.stop(onset + decay + 0.05);
    });
  }

  ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2800;
    filter.Q.value = 0.6;

    const master = ctx.createGain();
    master.gain.value = 0.65;

    const dry = ctx.createGain();
    dry.gain.value = 0.68;

    const wet = ctx.createGain();
    wet.gain.value = 0.36;

    const convolver = ctx.createConvolver();
    convolver.buffer = buildHallImpulse(ctx, 2.2, 2.8);

    dry.connect(filter);
    wet.connect(convolver);
    convolver.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.master = master;
    this.dry = dry;
    this.wet = wet;
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

function buildHallImpulse(ctx, seconds, decay) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      const white = Math.random() * 2 - 1;
      // Gently low-pass the tail so the hall sounds like dark timber, not bright hiss.
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * (1 - t) ** decay;
    }
  }
  return buffer;
}
