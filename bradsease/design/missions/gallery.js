import { THREE as T, disposeTree } from '../../shared/three.js';
import { button } from '../../shared/controls.js';
import { arrows, drag, element, info, offset, overlay, tool } from './common.js';
import { ids, missions } from './data.js';
import { spacecraft } from './models.js';

const angles = {
  webb: [.34,-.73,.04], roman: [.42,-.56,-.26], tdrss: [.25,-.35,-.73],
  lro: [.41,.43,-.22], aqua: [.32,-.42,.22], terra: [.53,.36,-.28],
};
const initial = id => angles[id] ?? [.34,-.38,-.24];

export function mount(ctx) {
  const { canvas, renderer, controls, signal, announce, invalidate, state } = ctx;
  const root = overlay(ctx,'gallery');
  const dial = element(root,'dial');
  const caption = element(root,'caption');
  const copy = element(caption,'copy');
  const count = arrows(caption, d => select(offset(id,d)));
  const tools = element(root,'inspect');
  const wireButton = tool('Wireframe','mesh', () => {
    wire = !wire;
    displayMode();
  });
  tools.append(tool('Zoom in','plus', () => zoomBy(1.15)),tool('Zoom out','minus', () => zoomBy(1/1.15)),
    wireButton,tool('Reset view','reset',reset));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,50);
  camera.position.z = 8;
  const pivot = new T.Group();
  const key = new T.DirectionalLight(0xfff4e6, 2.3);
  key.position.set(-4,6,3);
  const edge = new T.DirectionalLight(0xa3c6ff, 2.8);
  edge.position.set(3,1,-4);
  scene.add(pivot, new T.HemisphereLight(0xe5eeff,0xa0acde,1.24), key, edge);
  const models = {}, thumbs = {};
  let id = state?.id ?? 'webb', anglesNow = state?.angles ?? [...initial(id)];
  let zoom = state?.zoom ?? 1, wire = state?.wire ?? false;
  let width, height, radius, fresh = true, time = state?.time ?? 0;
  controls.classList.add('fleet');
  for (const key of ids) {
    models[key] = spacecraft(key);
    const thumb = button(missions[key].name, `<canvas width="192" height="100"></canvas><span>${missions[key].name}</span>`,
      () => select(key));
    thumbs[key] = thumb;
    controls.append(thumb);
  }
  function centerButton() {
    const thumb = thumbs[id];
    controls.scrollLeft = thumb.offsetLeft + (thumb.offsetWidth-controls.clientWidth)/2;
  }
  function displayMode() {
    wireButton.setAttribute('aria-pressed', wire);
    pivot.traverse(part => {
      if (part.material) part.material.wireframe = wire;
    });
    invalidate();
  }
  function reset() {
    zoom = 1; time = 0;
    wire = false;
    anglesNow = [...initial(id)];
    displayMode();
  }
  function select(next) {
    id = next;
    zoom = 1; time = 0;
    anglesNow = [...initial(next)];
    show();
    announce(missions[id].title);
  }
  function show() {
    pivot.clear();
    pivot.add(models[id]);
    info(copy,id);
    count(id);
    for (const key of ids) thumbs[key].setAttribute('aria-pressed',key === id);
    centerButton();
    displayMode();
  }

  // Render the strip once with the shared renderer, before the first full frame.
  function thumbnails() {
    const ratio = renderer.getPixelRatio();
    renderer.setScissorTest(true);
    renderer.setViewport(0,0,192/ratio,100/ratio);
    renderer.setScissor(0,0,192/ratio,100/ratio);
    Object.assign(camera,{ left: -1.24, right: 1.24, top: .646, bottom: -.646 });
    camera.updateProjectionMatrix();
    for (const key of ids) {
      pivot.clear();
      pivot.add(models[key]);
      pivot.rotation.set(...initial(key),'ZXY');
      pivot.scale.setScalar(key === 'tdrss' ? .72 : key === 'roman' ? .84 : 1);
      renderer.render(scene,camera);
      thumbs[key].firstChild.getContext('2d').drawImage(canvas,0,canvas.height-100,192,100,0,0,192,100);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,width,height);
    show();
    fresh = false;
  }
  function zoomBy(factor) {
    zoom = T.MathUtils.clamp(zoom*factor,.65,2.6);
    invalidate();
  }
  function turn(dx,dy) {
    anglesNow[0] += dy*.009;
    anglesNow[1] += dx*.009;
  }
  drag(ctx,turn);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY*.0015));
  }, { signal, passive:false });
  canvas.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') select(offset(id,e.key === 'ArrowLeft' ? -1 : 1));
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') turn(0,e.key === 'ArrowUp' ? -20 : 20);
    else if (e.key === '+' || e.key === '=') zoomBy(1.15);
    else if (e.key === '-') zoomBy(1/1.15);
    else return;
    e.preventDefault();
    invalidate();
  }, { signal });
  return {
    resize(w,h) {
      width=w; height=h;
      const stacked = (w<=760 && h>w) || h>w*1.04;
      root.classList.toggle('stacked',stacked);
      const x = stacked ? w*.47 : w*.659;
      const y = stacked ? (h - 246)*.5 : h*.465;
      radius = Math.max(40, Math.min(stacked ? w*.389 : w*.26, (stacked ? y-69 : y-50)*.95));
      dial.style.cssText = `left:${x}px;top:${y}px;width:${radius*2}px`;
      tools.style.top = y+'px';
      Object.assign(camera,{ left:-x, right:w-x, top:y, bottom:y-h });
      camera.updateProjectionMatrix();
      centerButton();
    },
    update(dt) { time += dt; return true; },
    draw() {
      if (fresh) {
        thumbnails();
        this.resize(width,height);
      }
      root.classList.toggle('zoomed',zoom > 1.21);
      pivot.rotation.set(anglesNow[0], anglesNow[1] + .43 * Math.sin(time * .22), anglesNow[2], 'ZXY');
      const scale = id === 'webb' ? 1.18 : id === 'tdrss' ? .93 : 1.04;
      pivot.scale.setScalar(radius*zoom*scale);
      camera.far = 12 + pivot.scale.x*4;
      camera.position.z = camera.far*.5;
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
    },
    snapshot: () => ({ id, angles: anglesNow, wire, zoom, time }),
    dispose() { Object.values(models).forEach(disposeTree); },
  };
}
