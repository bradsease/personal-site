import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const moduleRoot = new URL('../../bradsease/index/public/js/scenes/telescope/', import.meta.url);
const modelText = await readFile(new URL('model.js', moduleRoot), 'utf8');
const modelURL = `data:text/javascript;base64,${Buffer.from(modelText).toString('base64')}`;
const indexText = (await readFile(new URL('index.js', moduleRoot), 'utf8')).replace("'./model.js'", JSON.stringify(modelURL));
const { mount } = await import(`data:text/javascript;base64,${Buffer.from(indexText).toString('base64')}`);

class Element extends EventTarget {
  constructor(document) {
    super(); this.ownerDocument = document; this.style = {}; this.attributes = new Map();
    this.children = []; this.parts = new Map(); this.value = '';
  }
  set innerHTML(value) {
    this.html = value;
    for (const selector of ['[data-exposure]', '[data-noise]', '[data-tilt]', '[data-progress]', '.progress-value']) {
      this.parts.set(selector, new Element(this.ownerDocument));
    }
  }
  querySelector(selector) { return this.parts.get(selector); }
  append(child) { this.children.push(child); child.parent = this; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  removeAttribute(key) { this.attributes.delete(key); }
  focus() { this.focused = true; }
  setPointerCapture(id) { this.capture = id; }
  hasPointerCapture(id) { return this.capture === id; }
  releasePointerCapture() { this.capture = null; }
}

function harness({ sensor = 'unavailable', paused = false, state = {} } = {}) {
  const view = new EventTarget();
  let clock = 100, permissionRequests = 0;
  const timers = new Map();
  view.performance = { now: () => clock };
  view.screen = { orientation: new EventTarget() };
  view.screen.orientation.angle = 0;
  view.setTimeout = fn => { const id = timers.size + 1; timers.set(id, fn); return id; };
  view.clearTimeout = id => timers.delete(id);
  if (sensor !== 'unavailable') {
    view.DeviceOrientationEvent = { requestPermission: async () => { permissionRequests++; return sensor; } };
  }
  const document = new EventTarget();
  document.defaultView = view;
  document.hidden = false;
  const draws = { frames: 0, puts: 0, lastPixels: null, lines: [] };
  const context = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: image => { draws.puts++; draws.lastPixels = image.data.slice(); },
    setTransform() {}, drawImage() { draws.frames++; }, beginPath() { draws.lines = []; },
    moveTo(x, y) { draws.lines.push({ x, y }); }, lineTo(x, y) { draws.lines.push({ x, y }); }, stroke() {},
  };
  document.createElement = () => {
    const element = new Element(document);
    element.getContext = () => context;
    return element;
  };
  const canvas = document.createElement('canvas'), controls = new Element(document);
  const abort = new AbortController(), messages = [];
  let invalidations = 0;
  const scene = mount({
    canvas, renderer: context, controls, signal: abort.signal, paused, state,
    invalidate: () => invalidations++, announce: message => messages.push(message),
  });
  scene.resize(180, 140, 1);
  const root = controls.children[0];
  return {
    scene, canvas, controls, abort, view, document, timers, draws, messages,
    input: root.querySelector('[data-exposure]'), noise: root.querySelector('[data-noise]'),
    tilt: root.querySelector('[data-tilt]'), ring: root.querySelector('.progress-value'),
    progress: root.querySelector('[data-progress]'),
    tick: dt => { clock += dt * 1000; return scene.update(dt); },
    clock: value => { clock = value; },
    permissionRequests: () => permissionRequests,
    invalidations: () => invalidations,
  };
}

function fire(target, name, values = {}) {
  const event = new Event(name, { cancelable: true });
  for (const [key, value] of Object.entries(values)) Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
  return event;
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

test('shell-owned clock advances ring without redrawing held detector image', () => {
  const h = harness({ state: { exposure: 1 } });
  h.scene.draw();
  const held = h.scene.snapshot().frame;
  assert.equal(h.tick(0.5), false);
  assert.equal(h.progress.getAttribute('aria-valuenow'), '50');
  assert.ok(Math.abs(Number(h.ring.style.strokeDashoffset) - 113.097 / 2) < 1e-5);
  assert.deepEqual(h.scene.snapshot().frame, held);
  assert.equal(h.draws.puts, 1);
  assert.equal(h.tick(0.5), true);
  h.scene.draw();
  assert.equal(h.draws.puts, 2);
  assert.equal(h.progress.getAttribute('aria-valuenow'), '0');
  h.scene.dispose();
});

test('pause freezes shutter, progress, brightness and grain; grain strength remains adjustable in place', () => {
  const h = harness({ state: { exposure: 1 } });
  h.tick(0.5);
  h.scene.draw();
  h.scene.setPaused(true);
  const before = h.scene.snapshot();
  const pixels = h.draws.lastPixels.slice(), ring = h.ring.style.strokeDashoffset;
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

test('start-paused honors reduced-motion shell; inputs do not advance the exposure', () => {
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
  h.scene.dispose();
});

test('sub-refresh progress stays full; changing slider does not restart active sweep', () => {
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

test('pointer turns and keyboard are usable without sensor permission', () => {
  const h = harness({ state: { exposure: 1 } });
  assert.equal(h.canvas.tabIndex, 0);
  assert.equal(h.canvas.style.touchAction, 'none');
  fire(h.canvas, 'pointerdown', { pointerId: 1, clientX: 10, clientY: 10, button: 0 });
  h.clock(130);
  fire(h.canvas, 'pointermove', { pointerId: 1, clientX: 40, clientY: 20, timeStamp: 130 });
  h.clock(160);
  fire(h.canvas, 'pointermove', { pointerId: 1, clientX: 10, clientY: 10, timeStamp: 160 });
  fire(h.canvas, 'pointerup', { pointerId: 1 });
  h.tick(0.2);
  assert.ok(h.scene.snapshot().path.some(point => point.x !== 0));
  const event = fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  assert.equal(event.defaultPrevented, true);
  assert.equal(h.scene.snapshot().camera.x, 12);
  fire(h.tilt, 'click');
  assert.match(h.messages.at(-1), /unavailable/);
  assert.equal(h.permissionRequests(), 0);
  h.scene.dispose();
});

test('tilt requests access only on tap and denied permission preserves keyboard fallback', async () => {
  const h = harness({ sensor: 'denied' });
  assert.equal(h.permissionRequests(), 0);
  fire(h.tilt, 'click');
  await settle();
  assert.equal(h.permissionRequests(), 1);
  assert.equal(h.tilt.getAttribute('aria-pressed'), 'false');
  assert.match(h.messages.at(-1), /denied/);
  fire(h.canvas, 'keydown', { key: 'ArrowUp' });
  assert.equal(h.scene.snapshot().camera.y, -12);
  h.scene.dispose();
});

test('tilt handles wrap, screen rotation, no-reading fallback and removes every sensor listener on exit', async () => {
  const h = harness({ sensor: 'granted' });
  fire(h.tilt, 'click');
  await settle();
  assert.equal(h.timers.size, 1);
  fire(h.view, 'deviceorientation', { beta: 0, gamma: 179, timeStamp: 100 });
  assert.equal(h.timers.size, 0);
  fire(h.view, 'deviceorientation', { beta: 0, gamma: -179, timeStamp: 100 });
  assert.ok(h.scene.snapshot().camera.x > 0 && h.scene.snapshot().camera.x < 14);
  h.view.screen.orientation.angle = 90;
  fire(h.view.screen.orientation, 'change');
  const camera = h.scene.snapshot().camera;
  fire(h.view, 'deviceorientation', { beta: 0, gamma: -179, timeStamp: 100 });
  assert.deepEqual(h.scene.snapshot().camera, camera);
  const time = h.scene.snapshot().time;
  h.abort.abort();
  assert.equal(h.controls.children.length, 0);
  assert.equal(h.timers.size, 0);
  const after = h.scene.snapshot();
  fire(h.view, 'deviceorientation', { beta: 10, gamma: 10, timeStamp: 100 });
  fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  assert.deepEqual(h.scene.snapshot(), after);
  assert.equal(h.scene.update(1), false);
  assert.equal(h.scene.snapshot().time, time);
  const fallback = harness({ sensor: 'granted' });
  fire(fallback.tilt, 'click');
  await settle();
  [...fallback.timers.values()][0]();
  assert.equal(fallback.timers.size, 0);
  assert.equal(fallback.tilt.getAttribute('aria-pressed'), 'false');
  assert.match(fallback.messages.at(-1), /No tilt readings/);
  fallback.scene.dispose();
});

test('repeat mount and dispose leave no controls, timers or active input handlers', async () => {
  for (let i = 0; i < 5; i++) {
    const h = harness({ sensor: 'granted' });
    fire(h.tilt, 'click');
    await settle();
    const before = h.scene.snapshot();
    h.scene.dispose();
    h.scene.dispose();
    fire(h.canvas, 'keydown', { key: 'ArrowDown' });
    assert.equal(h.controls.children.length, 0);
    assert.equal(h.timers.size, 0);
    assert.deepEqual(h.scene.snapshot(), before);
    assert.equal(h.canvas.getAttribute('aria-label'), null);
    assert.equal(h.canvas.style.touchAction, undefined);
  }
});

test('late permission resolution after exit never installs orientation listeners', async () => {
  const h = harness({ sensor: 'granted' });
  let resolvePermission;
  h.view.DeviceOrientationEvent.requestPermission = () => new Promise(resolve => { resolvePermission = resolve; });
  fire(h.tilt, 'click');
  assert.equal(h.tilt.getAttribute('aria-busy'), 'true');
  h.scene.dispose();
  const before = h.scene.snapshot();
  resolvePermission('granted');
  await settle();
  assert.equal(h.timers.size, 0);
  assert.equal(h.controls.children.length, 0);
  fire(h.view, 'deviceorientation', { beta: 20, gamma: 30 });
  fire(h.view, 'deviceorientation', { beta: 25, gamma: 35 });
  assert.deepEqual(h.scene.snapshot(), before);
});

test('hidden sensor events cannot advance a shutter or queue stale wall-time offsets', async () => {
  const h = harness({ sensor: 'granted', state: { exposure: 1 } });
  fire(h.tilt, 'click');
  await settle();
  fire(h.view, 'deviceorientation', { beta: 0, gamma: 0, timeStamp: 100 });
  h.tick(0.2);
  const before = h.scene.snapshot();
  h.document.hidden = true;
  fire(h.document, 'visibilitychange');
  h.clock(60000);
  fire(h.view, 'deviceorientation', { beta: 15, gamma: 20, timeStamp: 60000 });
  assert.equal(h.scene.update(50), false);
  assert.deepEqual(h.scene.snapshot(), before);
  h.document.hidden = false;
  fire(h.document, 'visibilitychange');
  fire(h.view, 'deviceorientation', { beta: 15, gamma: 20, timeStamp: 60000 });
  fire(h.view, 'deviceorientation', { beta: 16, gamma: 21, timeStamp: 60002 });
  const resumed = h.scene.snapshot();
  assert.ok(resumed.queue.every(point => point.time <= resumed.time + 0.05));
  h.tick(0.1);
  assert.ok(h.scene.snapshot().path.some(point => point.x !== 0 || point.y !== 0));
  h.scene.dispose();
});

test('stale host clocks are bounded even without a visibility event', () => {
  const h = harness({ state: { exposure: 1 } });
  h.clock(90000);
  fire(h.canvas, 'keydown', { key: 'ArrowRight' });
  const snapshot = h.scene.snapshot();
  assert.ok(snapshot.queue.every(point => point.time <= snapshot.time + 0.05));
  h.tick(0.1);
  assert.ok(h.scene.snapshot().path.some(point => point.x === 12));
  h.scene.dispose();
});

test('scene-local styles override the shared SVG and label dimensions without off-center progress', () => {
  const h = harness();
  const html = h.controls.children[0].html;
  assert.match(html, /#portfolio \.telescope-tools svg\.telescope-progress[^}]*left:50%;top:50%;width:42px;height:42px/);
  assert.match(html, /translate\(-50%,-50%\) rotate\(-90deg\)/);
  assert.match(html, /#scene-controls \.telescope-tools \.control-group[^}]*flex-wrap:nowrap[^}]*margin:0/);
  assert.match(html, /#scene-controls \.telescope-tools input\[type=range\]/);
  assert.match(html, /cx="21" cy="21" r="18"/);
  h.scene.dispose();
});

test('reticle lower corners reserve a clear gap above the actual wrapped controls', () => {
  const h = harness();
  h.canvas.getBoundingClientRect = () => ({ top: 0 });
  h.controls.getBoundingClientRect = () => ({ top: 110 });
  h.scene.draw();
  assert.ok(h.draws.lines.length > 12);
  assert.ok(h.draws.lines.every(point => point.y <= 94));
  h.scene.dispose();
});

test('noise can be enabled after clean captures without rerolling the held exposure', () => {
  const h = harness({ state: { noise: 0, exposure: 1 }, paused: true });
  h.scene.draw();
  const clean = h.draws.lastPixels.slice(), held = h.scene.snapshot().frame;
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
