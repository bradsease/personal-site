import { svg, button } from '../../shared/controls.js';

const paths = {
  left: 'M15 5l-7 7 7 7',
  geo: 'M4 9a8.6 8.6 0 1 1 1 8M3 14c-8-3 14-12 18-8s-7 10-14 11M17 12h.1',
  earth:
    'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  moon: 'M20 15a9 9 0 0 1-11-12 9.4 9.4 0 1 0 11 12Z',
  l2: 'M3 12h18M15 2a4.5 10 0 1 0 .01 0ZM2 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
};
export function tool(
  label: string,
  glyph: keyof typeof paths,
  action: () => void,
  text = '',
) {
  return button(label, svg(`<path d="${paths[glyph]}"/>`) + text, action);
}
export function element(parent: ParentNode, className: string): HTMLDivElement;
export function element<K extends keyof HTMLElementTagNameMap>(
  parent: ParentNode,
  className: string,
  tag: K,
): HTMLElementTagNameMap[K];
export function element(
  parent: ParentNode,
  className: string,
  tag: keyof HTMLElementTagNameMap = 'div',
) {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}
export function drag(
  { canvas, signal }: { canvas: HTMLCanvasElement; signal: AbortSignal },
  move: (x: number, y: number) => void,
) {
  let start: PointerEvent | null;
  canvas.style.cursor = 'grab';
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || start) return;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      start = e;
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (start?.pointerId !== e.pointerId) return;
      move(e.clientX - start.clientX, e.clientY - start.clientY);
      start = e;
    },
    { signal },
  );
  canvas.addEventListener(
    'lostpointercapture',
    () => {
      start = null;
      canvas.style.cursor = 'grab';
    },
    { signal },
  );
}
