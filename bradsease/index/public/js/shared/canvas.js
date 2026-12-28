// A scene can be disposed directly or by the shell aborting its mount.
export function bindCanvas(canvas, label) {
  const { cursor, touchAction } = canvas.style;
  const attributes = ['aria-label', 'tabindex'].map((name) => [
    name,
    canvas.getAttribute(name),
  ]);
  const controller = new AbortController();
  const { signal } = controller;
  canvas.setAttribute('aria-label', label);
  canvas.setAttribute('tabindex', '0');
  canvas.style.touchAction = 'none';
  return {
    signal,
    listen(target, type, handler) {
      target.addEventListener(type, handler, { signal });
    },
    restore() {
      controller.abort();
      Object.assign(canvas.style, { cursor, touchAction });
      for (const [name, value] of attributes) {
        if (value === null) canvas.removeAttribute(name);
        else canvas.setAttribute(name, value);
      }
    },
  };
}
