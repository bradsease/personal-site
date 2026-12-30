// The shell's sole requestAnimationFrame owner. Paused input gets one still frame.
export function createClock(step: (dt: number, dirty: boolean) => void) {
  let frame = 0;
  let last: number | null = null;
  let running = false;
  let continuous = false;
  let dirty = true;
  function schedule() {
    if (running && !document.hidden && !frame)
      frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    frame = 0;
    if (!running || document.hidden) {
      last = null;
      return;
    }
    const dt =
      continuous && last !== null ? Math.min((now - last) / 1000, 0.1) : 0;
    last = continuous ? now : null;
    const redraw = dirty;
    dirty = false;
    step(dt, redraw);
    if (continuous || dirty) schedule();
  }
  return {
    start(animate: boolean) {
      running = true;
      continuous = animate;
      last = null;
      dirty = true;
      schedule();
    },
    pause(value: boolean) {
      continuous = !value;
      last = null;
      if (running) schedule();
    },
    invalidate() {
      dirty = true;
      schedule();
    },
    visibility() {
      last = null;
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else {
        dirty = true;
        schedule();
      }
    },
    stop() {
      running = false;
      cancelAnimationFrame(frame);
      frame = 0;
      last = null;
    },
  };
}
