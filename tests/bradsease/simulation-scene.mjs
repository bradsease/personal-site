// Uses the real pinned Three.js math/scene graph, with a small DOM test double.
// No WebGL context, browser dependencies, animation loop, or network required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../bradsease/index/public/js/', import.meta.url);
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const threeURL = data(await readFile(new URL('vendor/three/three.module.js', root), 'utf8'));
const modelURL = data(await readFile(new URL('scenes/simulation/model.js', root), 'utf8'));
const artURL = data((await readFile(new URL('scenes/simulation/art.js', root), 'utf8'))
  .replace("import { THREE } from '../../shared/three.js';", `import * as THREE from '${threeURL}';`));
const indexSource = (await readFile(new URL('scenes/simulation/index.js', root), 'utf8'))
  .replace("import { THREE } from '../../shared/three.js';", `import * as THREE from '${threeURL}';`)
  .replace("'./model.js'", `'${modelURL}'`)
  .replace("'./art.js'", `'${artURL}'`);
const { mount } = await import(data(`${indexSource}\n//# sourceURL=simulation-index.js`));
const { geo } = await import(artURL);
const awaitModel = await import(modelURL);

class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.style = { background: '', touchAction: '', cursor: '' };
    this.attributes = new Map();
    this.hidden = false;
    this.disabled = false;
    this.captures = new Set();
  }
  append(...children) {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }
  after(child) { this.parent.append(child); }
  replaceChildren(...children) { this.children.forEach(c => c.parent = null); this.children = []; this.append(...children); }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  querySelectorAll(tag) {
    return this.children.flatMap(child => [
      ...(child.tagName === tag.toUpperCase() ? [child] : []), ...child.querySelectorAll(tag),
    ]);
  }
  focus() { document.activeElement = this; this.onfocus?.(); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 900, height: 700 }; }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
}
globalThis.document = { createElement: tag => new Element(tag), activeElement: null };
function setup(options = {}) {
  const host = new Element('div'), canvas = new Element('canvas'), controls = new Element('div');
  host.append(canvas, controls);
  let rendered, invalidations = 0;
  const announcements = [];
  const renderer = { setClearColor() {}, render(scene, camera) {
    scene.updateMatrixWorld(true);
    rendered = { scene, camera };
  } };
  const controller = new AbortController();
  const scene = mount({ canvas, renderer, controls, signal: controller.signal, paused: true,
    invalidate() { invalidations++; }, announce(message) { announcements.push(message); }, ...options });
  scene.resize(900, 700, 1);
  scene.draw();
  const button = label => {
    const match = controls.querySelectorAll('button').find(b => b.getAttribute('aria-label') === label);
    assert.ok(match, `missing button: ${label}`);
    return match;
  };
  return { host, canvas, controls, scene, controller, button, announcements,
    get render() { scene.draw(); return rendered; },
    get invalidations() { return invalidations; },
  };
}
function event(element, type, properties = {}) {
  const e = new Event(type, { cancelable: true });
  Object.assign(e, properties);
  element.dispatchEvent(e);
  return e;
}
function key(canvas, value, shiftKey = false) {
  return event(canvas, 'keydown', { key: value, shiftKey });
}
function pointer(canvas, type, x, y, extra = {}) {
  return event(canvas, type, { pointerId: 1, clientX: x, clientY: y,
    button: 0, isPrimary: true, pointerType: 'mouse', ...extra });
}
function frame(camera) {
  return [camera.left, camera.right, camera.top, camera.bottom, ...camera.position.toArray(), ...camera.up.toArray()];
}
function previewPoint(harness) {
  const ring = harness.render.scene.children.find(child => child.geometry?.type === 'TorusGeometry');
  assert.ok(ring?.visible);
  return ring.position.toArray();
}
function screenPoint(harness, point) {
  const { camera } = harness.render;
  const projected = camera.position.clone().set(...point).project(camera);
  return [(projected.x + 1) * 450, (1 - projected.y) * 350];
}
const distance = (a, b) => Math.hypot(...a.map((value, axis) => value - b[axis]));

test('geography is east-right and the opening spacecraft has an obvious right-side contact', () => {
  const h = setup();
  try {
    const { camera, scene } = h.render;
    assert.ok(geo(90, 0)[2] < 0, 'east longitude must point toward −Z');
    assert.ok(geo(0, 90)[1] > 0, 'north must point toward +Y');
    const west = screenPoint(h, geo(-10, 0)), east = screenPoint(h, geo(30, 0));
    assert.ok(east[0] > west[0], 'the Africa map is mirrored');
    const africa = screenPoint(h, geo(18, 0));
    assert.ok(africa[0] > 450 && africa[0] < 450 + 900 / (camera.right - camera.left));
    const snapshot = h.scene.snapshot(), vehicle = snapshot.vehicles[0];
    const point = awaitModel.position(vehicle, vehicle.phase);
    const craft = screenPoint(h, point), station = screenPoint(h, snapshot.stations[0].position);
    assert.ok(craft[0] > station[0] && station[0] > 450, 'starter must be to the right');
    assert.ok(craft[1] < 350, 'starter must be above the equator in the opening projection');
    assert.ok(distance(craft, station) > 25, 'opening link is too foreshortened');
    const links = scene.children.find(object => object.isInstancedMesh);
    assert.equal(links.count, 1);
    const stars = scene.children.find(object => object.isPoints);
    const positions = stars.geometry.attributes.position;
    for (let j = 0; j < positions.count; j++) {
      assert.ok(Math.hypot(positions.getX(j), positions.getY(j), positions.getZ(j)) > camera.position.length() + 1.48);
    }
    assert.equal(stars.material.depthTest, true);
  } finally { h.scene.dispose(); }
});
test('screen-scale access and contact widths remain legible in phone landscape', () => {
  const h = setup();
  try {
    h.scene.resize(844, 390, 2);
    const { scene, camera } = h.render;
    const scale = 844 / (camera.right - camera.left);
    const arcs = [];
    scene.traverse(object => { if (object.userData.kind === 'access') arcs.push(object); });
    assert.ok(arcs.length > 0);
    for (const arc of arcs) assert.ok(arc.userData.radius * 2 * scale >= 2.79);
    const links = scene.children.find(object => object.isInstancedMesh);
    const matrix = camera.matrixWorld.clone();
    links.getMatrixAt(0, matrix);
    const columnXLength = Math.hypot(matrix.elements[0], matrix.elements[1], matrix.elements[2]);
    assert.ok(columnXLength * 2 * scale > 1.79);
    const craftGroup = scene.children.find(object => object.isGroup &&
      object.children.some(child => child.userData.kind === 'orbit')).children.find(object =>
        object.isGroup && object.children.some(child => child.geometry?.type === 'BoxGeometry'));
    assert.ok(craftGroup.scale.x > 1.2);
  } finally { h.scene.dispose(); }
});
test('creation-only angle sliders, panel cancellation and all edits preserve fixed framing', () => {
  const h = setup();
  try {
    const before = frame(h.render.camera);
    assert.equal(h.controls.querySelectorAll('input').length, 0);
    h.button('Add spacecraft').onclick();
    assert.equal(h.controls.querySelectorAll('input').length, 2);
    const inputs = h.controls.querySelectorAll('input');
    assert.equal(inputs[0].step, '1');
    assert.equal(inputs[0].max, '360');
    assert.equal(inputs[1].max, '180');
    inputs[0].value = '360'; inputs[0].oninput();
    assert.equal(inputs[0].getAttribute('aria-valuetext'), '360 degrees');
    inputs[1].value = '150'; inputs[1].oninput();
    assert.deepEqual(frame(h.render.camera), before);
    h.button('Confirm spacecraft').onclick();
    assert.equal(h.scene.snapshot().vehicles.length, 2);
    assert.equal(h.controls.querySelectorAll('input').length, 0);
    assert.deepEqual(frame(h.render.camera), before);
    h.button('Undo last change').onclick();
    assert.equal(h.scene.snapshot().vehicles.length, 1);
    assert.deepEqual(frame(h.render.camera), before);
    h.button('Place ground station').onclick();
    assert.equal(h.controls.querySelectorAll('input').length, 0);
    assert.equal(h.scene.escape(), true);
    assert.equal(h.scene.escape(), false);
    assert.deepEqual(frame(h.render.camera), before);
  } finally { h.scene.dispose(); }
});
test('phone portrait, phone landscape and 768/769 framing is fixed through editor changes', () => {
  const h = setup();
  try {
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 900], [769, 900]]) {
      h.scene.resize(width, height, 2);
      const before = frame(h.render.camera);
      const halfWidth = h.render.camera.right;
      const halfHeight = h.render.camera.top;
      assert.ok(halfWidth > 1.48 && halfHeight > 1.48, `${width}×${height} clips the largest orbit`);
      h.button('Add spacecraft').onclick();
      assert.deepEqual(frame(h.render.camera), before);
      h.scene.escape();
      assert.deepEqual(frame(h.render.camera), before);
      h.button('Place ground station').onclick();
      assert.deepEqual(frame(h.render.camera), before);
      h.scene.escape();
      assert.deepEqual(frame(h.render.camera), before);
    }
  } finally { h.scene.dispose(); }
});
test('preview stays fixed while time advances; confirmation starts at exactly that position', () => {
  const h = setup();
  try {
    h.button('Add spacecraft').onclick();
    const point = previewPoint(h);
    h.scene.setPaused(false); h.scene.update(37);
    assert.deepEqual(previewPoint(h), point);
    h.button('Confirm spacecraft').onclick();
    const snapshot = h.scene.snapshot(), vehicle = snapshot.vehicles.at(-1);
    assert.equal(vehicle.epoch, 37);
    const { position, phaseAt } = awaitModel;
    assert.ok(distance(position(vehicle, phaseAt(vehicle, snapshot.time)), point) < 1e-9);
  } finally { h.scene.dispose(); }
});
test('paused keyboard input rotates camera, moves surface reticle and places a fixed station', () => {
  const h = setup();
  try {
    const initial = h.scene.snapshot();
    h.scene.update(100);
    assert.equal(h.scene.snapshot().time, initial.time);
    key(h.canvas, 'ArrowRight');
    assert.notEqual(h.scene.snapshot().camera.longitude, initial.camera.longitude);
    h.button('Place ground station').onclick();
    const camera = structuredClone(h.scene.snapshot().camera);
    key(h.canvas, 'ArrowLeft');
    assert.deepEqual(h.scene.snapshot().camera, camera);
    key(h.canvas, 'ArrowUp', true);
    assert.notDeepEqual(h.scene.snapshot().camera, camera);
    key(h.canvas, 'Enter');
    assert.equal(h.scene.snapshot().stations.length, 2);
    const station = h.scene.snapshot().stations[1];
    for (let j = 0; j < 20; j++) key(h.canvas, 'ArrowRight');
    assert.deepEqual(h.scene.snapshot().stations[1], station);
    assert.ok(h.invalidations > 3);
  } finally { h.scene.dispose(); }
});
test('station placement highlights the surface and keyboard recovers after pointer misses', () => {
  const h = setup();
  try {
    h.button('Place ground station').onclick();
    const surface = h.render.scene.children.find(object => object.isGroup &&
      object.children.some(child => child.geometry?.type === 'SphereGeometry' && child.material?.opacity === .15));
    assert.ok(surface);
    const highlight = surface.children.find(child => child.material?.opacity === .15);
    assert.equal(highlight.visible, true);
    pointer(h.canvas, 'pointermove', 0, 0);
    assert.equal(h.button('Confirm ground station').disabled, true);
    key(h.canvas, 'ArrowRight');
    assert.equal(h.button('Confirm ground station').disabled, false);
    key(h.canvas, 'Enter');
    assert.equal(h.scene.snapshot().stations.length, 2);
    assert.equal(highlight.visible, false);
  } finally { h.scene.dispose(); }
});
test('preview sliders preserve existing GPU geometry and the draft vehicle mesh', () => {
  const h = setup();
  try {
    h.button('Add spacecraft').onclick();
    const { scene } = h.render;
    const existingTracks = [];
    scene.traverse(object => { if (object.userData.kind && !object.userData.preview) existingTracks.push(object); });
    assert.ok(existingTracks.length);
    const previewGroup = scene.children.find(object => object.isGroup &&
      object.children.some(child => child.userData.preview));
    const craft = previewGroup.children.find(object => object.isGroup);
    assert.ok(craft);
    let releases = 0;
    for (const object of [...existingTracks, craft.children[0]]) {
      object.geometry.addEventListener('dispose', () => releases++);
    }
    const angles = h.controls.querySelectorAll('input');
    angles[0].value = '172'; angles[0].oninput();
    angles[1].value = '98'; angles[1].oninput();
    h.scene.draw();
    assert.equal(releases, 0);
    assert.ok(previewGroup.children.includes(craft));
    for (const object of existingTracks) assert.ok(object.parent);
  } finally { h.scene.dispose(); }
});
test('pause and mode cancellation clear touch capture without stale placement', () => {
  const h = setup();
  try {
    h.button('Place ground station').onclick();
    pointer(h.canvas, 'pointerdown', 450, 350, { pointerType: 'touch' });
    assert.equal(h.canvas.captures.size, 1);
    h.scene.setPaused(true);
    assert.equal(h.canvas.captures.size, 0);
    pointer(h.canvas, 'pointerup', 450, 350, { pointerType: 'touch' });
    assert.equal(h.scene.snapshot().stations.length, 1);
    pointer(h.canvas, 'pointerdown', 450, 350, { pointerType: 'touch' });
    h.scene.escape();
    assert.equal(h.canvas.captures.size, 0);
    pointer(h.canvas, 'pointerup', 450, 350, { pointerType: 'touch' });
    assert.equal(h.scene.snapshot().stations.length, 1);
    h.button('Place ground station').onclick();
    pointer(h.canvas, 'pointerdown', 450, 350, { pointerType: 'touch' });
    h.scene.resize(844, 390, 2);
    assert.equal(h.canvas.captures.size, 0);
    pointer(h.canvas, 'pointerup', 450, 350, { pointerType: 'touch' });
    assert.equal(h.scene.snapshot().stations.length, 1);
    h.scene.escape();
    for (const target of h.host.querySelectorAll('button').filter(button =>
      button.getAttribute('aria-label')?.startsWith('Manage spacecraft'))) {
      h.scene.draw();
      assert.equal(target.hidden, false, 'visible starter target stayed hidden after cancellation');
    }
  } finally { h.scene.dispose(); }
});
test('active update/draw refreshes dynamic geometry and targets only once per tick', () => {
  const h = setup();
  try {
    let projections = 0;
    h.canvas.getBoundingClientRect = () => {
      projections++;
      return { left: 0, top: 0, width: 900, height: 700 };
    };
    h.scene.setPaused(false);
    h.scene.update(.016);
    assert.equal(projections, 0, 'update should only advance model time');
    h.scene.draw();
    assert.equal(projections, 1);
    h.scene.draw();
    assert.equal(projections, 1, 'an unchanged draw should not recalculate dynamic state');
  } finally { h.scene.dispose(); }
});
test('dragging camera never places a station and pointer cancellation leaves placement active', () => {
  const h = setup();
  try {
    h.button('Place ground station').onclick();
    pointer(h.canvas, 'pointerdown', 450, 350);
    pointer(h.canvas, 'pointermove', 530, 370);
    pointer(h.canvas, 'pointerup', 530, 370);
    assert.equal(h.scene.snapshot().stations.length, 1);
    assert.equal(h.button('Place ground station').getAttribute('aria-pressed'), 'true');
    pointer(h.canvas, 'pointerdown', 450, 350);
    pointer(h.canvas, 'pointercancel', 450, 350);
    assert.equal(h.scene.snapshot().stations.length, 1);
    assert.equal(h.canvas.captures.size, 0);
    pointer(h.canvas, 'pointerdown', 450, 350);
    pointer(h.canvas, 'pointerup', 450, 350);
    assert.equal(h.scene.snapshot().stations.length, 2);
  } finally { h.scene.dispose(); }
});
test('camera drag preserves draft phase while handle drag preserves camera orientation', () => {
  const h = setup();
  try {
    h.button('Add spacecraft').onclick();
    const first = previewPoint(h);
    pointer(h.canvas, 'pointerdown', 30, 150);
    pointer(h.canvas, 'pointermove', 50, 150);
    pointer(h.canvas, 'pointerup', 50, 150);
    assert.deepEqual(previewPoint(h), first);
    const camera = structuredClone(h.scene.snapshot().camera);
    const [x, y] = screenPoint(h, previewPoint(h));
    pointer(h.canvas, 'pointerdown', x, y);
    pointer(h.canvas, 'pointermove', x + 50, y + 50);
    pointer(h.canvas, 'pointerup', x + 50, y + 50);
    assert.deepEqual(h.scene.snapshot().camera, camera);
    assert.ok(distance(previewPoint(h), first) > .01);
    const phasePoint = previewPoint(h);
    key(h.canvas, 'ArrowRight');
    assert.ok(distance(previewPoint(h), phasePoint) > .01);
    assert.deepEqual(h.scene.snapshot().camera, camera);
  } finally { h.scene.dispose(); }
});
test('keyboard spacecraft activation opens close/trash only, deletion and undo preserve all other vehicles', () => {
  const h = setup();
  try {
    h.button('Add spacecraft').onclick();
    h.button('Confirm spacecraft').onclick();
    const before = h.scene.snapshot();
    const target = h.host.querySelectorAll('button').find(b => b.getAttribute('aria-label') === 'Manage spacecraft 1');
    assert.ok(target);
    target.onclick();
    assert.equal(h.controls.querySelectorAll('input').length, 0);
    assert.deepEqual(h.controls.querySelectorAll('button').map(b => b.getAttribute('aria-label')),
      ['Close spacecraft panel', 'Delete selected spacecraft']);
    h.button('Delete selected spacecraft').onclick();
    assert.deepEqual(h.scene.snapshot().vehicles, [before.vehicles[1]]);
    h.button('Undo last change').onclick();
    assert.deepEqual(h.scene.snapshot().vehicles, before.vehicles);
    assert.deepEqual(h.scene.snapshot().camera, before.camera);
  } finally { h.scene.dispose(); }
});
test('pole-to-pole latitude is usable and camera never changes scenario geometry', () => {
  const h = setup();
  try {
    const before = h.scene.snapshot();
    for (let j = 0; j < 50; j++) key(h.canvas, 'ArrowUp');
    assert.equal(h.scene.snapshot().camera.latitude, Math.PI / 2);
    assert.ok(h.render.camera.matrixWorld.elements.every(Number.isFinite));
    for (let j = 0; j < 50; j++) key(h.canvas, 'ArrowDown');
    assert.equal(h.scene.snapshot().camera.latitude, -Math.PI / 2);
    assert.ok(h.render.camera.matrixWorld.elements.every(Number.isFinite));
    assert.deepEqual(h.scene.snapshot().vehicles, before.vehicles);
    assert.deepEqual(h.scene.snapshot().stations, before.stations);
  } finally { h.scene.dispose(); }
});
test('dispose/abort releases resources, targets, styles, pointer capture and input listeners', () => {
  const h = setup();
  const { scene } = h.render;
  let resources = 0, released = 0, instancesReleased = 0;
  scene.traverse(object => {
    if (object.isInstancedMesh) object.addEventListener('dispose', () => instancesReleased++);
    for (const resource of [object.geometry, object.material].flat().filter(Boolean)) {
      resources++;
      resource.addEventListener('dispose', () => released++);
    }
  });
  const before = h.scene.snapshot();
  pointer(h.canvas, 'pointerdown', 450, 350);
  h.controller.abort();
  assert.equal(h.host.children.length, 2);
  assert.equal(h.controls.children.length, 0);
  assert.equal(h.canvas.captures.size, 0);
  assert.equal(h.canvas.style.touchAction, '');
  assert.equal(h.canvas.getAttribute('aria-label'), null);
  key(h.canvas, 'ArrowRight');
  assert.deepEqual(h.scene.snapshot(), before);
  assert.equal(released, resources);
  assert.equal(instancesReleased, 1);
  assert.equal(h.scene.update(1), false);
  h.scene.dispose();
  assert.equal(released, resources);
});
