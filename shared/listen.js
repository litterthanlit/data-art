// Mouse, touch and trackpad on a canvas, sent to an Orbit. Returns a function that stops listening.
//   onPoint({ x, y } | null)  the pointer moved over the canvas, or left it
//   onTap({ x, y })           pressed and let go without dragging
const TAP_PX = 4;
const LINE_PX = 16;

export function listen(canvas, orbit, { onPoint = () => {}, onTap = () => {} } = {}) {
  const fingers = new Map();
  let press = null;
  let pinch = null;

  const at = (event) => {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const down = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    fingers.set(event.pointerId, at(event));
    canvas.setPointerCapture?.(event.pointerId);
    orbit.hold();
    if (fingers.size === 1) {
      press = { id: event.pointerId, from: at(event), last: at(event), time: event.timeStamp, dragged: false };
    } else if (fingers.size === 2) {
      press = null;
      pinch = { spread: spread(), distance: orbit.goal };
    }
  };

  const move = (event) => {
    const point = at(event);
    if (!fingers.has(event.pointerId)) {
      onPoint(point);
      return;
    }
    fingers.set(event.pointerId, point);
    if (pinch && fingers.size >= 2) {
      if (spread() > 0) orbit.zoomTo((pinch.distance * pinch.spread) / spread());
    } else if (press?.id === event.pointerId) {
      if (Math.hypot(point.x - press.from.x, point.y - press.from.y) > TAP_PX) press.dragged = true;
      if (!press.dragged) return;
      orbit.drag(point.x - press.last.x, point.y - press.last.y, (event.timeStamp - press.time) / 1000);
      press.last = point;
      press.time = event.timeStamp;
    }
  };

  const up = (event) => {
    if (!fingers.delete(event.pointerId)) return;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (event.type === "pointerup") {
      onPoint(at(event));
      if (press?.id === event.pointerId && !press.dragged) onTap(at(event));
    }
    if (fingers.size === 0) {
      orbit.release(press ? (event.timeStamp - press.time) / 1000 : Infinity);
      press = null;
    }
    pinch = null;
  };

  const leave = () => {
    if (fingers.size === 0) onPoint(null);
  };

  const wheel = (event) => {
    event.preventDefault();
    const px = event.deltaY * (event.deltaMode === 1 ? LINE_PX : 1);
    // A trackpad pinch arrives as small wheel steps with ctrlKey set.
    orbit.zoomBy(Math.exp(px * (event.ctrlKey ? 0.009 : 0.0007)));
  };

  const listeners = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: leave };
  for (const [name, handler] of Object.entries(listeners)) canvas.addEventListener(name, handler);
  canvas.addEventListener("wheel", wheel, { passive: false });
  return () => {
    for (const [name, handler] of Object.entries(listeners)) canvas.removeEventListener(name, handler);
    canvas.removeEventListener("wheel", wheel);
  };
}
