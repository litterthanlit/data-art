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

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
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

    // 16 harmonic pigment bands + crisp voice pitch dashes.
    const contour = [];
    for (let s = 0; s < segments; s += 1) {
      const r = colors[colBase + s * 3];
      const g = colors[colBase + s * 3 + 1];
      const b = colors[colBase + s * 3 + 2];
      const x = padX + s * stepW;
      const isPlaying = this.playhead >= 0 && Math.abs(s / (segments - 1) - this.playhead) < 0.04;

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isPlaying ? 0.42 : 0.16})`;
      ctx.fillRect(x + 1, padY, Math.max(1, stepW - 2), innerH);

      ctx.fillStyle = isPlaying ? "#fff8ec" : `rgb(${r}, ${g}, ${b})`;
      let top = 0;
      for (let v = 0; v < 4; v += 1) {
        const midi = voicings[voiBase + s * 4 + v];
        if (midi < 24 || midi > 108) continue;
        if (midi > top) top = midi;
        const y = yFor(midi);
        ctx.fillRect(x + 2.5, y - 1, Math.max(2, stepW - 5), 2);
      }
      if (top) contour.push([x + stepW * 0.5, yFor(top)]);
    }

    // Smooth quadratic Bezier filament tracing the score's melodic arch.
    if (contour.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(contour[0][0], contour[0][1]);
      for (let i = 1; i < contour.length - 1; i += 1) {
        const mx = (contour[i][0] + contour[i + 1][0]) * 0.5;
        const my = (contour[i][1] + contour[i + 1][1]) * 0.5;
        ctx.quadraticCurveTo(contour[i][0], contour[i][1], mx, my);
      }
      const last = contour[contour.length - 1];
      ctx.lineTo(last[0], last[1]);
      ctx.strokeStyle = "rgba(255, 245, 228, 0.78)";
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.stroke();
    }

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
