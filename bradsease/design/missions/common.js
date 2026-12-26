import { button } from '../../shared/controls.js';
import { missions, ids } from './data.js';

const paths = {
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M6 18L18 6',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  mesh: 'M12 2l9 5v10l-9 5-9-5V7l9-5Zm0 0v10m9-5L3 17m0-10 18 10m-9-5v10',
  plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
  earth: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  moon: 'M20 15a9 9 0 0 1-11-12 9.4 9.4 0 1 0 11 12Z',
  l2: 'M3 12h18M15 2a4.5 10 0 1 0 .01 0ZM2 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
};
export function tool(label, glyph, action, text = '') {
  return button(label, `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[glyph]}"/></svg>${text}`, action);
}
export function element(parent, className, tag = 'div') {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}
export function overlay({ canvas, signal }, name) {
  const root = element(canvas.parentNode, 'study ' + name);
  signal.addEventListener('abort', () => root.remove(), { once: true });
  return root;
}
export function info(target, id) {
  const m = missions[id];
  target.innerHTML = `<div class="eyebrow">${m.orbit} <i></i> ${m.year}</div>
    <h1>${m.name}</h1><h2>${m.title}</h2><p>${m.text}</p>`;
}
export function arrows(parent, step) {
  const nav = element(parent, 'steps');
  const count = document.createElement('span');
  nav.append(tool('Previous mission', 'left', () => step(-1)), count,
    tool('Next mission', 'right', () => step(1)));
  return id => { count.textContent = `0${ids.indexOf(id) + 1} / 09`; };
}
export function offset(id, delta) {
  return ids[(ids.indexOf(id) + delta + ids.length) % ids.length];
}
export function drag({ canvas, signal, invalidate }, move) {
  let start;
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || start) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
    start = e;
  }, { signal });
  canvas.addEventListener('pointermove', e => {
    if (start?.pointerId !== e.pointerId) return;
    move(e.clientX - start.clientX, e.clientY - start.clientY);
    start = e;
    invalidate();
  }, { signal });
  canvas.addEventListener('lostpointercapture', () => {
    start = null;
    canvas.style.cursor = 'grab';
  }, { signal });
}
