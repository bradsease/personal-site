import type { WebGLRenderer } from 'three';
import type { Renderer, Scene, SceneModule } from './shared/scene.js';
import { experiences } from './registry.js';
import { button, icon, observeRanges } from './shared/controls.js';
import { createClock } from './shared/clock.js';
import { viewportSize } from './shared/sizing.js';

type Entry = (typeof experiences)[number];
type SceneId = Entry['id'];
type ThreeModule = typeof import('./shared/three.js');
interface Selection {
  id: string;
  controller: AbortController;
  canvas?: HTMLCanvasElement;
  renderer?: Renderer;
  scene?: Scene;
}

function pageElement(id: string) {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing portfolio element #' + id);
  return element;
}

const stage = pageElement('portfolio');
const profile = pageElement('profile');
const explore = pageElement('explore');
const up = pageElement('up');
const launch = pageElement('launch');
const navigation = pageElement('experiences');
const viewport = pageElement('viewport');
const controls = pageElement('scene-controls');
const ranges = observeRanges(controls);
const transport = pageElement('transport');
const status = pageElement('scene-status');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// A still star field scales with the viewport without a canvas or animation loop.
const stars = Array.from({ length: 320 }, (_, i) => {
  const size = i % 9 ? 0 : 0.5;
  const alpha = i % 3 ? '55' : 'aa';
  return `${Math.random() * 100}vw ${Math.random() * 100}vh 0 ${size}px #c6d3ff${alpha}`;
});
pageElement('identity').style.setProperty('--stars', stars.join(','));

const snapshots = new Map<string, unknown>();
const tiles = new Map<SceneId, HTMLButtonElement>();
// The selection owns a launch from its first import through disposal.
let selection: Selection | null = null;
// Keep the original gallery row even when the visitor switches scenes.
let originRow: SceneId | null | undefined = history.state?.galleryRow;
history.scrollRestoration = 'manual';
let three: ThreeModule | null = null;
let webgl: WebGLRenderer | null = null;
let canvas2d: HTMLCanvasElement | null = null;
let paused = reduced.matches;
let homeRequested = false;
let deferredSelection: SceneId | null = null;
let animations: Animation[] = [];
const historyKey = 'bradPortfolio';
const clock = createClock((dt, dirty) => {
  const scene = selection?.scene;
  if (!scene) return;
  try {
    const changed = !paused && scene.update(dt);
    if (changed || dirty) scene.draw();
  } catch {
    fail();
  }
});

function announce(message: string) {
  status.textContent = message;
}
function fragment() {
  return location.hash.slice(1);
}
function entryFor(id: string) {
  return experiences.find((entry) => entry.id === id);
}
function cancelAnimations() {
  for (const animation of animations) animation.cancel();
  animations = [];
}
function animateNavigation(before: Map<SceneId, DOMRect>) {
  cancelAnimations();
  if (reduced.matches) return;
  for (const [id, tile] of tiles) {
    const a = before.get(id);
    const glyph = tile.querySelector('svg');
    if (!glyph) continue;
    const b = glyph.getBoundingClientRect();
    if (!a?.width || !b.width || typeof glyph.animate !== 'function') continue;
    animations.push(
      glyph.animate(
        [
          {
            transform: `translate(${a.left - b.left + (a.width - b.width) / 2}px,${a.top - b.top + (a.height - b.height) / 2}px) scale(${a.width / b.width},${a.height / b.height})`,
          },
          { transform: 'none' },
        ],
        { duration: 340, easing: 'cubic-bezier(.22,.72,.24,1)' },
      ),
    );
  }
}
// A smooth scroll can finish at the old offset when the browser toolbar
// collapses mid-scroll. Correct only a completed trip to that exact target.
let galleryTarget: number | null = null;
function settleProfile() {
  if (
    galleryTarget !== null &&
    Math.abs(profile.scrollTop - galleryTarget) < 1
  ) {
    profile.scrollTop = launch.offsetTop;
  }
  galleryTarget = null;
}
if (Reflect.has(profile, 'onscrollend')) {
  profile.addEventListener('scrollend', settleProfile);
} else {
  let timer: number | undefined;
  profile.addEventListener('scroll', () => {
    clearTimeout(timer);
    if (galleryTarget !== null) timer = setTimeout(settleProfile, 120);
  });
}
function scrollProfile(gallery: boolean) {
  galleryTarget = gallery ? launch.offsetTop : null;
  profile.scrollTo({
    top: galleryTarget ?? 0,
    behavior: reduced.matches ? 'instant' : 'smooth',
  });
  (gallery ? up : explore).focus({ preventScroll: true });
}
function layout(entry: Entry | null) {
  const live = Boolean(entry);
  const changingLayout = stage.classList.contains('live') !== live;
  const before = new Map<SceneId, DOMRect>();
  if (changingLayout && originRow && !reduced.matches) {
    for (const [id, tile] of tiles) {
      const glyph = tile.querySelector('svg');
      if (glyph) before.set(id, glyph.getBoundingClientRect());
    }
  }
  profile.hidden = live;
  viewport.hidden = transport.hidden = controls.hidden = home.hidden = !entry;
  stage.classList.toggle('live', live);
  document.body.classList.toggle('scene-open', live);
  if (changingLayout) (entry ? stage : launch).append(navigation);
  for (const [id, tile] of tiles) {
    if (entry) {
      tile.setAttribute('aria-pressed', String(id === entry.id));
      tile.removeAttribute('aria-describedby');
    } else {
      tile.removeAttribute('aria-pressed');
      tile.setAttribute('aria-describedby', id + '-description');
    }
  }
  if (!entry) {
    const row = originRow && tiles.get(originRow);
    profile.scrollTop = row ? launch.offsetTop : 0;
    (row || explore).focus({ preventScroll: true });
  }
  if (changingLayout) animateNavigation(before);
}
function playback() {
  pauseButton.title = paused ? 'Play' : 'Pause';
  pauseButton.setAttribute('aria-label', pauseButton.title);
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseButton.innerHTML = icon(paused ? 'play' : 'pause');
}
function setPaused(value: boolean) {
  paused = value;
  playback();
  try {
    selection?.scene?.setPaused?.(value);
  } catch {
    fail();
    return;
  }
  clock.pause(value);
  clock.invalidate();
  announce(value ? 'Paused' : 'Playing');
}
function disposeScene(scene: Scene | undefined) {
  try {
    scene?.dispose?.();
  } catch {
    // Continue clearing the selection even if disposal fails.
  }
}
function clearSelection() {
  clock.stop();
  if (!selection) return;
  const { id, controller, scene, canvas } = selection;
  selection = null;
  if (scene) {
    try {
      snapshots.set(id, scene.snapshot());
    } catch {
      // Keep the previous snapshot and let navigation continue.
    }
  }
  controller.abort();
  disposeScene(scene);
  if (canvas) {
    canvas.hidden = true;
    canvas.style.cursor = '';
  }
  controls.replaceChildren();
  controls.className = '';
  stage.removeAttribute('aria-busy');
}
function handleWebGLContextLost(event: Event) {
  event.preventDefault();
  if (selection?.canvas === event.currentTarget) fail();
}
function releaseWebGL() {
  if (!webgl || !three) return;
  const canvas = webgl.domElement;
  canvas.removeEventListener('webglcontextlost', handleWebGLContextLost);
  three.releaseRenderer(webgl);
  canvas.remove();
  webgl = null;
}
function makeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.hidden = true;
  return canvas;
}
function resize() {
  if (!selection?.scene) return;
  const { scene, canvas, renderer } = selection;
  const { width, height, pixelRatio } = viewportSize(viewport);
  if (!renderer || !canvas) throw new Error('Missing scene renderer');
  if ('setDrawingBufferSize' in renderer) {
    renderer.setDrawingBufferSize(width, height, pixelRatio);
  } else {
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    renderer.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }
  scene.resize(width, height, pixelRatio);
  clock.invalidate();
}
async function show(id: string) {
  clearSelection();
  const entry = entryFor(id);
  if (entry?.renderer !== 'three') releaseWebGL();
  if (!entry) {
    layout(null);
    if (id) {
      history.replaceState(null, '', location.pathname + location.search);
      announce(
        'This experience is unavailable. The profile and other experiences are available.',
      );
    }
    return;
  }
  const controller = new AbortController();
  const { signal } = controller;
  selection = { id, controller };
  stage.setAttribute('aria-busy', 'true');
  announce(`Loading ${entry.accessibleName}`);
  let scene: Scene | undefined;
  try {
    const [module, library]: [SceneModule, ThreeModule | null] =
      await Promise.all([
        entry.load(),
        entry.renderer === 'three' ? import('./shared/three.js') : null,
      ]);
    if (signal.aborted) return;
    const canvas = (library ? webgl?.domElement : canvas2d) ?? makeCanvas();
    if (library) {
      three = library;
      if (webgl) three.resetRenderer(webgl);
      else {
        webgl = three.createRenderer(canvas);
        canvas.addEventListener('webglcontextlost', handleWebGLContextLost);
      }
    } else canvas2d = canvas;
    if (!canvas.parentNode) viewport.append(canvas);
    const renderer = library ? webgl : canvas.getContext('2d');
    if (!renderer) throw new Error('Canvas 2D is unavailable');
    selection.canvas = canvas;
    paused = reduced.matches;
    controls.className = entry.id;
    canvas.setAttribute(
      'aria-label',
      `${entry.accessibleName} interactive view`,
    );
    scene = module.mount({
      canvas,
      renderer,
      controls,
      signal,
      state: snapshots.get(entry.id),
      invalidate: () => {
        if (!signal.aborted) {
          ranges.sync();
          clock.invalidate();
        }
      },
      announce: (message) => {
        if (!signal.aborted) announce(message);
      },
      paused,
    });
    if (signal.aborted) return disposeScene(scene);
    for (const method of [
      'resize',
      'update',
      'draw',
      'snapshot',
      'dispose',
    ] satisfies (keyof Scene)[]) {
      if (typeof scene?.[method] !== 'function')
        throw new Error(`Scene lacks ${method}`);
    }
    Object.assign(selection, { scene, renderer });
    ranges.sync();
    playback();
    layout(entry);
    canvas.hidden = false;
    resize();
    clock.start(!paused);
    canvas.focus({ preventScroll: true });
    announce(entry.accessibleName);
  } catch {
    if (signal.aborted) return;
    if (!selection.scene) {
      controller.abort();
      disposeScene(scene);
    }
    fail();
  } finally {
    if (!signal.aborted) stage.removeAttribute('aria-busy');
  }
}
function fail() {
  returnHome();
  announce(
    'This experience could not open. Your profile and other experiences are available.',
  );
}
function select(id: SceneId) {
  // A history traversal is asynchronous; preserve a new choice made during it.
  if (homeRequested) {
    deferredSelection = id;
    return;
  }
  if (selection?.scene && selection.id === id) return;
  const target = '#' + id;
  if (entryFor(fragment())) {
    history.replaceState(history.state, '', target);
  } else {
    originRow = id;
    history.pushState({ [historyKey]: true, galleryRow: id }, '', target);
  }
  void show(id);
}
function returnHome() {
  // Clear immediately so Escape also cancels an in-flight module.
  void show('');
  if (homeRequested) return;
  if (history.state?.[historyKey]) {
    homeRequested = true;
    history.back();
  } else {
    history.replaceState(null, '', location.pathname + location.search);
  }
}
const home = button('Home', icon('home'), () => {
  originRow = null;
  returnHome();
});
navigation.append(home);
for (const entry of experiences) {
  const tile = button(entry.accessibleName, entry.icon, () => select(entry.id));
  tile.dataset.experience = entry.id;
  const image = document.createElement('img');
  image.src = '/images/' + entry.id + '.jpg';
  image.alt = '';
  const label = document.createElement('span');
  label.textContent = entry.accessibleName;
  const description = document.createElement('small');
  description.id = entry.id + '-description';
  description.textContent = entry.description;
  label.append(description);
  tile.setAttribute('aria-describedby', description.id);
  tile.append(image, label);
  navigation.append(tile);
  tiles.set(entry.id, tile);
}
const pauseButton = button('Pause', icon('pause'), () => setPaused(!paused));
transport.append(pauseButton);
launch.append(navigation);
navigation.hidden = launch.hidden = explore.hidden = !tiles.size;
explore.addEventListener('click', () => scrollProfile(true));
up.addEventListener('click', () => scrollProfile(false));
home.hidden = true;
playback();
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!selection) {
    if (profile.scrollTop > 0) scrollProfile(false);
    return;
  }
  event.preventDefault();
  if (selection.scene?.escape?.() === true) {
    clock.invalidate();
    return;
  }
  returnHome();
});
function followLocation() {
  if (homeRequested) {
    homeRequested = false;
    if (fragment())
      history.replaceState(null, '', location.pathname + location.search);
    if (deferredSelection) {
      const id = deferredSelection;
      deferredSelection = null;
      select(id);
      return;
    }
  }
  const id = fragment();
  if (id) originRow = history.state?.galleryRow;
  if ((selection?.id ?? '') !== id) void show(id);
}
window.addEventListener('popstate', followLocation);
window.addEventListener('hashchange', followLocation);
window.addEventListener('resize', () => {
  try {
    resize();
  } catch {
    fail();
  }
});
document.addEventListener('visibilitychange', () => clock.visibility());
reduced.addEventListener('change', (event) => {
  if (event.matches) {
    cancelAnimations();
    setPaused(true);
  }
});
window.addEventListener('pagehide', () => {
  clearSelection();
  releaseWebGL();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) void show(fragment());
});
// Direct links acquire a local home entry, so Back exits rather than leaving the site.
const initial = fragment();
if (entryFor(initial) && !history.state?.[historyKey]) {
  history.replaceState(null, '', location.pathname + location.search);
  history.pushState({ [historyKey]: true }, '', '#' + initial);
}
if (initial) void show(initial);
