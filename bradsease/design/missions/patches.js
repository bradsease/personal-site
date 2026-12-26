import { button } from '../../shared/controls.js';
import { arrows, element, info, offset, overlay, tool } from './common.js';
import { ids, missions } from './data.js';
import { badge } from './badges.js';

export function mount(ctx) {
  const { canvas, renderer, signal, announce, invalidate, state } = ctx;
  const root = overlay(ctx,'patches');
  const collection = element(root,'collection');
  collection.innerHTML = '<h1>Mission patches</h1>';
  const rack = element(collection,'rack');
  const detail = element(root,'single');
  const large = element(detail,'enlarged');
  const notes = element(detail,'notes');
  const copy = element(notes,'copy');
  const source = element(notes,'source','a');
  source.textContent = 'Explore at NASA ↗';
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  const count = arrows(notes,delta => show(offset(selected,delta)));
  const close = tool('Back to collection','close',() => show(null));
  detail.append(close);
  const patches = {};
  let selected, time = 0;
  for (const id of ids) {
    const tile = button(missions[id].name,`<img src="${badge(id)}" alt="">`,() => show(id));
    tile.addEventListener('pointermove', e => {
      const box = tile.getBoundingClientRect();
      const x = (e.clientX-box.left)/box.width-.5, y = (e.clientY-box.top)/box.height-.5;
      tile.style.setProperty('--tilt', `rotateX(${-y*24}deg) rotateY(${x*24}deg)`);
    });
    tile.addEventListener('pointerleave', () => tile.style.removeProperty('--tilt'));
    patches[id] = tile;
    rack.append(tile);
  }
  function show(id, initial = false) {
    const previous = selected;
    selected = id;
    collection.hidden = !!id;
    detail.hidden = !id;
    if (id) {
      large.replaceChildren(patches[id].firstChild.cloneNode());
      info(copy,id);
      source.href = missions[id].url;
      count(id);
      if (!initial && !previous) close.focus({ preventScroll:true });
      announce(missions[id].title);
    } else {
      if (previous) patches[previous].focus({ preventScroll:true });
      announce('Mission patches');
    }
    invalidate();
  }
  show(state?.selected ?? null,true);
  root.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    if (selected) show(offset(selected,delta));
    else {
      const index = ids.findIndex(id=>patches[id] === e.target);
      patches[ids[(index+delta+ids.length)%ids.length]].focus();
    }
  },{ signal });
  canvas.addEventListener('keydown', e => {
    if (e.key === 'Enter') (selected ? close : patches[ids[0]]).click();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (selected) show(offset(selected,e.key === 'ArrowLeft' ? -1 : 1));
      else patches[ids[0]].focus();
    }
  }, { signal });
  // Tile a fine woven backing. Animate only its light with the shell clock.
  const tile = document.createElement('canvas');
  tile.width = tile.height = 96;
  const paint = tile.getContext('2d');
  for (let x=0; x<96;x++) for (let y=0;y<96;y++) {
    const value = (x+y)%4 === 0 ? 14 : Math.random()*11;
    paint.fillStyle = `rgb(${11+value},${15+value},${31+value})`;
    paint.fillRect(x,y,1,1);
  }
  const pattern = renderer.createPattern(tile,'repeat');
  return {
    resize(w,h) {
      renderer.fillStyle = pattern;
      renderer.fillRect(0,0,w,h);
      root.classList.toggle('tall',h > w*.9);
    },
    update(dt) { time += dt; return true; },
    draw() { root.style.setProperty('--light', (48+24*Math.sin(.35*time))+'%'); },
    snapshot: () => ({ selected }),
    escape() { if (!selected) return false; show(null); return true; },
    dispose() {},
  };
}
