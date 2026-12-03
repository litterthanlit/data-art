// Renders a work's 16-segment harmonic pigment tapestry, voice pitch contour,
// and live playhead indicator inside the inspector plate.

export class HarmonicPlate {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.archive = null;
    this.workIndex = null;
    this.playhead = -1;
  }

  show(archive, index) {
    this.archive = archive;
    this.workIndex = index;
    this.draw();
  }

  setPlayhead(value) {
    this.playhead = value;
    if (this.workIndex !== null) this.draw();
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx || !this.archive || this.workIndex === null) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = this.canvas.clientWidth || 268;
    const height = this.canvas.clientHeight || 112;
    if (this.canvas.width !== Math.round(width * dpr) || this.canvas.height !== Math.round(height * dpr)) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#08080c";
    ctx.fillRect(0, 0, width, height);

    const { segments, colors, voicings } = this.archive;
    const colBase = this.workIndex * segments * 3;
    const voiBase = this.workIndex * segments * 4;
    const padX = 12;
    const padY = 14;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const stepW = innerW / segments;

    // Collect pitch bounds across the piece for crisp vertical framing.
    let minMidi = 127;
    let maxMidi = 0;
    for (let s = 0; s < segments; s += 1) {
      for (let v = 0; v < 4; v += 1) {
        const midi = voicings[voiBase + s * 4 + v];
        if (midi >= 24 && midi <= 108) {
          if (midi < minMidi) minMidi = midi;
          if (midi > maxMidi) maxMidi = midi;
        }
      }
    }
    if (minMidi > maxMidi) {
      minMidi = 54;
      maxMidi = 78;
    }
    const span = Math.max(12, maxMidi - minMidi + 6);
    const low = minMidi - 3;
    const yFor = (midi) => padY + innerH - ((midi - low) / span) * innerH;

    // 16 harmonic pigment bands + subtle hairlines.
    for (let s = 0; s < segments; s += 1) {
      const r = colors[colBase + s * 3];
      const g = colors[colBase + s * 3 + 1];
      const b = colors[colBase + s * 3 + 2];
      const x = padX + s * stepW;
      const isPlaying = this.playhead >= 0 && Math.abs(s / (segments - 1) - this.playhead) < 0.04;

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isPlaying ? 0.42 : 0.18})`;
      ctx.fillRect(x + 1, padY, Math.max(1, stepW - 2), innerH);

      // Voice pitch dashes inside each segment
      ctx.fillStyle = isPlaying ? "#fff8ec" : `rgb(${r}, ${g}, ${b})`;
      for (let v = 0; v < 4; v += 1) {
        const midi = voicings[voiBase + s * 4 + v];
        if (midi < 24 || midi > 108) continue;
        const y = yFor(midi);
        ctx.fillRect(x + 2.5, y - 1.25, Math.max(2, stepW - 5), 2.5);
      }
    }

    // Upper voice contour filament tracing the score's melodic arch.
    ctx.beginPath();
    let started = false;
    for (let s = 0; s < segments; s += 1) {
      let top = 0;
      for (let v = 0; v < 4; v += 1) {
        const midi = voicings[voiBase + s * 4 + v];
        if (midi > top) top = midi;
      }
      if (!top) continue;
      const x = padX + (s + 0.5) * stepW;
      const y = yFor(top);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = "rgba(255, 245, 228, 0.72)";
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Active audio playhead rule.
    if (this.playhead >= 0) {
      const px = padX + this.playhead * innerW;
      ctx.strokeStyle = "rgba(242, 196, 141, 0.9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, padY - 4);
      ctx.lineTo(px, padY + innerH + 4);
      ctx.stroke();
    }

    ctx.restore();
  }
}
