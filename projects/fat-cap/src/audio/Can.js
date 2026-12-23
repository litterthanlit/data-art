// The sound of the can: noise that opens with the hand's speed and stops when it lifts.
export class Can {
  constructor() {
    this.enabled = false;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) this.open();
    else this.quiet();
  }

  open() {
    if (this.context) {
      this.context.resume();
      return;
    }
    const context = new AudioContext();
    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
    this.source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    this.tone = new BiquadFilterNode(context, { type: "bandpass", frequency: 4200, Q: 0.7 });
    this.level = new GainNode(context, { gain: 0 });
    this.source.connect(this.tone).connect(this.level).connect(context.destination);
    this.source.start();
    this.context = context;
  }

  // `speed` is relative to the hand's own pace.
  spray(speed) {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime;
    this.level.gain.setTargetAtTime(0.05 + 0.02 * Math.min(2, speed), now, 0.02);
    this.tone.frequency.setTargetAtTime(3000 + 1700 * Math.min(2.5, speed), now, 0.04);
  }

  quiet() {
    this.level?.gain.setTargetAtTime(0, this.context.currentTime, 0.03);
  }

  dispose() {
    this.context?.close();
    this.context = null;
  }
}
