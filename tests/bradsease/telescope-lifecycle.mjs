import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const moduleRoot = new URL(
  '../../bradsease/index/public/js/scenes/telescope/',
  import.meta.url,
);
const modelText = await readFile(new URL('model.js', moduleRoot), 'utf8');
const modelURL = `data:text/javascript;base64,${Buffer.from(modelText).toString('base64')}`;
const indexText = (
  await readFile(new URL('index.js', moduleRoot), 'utf8')
).replace("'./model.js'", JSON.stringify(modelURL));
const { mount } = await import(
  `data:text/javascript;base64,${Buffer.from(indexText).toString('base64')}`
);

class Element extends EventTarget {
  constructor(document) {
    super();
    this.ownerDocument = document;
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
    };
    this.attributes = new Map();
    this.children = [];
    this.parts = new Map();
    this.value = '';
  }
  set innerHTML(value) {
    this.html = value;
    for (const selector of [
      '[data-exposure]',
      '[data-noise]',
      '[data-progress]',
      '.progress-value',
    ]) {
      this.parts.set(selector, new Element(this.ownerDocument));
    }
  }
  querySelector(selector) {
    return this.parts.get(selector);
  }
  append(child) {
    this.children.push(child);
    child.parent = this;
  }
  remove() {
    if (this.parent)
      this.parent.children = this.parent.children.filter(
        (child) => child !== this,
      );
  }
  setAttribute(key, value) {
    this.attributes.set(key, String(value));
  }
  getAttribute(key) {
    return this.attributes.get(key) ?? null;
  }
  removeAttribute(key) {
    this.attributes.delete(key);
  }
  focus() {
    this.focused = true;
  }
  setPointerCapture(id) {
    this.capture = id;
  }
  hasPointerCapture(id) {
    return this.capture === id;
  }
  releasePointerCapture() {
    this.capture = null;
  }
}

function harness({ paused = false, state = {} } = {}) {
  const view = new EventTarget(),
    viewEvents = [],
    forbiddenAccess = [];
  let clock = 100;
  view.performance = { now: () => clock };
  // Negative capability guards: mounting or interacting must not probe phone
  // APIs, request permission, install window listeners or start timers.
  for (const name of [
    'Gyroscope',
    'DeviceOrientationEvent',
    'DeviceMotionEvent',
    'navigator',
    'screen',
    'orientation',
  ]) {
    Object.defineProperty(view, name, {
      get() {
        forbiddenAccess.push(name);
        throw new Error(`Unexpected phone API access: ${name}`);
      },
    });
  }
  for (const name of ['setTimeout', 'clearTimeout'])
    view[name] = () => {
      forbiddenAccess.push(name);
      throw new Error(`Unexpected scene timer: ${name}`);
    };
  view.addEventListener = (...args) => {
    viewEvents.push(args[0]);
    EventTarget.prototype.addEventListener.call(view, ...args);
  };
  const document = new EventTarget();
  document.defaultView = view;
  document.hidden = false;
  const draws = { frames: 0, puts: 0, lastPixels: null, lines: [] };
  const context = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (image) => {
      draws.puts++;
      draws.lastPixels = image.data.slice();
    },
    setTransform() {},
    drawImage() {
      draws.frames++;
    },
    beginPath() {
      draws.lines = [];
    },
    moveTo(x, y) {
      draws.lines.push({ x, y });
    },
    lineTo(x, y) {
      draws.lines.push({ x, y });
    },
    stroke() {},
  };
  document.createElement = () => {
    const element = new Element(document);
    element.getContext = () => context;
    return element;
  };
  const canvas = document.createElement('canvas'),
    controls = new Element(document);
  const abort = new AbortController(),
    messages = [];
  let invalidations = 0;
  const scene = mount({
    canvas,
    renderer: context,
    controls,
    signal: abort.signal,
    paused,
    state,
    invalidate: () => invalidations++,
    announce: (message) => messages.push(message),
  });
  scene.resize(180, 140, 1);
  const root = controls.children[0];
  return {
    scene,
    canvas,
    controls,
    abort,
    view,
    document,
    draws,
    messages,
    viewEvents,
    forbiddenAccess,
    input: root.querySelector('[data-exposure]'),
    noise: root.querySelector('[data-noise]'),
    ring: root.querySelector('.progress-value'),
    progress: root.querySelector('[data-progress]'),
    tick: (dt) => {
      clock += dt * 1000;
      return scene.update(dt);
    },
    clock: (value) => {
      clock = value;
    },
    invalidations: () => invalidations,
  };
}

function fire(target, name, values = {}) {
  const event = new Event(name, { cancelable: true });
  for (const [key, value] of Object.entries(values))
    Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
  return event;
}

test('shell-owned clock advances ring without redrawing held detector image', () => {
  const h = harness({ state: { exposure: 1 } });
  h.scene.draw();
  const held = h.scene.snapshot().frame;
  assert.equal(h.tick(0.5), false);
  assert.equal(h.progress.getAttribute('aria-valuenow'), '50');
  assert.ok(
    Math.abs(Number(h.ring.style.strokeDashoffset) - 113.097 / 2) < 1e-5,
  );
  assert.deepEqual(h.scene.snapshot().frame, held);
  assert.equal(h.draws.puts, 1);
  assert.equal(h.tick(0.5), true);
  h.scene.draw();
  assert.equal(h.draws.puts, 2);
  assert.equal(h.progress.getAttribute('aria-valuenow'), '0');
  h.scene.dispose();
});

test('pause freezes shutter, progress, brightness and grain while noise remains adjustable', () => {
  const h = harness({ state: { exposure: 1 } });
  h.tick(0.5);
  h.scene.draw();
  h.scene.setPaused(true);
  const before = h.scene.snapshot();
  const pixels = h.draws.lastPixels.slice(),
    ring = h.ring.style.strokeDashoffset;
  h.tick(3);
  assert.deepEqual(h.scene.snapshot(), before);
  assert.equal(h.ring.style.strokeDashoffset, ring);
  h.noise.value = '100';
  fire(h.noise, 'input');
  h.scene.draw();
  assert.notDeepEqual(h.draws.lastPixels, pixels);
  assert.deepEqual(h.scene.snapshot().frame, before.frame);
  h.noise.value = '36';
  fire(h.noise, 'input');
  h.scene.draw();
  assert.deepEqual(h.draws.lastPixels, pixels);
  h.scene.setPaused(false);
  h.tick(0.5);
  assert.equal(h.scene.snapshot().serial, 1);
  h.scene.dispose();
});

test('start-paused honors reduced motion; manual input is deferred without advancing capture', () => {
  const h = harness({ paused: true });
  const before = h.scene.snapshot();
  h.tick(1);
  fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  assert.equal(h.scene.snapshot().time, before.time);
  assert.deepEqual(h.scene.snapshot().frame, before.frame);
  assert.equal(h.scene.snapshot().camera.x, before.camera.x + 12);
  h.scene.setPaused(false);
  h.tick(0.1);
  assert.ok(h.scene.snapshot().time > before.time);
  assert.ok(h.scene.snapshot().path.some((point) => point.x === 12));
  h.scene.dispose();
});

test('sub-refresh progress stays full; changing exposure waits for the next shutter opening', () => {
  const h = harness({ state: { exposure: 0.01 } });
  h.tick(1 / 60);
  assert.equal(h.progress.getAttribute('aria-valuenow'), '100');
  h.input.value = '100';
  fire(h.input, 'input');
  assert.equal(h.scene.snapshot().activeDuration, 0.01);
  h.tick(1 / 60);
  assert.equal(h.scene.snapshot().activeDuration, 4);
  h.scene.dispose();
});

test('mouse drag and arrow keys preserve their pan directions and movement history', () => {
  const h = harness({ state: { exposure: 1 } });
  assert.equal(h.canvas.tabIndex, 0);
  assert.equal(h.canvas.style.touchAction, 'none');
  fire(h.canvas, 'pointerdown', {
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    button: 0,
  });
  assert.equal(h.canvas.focused, true);
  h.clock(130);
  fire(h.canvas, 'pointermove', {
    pointerId: 1,
    clientX: 40,
    clientY: 20,
    timeStamp: 130,
  });
  assert.ok(h.scene.snapshot().camera.x < 0 && h.scene.snapshot().camera.y < 0);
  h.clock(160);
  fire(h.canvas, 'pointermove', {
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    timeStamp: 160,
  });
  fire(h.canvas, 'pointerup', { pointerId: 1 });
  h.tick(0.2);
  assert.ok(
    h.scene.snapshot().path.some((point) => point.x < 0 && point.y < 0),
  );
  assert.deepEqual(h.scene.snapshot().camera, { x: 0, y: 0 });
  const event = fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  assert.equal(event.defaultPrevented, true);
  fire(h.canvas, 'keydown', { key: 'ArrowDown', shiftKey: true });
  assert.deepEqual(h.scene.snapshot().camera, { x: 12, y: 36 });
  h.scene.dispose();
});

test('one-finger coalesced turns survive a return to the starting point without changing the held image', () => {
  const h = harness({ state: { exposure: 1 } });
  h.scene.draw();
  const held = h.scene.snapshot().frame,
    pixels = h.draws.lastPixels.slice();
  fire(h.canvas, 'pointerdown', {
    pointerId: 3,
    pointerType: 'touch',
    clientX: 40,
    clientY: 40,
  });
  fire(h.canvas, 'pointerdown', {
    pointerId: 4,
    pointerType: 'touch',
    clientX: 100,
    clientY: 100,
  });
  fire(h.canvas, 'pointermove', { pointerId: 4, clientX: 150, clientY: 150 });
  assert.deepEqual(h.scene.snapshot().camera, { x: 0, y: 0 });
  h.clock(140);
  fire(h.canvas, 'pointermove', {
    pointerId: 3,
    clientX: 40,
    clientY: 40,
    getCoalescedEvents: () => [
      { clientX: 50, clientY: 40, timeStamp: 110 },
      { clientX: 40, clientY: 50, timeStamp: 125 },
      { clientX: 40, clientY: 40, timeStamp: 140 },
    ],
  });
  h.tick(0.1);
  const path = h.scene.snapshot().path;
  assert.ok(path.some((point) => point.x < 0));
  assert.ok(path.some((point) => point.y < 0));
  assert.deepEqual(h.scene.snapshot().camera, { x: 0, y: 0 });
  h.scene.draw();
  assert.deepEqual(h.scene.snapshot().frame, held);
  assert.deepEqual(h.draws.lastPixels, pixels);
  assert.equal(h.draws.puts, 1);
  fire(h.canvas, 'pointercancel', { pointerId: 3 });
  assert.equal(h.canvas.hasPointerCapture(3), false);
  fire(h.canvas, 'pointermove', { pointerId: 3, clientX: 100, clientY: 100 });
  assert.deepEqual(h.scene.snapshot().camera, { x: 0, y: 0 });
  h.scene.dispose();
});

test('hidden time does not advance capture or leave delayed manual input on return', () => {
  const h = harness({ state: { exposure: 1 } });
  h.tick(0.2);
  const before = h.scene.snapshot(),
    ring = h.ring.style.strokeDashoffset;
  h.document.hidden = true;
  fire(h.document, 'visibilitychange');
  h.clock(90000);
  assert.equal(h.scene.update(100), false);
  assert.deepEqual(h.scene.snapshot(), before);
  assert.equal(h.ring.style.strokeDashoffset, ring);
  h.document.hidden = false;
  fire(h.document, 'visibilitychange');
  h.clock(90010);
  fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  const resumed = h.scene.snapshot();
  assert.ok(resumed.queue.every((point) => point.time <= resumed.time + 0.05));
  h.tick(0.1);
  assert.ok(h.scene.snapshot().path.some((point) => point.x === 12));
  assert.deepEqual(h.scene.snapshot().frame, before.frame);
  assert.ok(Math.abs(h.scene.snapshot().time - 0.3) < 1e-8);
  h.scene.dispose();
});

test('stale host clocks are bounded even without a visibility event', () => {
  const h = harness({ state: { exposure: 1 } });
  h.clock(90000);
  fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  const snapshot = h.scene.snapshot();
  assert.ok(
    snapshot.queue.every((point) => point.time <= snapshot.time + 0.05),
  );
  h.tick(0.1);
  assert.ok(h.scene.snapshot().path.some((point) => point.x === 12));
  h.scene.dispose();
});

test('plain snapshots retain manual view, pending exposure, noise and active path across remount', () => {
  const h = harness({ state: { exposure: 1 } });
  fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  h.tick(0.2);
  h.scene.setPaused(true);
  fire(h.canvas, 'keydown', { key: 'ArrowUp' });
  h.input.value = '80';
  fire(h.input, 'input');
  h.noise.value = '54';
  fire(h.noise, 'input');
  const state = JSON.parse(JSON.stringify(h.scene.snapshot()));
  h.scene.dispose();
  const restored = harness({ paused: true, state });
  assert.deepEqual(restored.scene.snapshot(), state);
  assert.deepEqual(state.camera, { x: 12, y: -12 });
  restored.scene.setPaused(false);
  restored.tick(0.1);
  assert.ok(restored.scene.snapshot().path.some((point) => point.y === -12));
  assert.equal(restored.scene.snapshot().activeDuration, 1);
  assert.equal(restored.scene.snapshot().noise, 0.54);
  restored.scene.dispose();
});

test('repeat mount and dispose restore attributes, release capture and detach all input handlers', () => {
  for (let i = 0; i < 5; i++) {
    const h = harness();
    fire(h.canvas, 'pointerdown', {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
      button: 0,
    });
    const before = h.scene.snapshot(),
      frames = h.draws.frames;
    h.abort.abort();
    h.scene.dispose();
    assert.equal(h.canvas.hasPointerCapture(1), false);
    fire(h.canvas, 'pointermove', { pointerId: 1, clientX: 40, clientY: 40 });
    fire(h.canvas, 'keydown', { key: 'ArrowDown' });
    h.noise.value = '100';
    fire(h.noise, 'input');
    h.document.hidden = true;
    fire(h.document, 'visibilitychange');
    assert.equal(h.scene.update(1), false);
    h.scene.draw();
    assert.deepEqual(h.scene.snapshot(), before);
    assert.equal(h.draws.frames, frames);
    assert.equal(h.controls.children.length, 0);
    assert.equal(h.canvas.getAttribute('aria-label'), null);
    assert.equal(h.canvas.style.touchAction, undefined);
    assert.deepEqual(h.forbiddenAccess, []);
  }
});

test('toolbar contains only two sliders and the scene never accesses phone motion or permissions', async () => {
  const h = harness();
  const html = h.controls.children[0].html;
  assert.equal((html.match(/<input\b/g) || []).length, 2);
  assert.equal((html.match(/<label\b/g) || []).length, 2);
  assert.doesNotMatch(html, /<button\b|data-tilt|Phone tilt/);
  assert.equal(h.noise.style['--v'], '36%');
  const before = h.scene.snapshot();
  for (const name of [
    'deviceorientation',
    'devicemotion',
    'orientationchange',
    'reading',
  ]) {
    fire(h.view, name, { alpha: 90, beta: 60, gamma: -45, x: 1, y: 1, z: 1 });
  }
  assert.deepEqual(h.scene.snapshot(), before);
  assert.deepEqual(h.viewEvents, []);
  assert.deepEqual(h.forbiddenAccess, []);
  assert.deepEqual(h.messages, []);
  assert.doesNotMatch(
    indexText + modelText,
    /Gyroscope|DeviceOrientation|DeviceMotion|requestPermission|orientationchange|data-tilt|angularDelta|orientationOffset|setTimeout|clearTimeout/,
  );
  const files = await readdir(moduleRoot);
  assert.ok(
    !files.includes('gyroscope.js') && !files.includes('orientation.js'),
  );
  h.scene.dispose();
});

test('scene-local styles keep the thin progress ring concentric and the two-slider toolbar centered', () => {
  const h = harness();
  const html = h.controls.children[0].html;
  assert.match(
    html,
    /#portfolio \.telescope-tools svg\.telescope-progress[^}]*left:50%;top:50%;width:42px;height:42px/,
  );
  assert.match(html, /translate\(-50%,-50%\) rotate\(-90deg\)/);
  assert.match(
    html,
    /#scene-controls \.telescope-tools \.control-group[^}]*flex-wrap:nowrap[^}]*margin:0/,
  );
  assert.match(
    html,
    /\.telescope-tools\{[^}]*justify-content:center;flex-wrap:wrap/,
  );
  assert.match(html, /#scene-controls \.telescope-tools input\[type=range\]/);
  assert.match(html, /cx="21" cy="21" r="18"/);
  h.scene.dispose();
});

test('reticle lower corners reserve a clear gap above the controls', () => {
  const h = harness();
  h.canvas.getBoundingClientRect = () => ({ top: 0 });
  h.controls.getBoundingClientRect = () => ({ top: 110 });
  h.scene.draw();
  assert.ok(h.draws.lines.length > 12);
  assert.ok(h.draws.lines.every((point) => point.y <= 94));
  h.scene.dispose();
});

test('noise can be enabled after clean captures without rerolling the held exposure', () => {
  const h = harness({ state: { noise: 0, exposure: 1 }, paused: true });
  h.scene.draw();
  const clean = h.draws.lastPixels.slice(),
    held = h.scene.snapshot().frame;
  h.noise.value = '36';
  fire(h.noise, 'input');
  h.scene.draw();
  const grain = h.draws.lastPixels.slice();
  assert.notDeepEqual(grain, clean);
  h.noise.value = '0';
  fire(h.noise, 'input');
  h.scene.draw();
  assert.deepEqual(h.draws.lastPixels, clean);
  h.noise.value = '36';
  fire(h.noise, 'input');
  h.scene.draw();
  assert.deepEqual(h.draws.lastPixels, grain);
  assert.deepEqual(h.scene.snapshot().frame, held);
  h.scene.dispose();
});
