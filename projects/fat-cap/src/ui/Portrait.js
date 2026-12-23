// The tag on its card, written in step with the sculpture.
export class Portrait {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
  }

  show(tag) {
    this.tag = tag;
    this.at = -1;
  }

  // `at` is how much of the hand's time has passed, 0 to 1.
  draw(at) {
    if (!this.tag || at === this.at) return;
    this.at = at;
    const { canvas, context, tag } = this;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    context.clearRect(0, 0, width, height);
    const scale = Math.min((width * 0.84) / (tag.width + tag.radius * 2), (height * 0.76) / (1 + tag.radius * 2));
    context.setTransform(scale, 0, 0, scale, (width - tag.width * scale) / 2, (height - scale) / 2);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.globalAlpha = 0.13;
    this.stroke(1, tag.radius * 1.5);
    context.globalAlpha = 1;
    this.stroke(at, tag.radius * 1.9);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  stroke(until, width) {
    const { context, tag } = this;
    const { line, end } = tag;
    context.strokeStyle = tag.ink;
    context.lineWidth = width;
    context.beginPath();
    for (let i = 0; i < line.length && line[i + 2] <= until * end + 1e-6; i += 5) {
      if (line[i + 4]) context.moveTo(line[i], line[i + 1]);
      context.lineTo(line[i], line[i + 1]);
    }
    context.stroke();
  }
}
