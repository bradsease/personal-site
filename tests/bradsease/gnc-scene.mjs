import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../bradsease/index/public/js/', import.meta.url);
const data = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const threeURL = data(await readFile(new URL('vendor/three/three.module.js', root), 'utf8'));
const dynamicsURL = data(await readFile(new URL('scenes/gnc/dynamics.js', root), 'utf8'));
const THREE = await import(threeURL);
const D = await import(dynamicsURL);
const source = await readFile(new URL('scenes/gnc/index.js', root), 'utf8');
const { mount } = await import(data(source
  .replace("import { THREE } from '../../shared/three.js';", `import * as THREE from '${threeURL}';`)
  .replace("'./dynamics.js'", `'${dynamicsURL}'`)));

class Element {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = {};
  }
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key); }
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  removeEventListener(type) { this.listeners.delete(type); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  fire(type) { this.listeners.get(type)?.({ target: this }); }
}
globalThis.document = { createElement: tag => new Element(tag) };
function fixture(options = {}) {
  const controls = new Element(), canvas = new Element('canvas');
  const abort = new AbortController();
  const announcements = [];
  let invalidations = 0, draws = 0, scene, camera;
  const renderer = {
    render(s, c) { scene = s; camera = c; s.updateMatrixWorld(true); c.updateMatrixWorld(true); draws++; },
  };
  const module = mount({ canvas, renderer, controls, signal: abort.signal, invalidate: () => invalidations++,
    announce: message => announcements.push(message), ...options });
  module.resize(1280, 800, 1);
  module.draw();
  return { module, controls, canvas, abort, announcements, get scene() { return scene; },
    get camera() { return camera; }, get draws() { return draws; }, get invalidations() { return invalidations; } };
}
const getGroup = (f, className) => f.controls.children.find(child => child.className?.includes(className));
const near = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, `${a} ≉ ${b}`);

test('GNC mounts real perspective geometry with a single spacecraft attitude transform', () => {
  const f = fixture();
  assert.ok(f.camera.isPerspectiveCamera);
  assert.equal(f.scene.background, null, 'shell remains the transparent Twilight background');
  const vehicle = f.scene.getObjectByName('gnc-spacecraft');
  assert.ok(vehicle.isGroup);
  assert.ok(vehicle.children.filter(object => object.isMesh).length > 15);
  assert.ok(vehicle.children.every(child => child.parent === vehicle));
  const zValues = new Set();
  vehicle.traverse(object => {
    if (object.isMesh) {
      assert.equal(object.material.depthTest, true);
      assert.equal(object.material.depthWrite, true);
      zValues.add(object.position.z);
    }
  });
  assert.ok(zValues.size > 5, 'bus, wing, instrument and fittings have genuine depth');
  assert.ok(f.scene.getObjectByName('gnc-command').material.isLineDashedMaterial);
  assert.ok(f.scene.getObjectByName('gnc-beam').material.isLineBasicMaterial);
  f.module.dispose();
});

test('camera remains independent of body rotation; ray is the physical 3D boresight', () => {
  const f = fixture();
  const position = f.camera.position.toArray(), quaternion = f.camera.quaternion.toArray();
  const initial = f.scene.getObjectByName('gnc-spacecraft').quaternion.toArray();
  for (let i = 0; i < 90; i++) f.module.update(1 / 60);
  f.module.draw();
  assert.deepEqual(f.camera.position.toArray(), position);
  assert.deepEqual(f.camera.quaternion.toArray(), quaternion);
  const saved = f.module.snapshot();
  assert.notDeepEqual(saved.attitude, initial);
  const points = f.scene.getObjectByName('gnc-beam').geometry.attributes.position;
  const expected = D.rotate(saved.attitude, [0, 0, 1]);
  const delta = [points.getX(1) - points.getX(0), points.getY(1) - points.getY(0), points.getZ(1) - points.getZ(0)];
  D.normalize(delta).forEach((value, i) => near(value, expected[i]));
  assert.ok(Math.abs(delta[2]) > 0.1, 'ray is not constrained to screen plane');
  f.module.dispose();
});

test('native targets and sliders are named, immediate, pressed and usable while paused', () => {
  const f = fixture({ paused: true });
  const targets = getGroup(f, 'gnc-targets').children;
  const settings = getGroup(f, 'gnc-settings').children;
  assert.deepEqual(targets.map(button => button.getAttribute('aria-label')), ['Earth pointing', 'Sun pointing', 'Star pointing']);
  assert.equal(targets[0].getAttribute('aria-pressed'), 'true');
  const before = f.module.snapshot();
  assert.equal(f.module.update(1), false);
  assert.deepEqual(f.module.snapshot(), before);
  targets[2].fire('click');
  assert.equal(f.module.snapshot().target, 2);
  assert.equal(targets[2].getAttribute('aria-pressed'), 'true');
  assert.equal(targets[0].getAttribute('aria-pressed'), 'false');
  assert.deepEqual(f.announcements, ['Star pointing']);
  for (const [i, name] of ['Response strength', 'Damping'].entries()) {
    const input = settings[i].children[0];
    assert.equal(input.type, 'range');
    assert.equal(input.getAttribute('aria-label'), name);
    input.value = '90';
    input.fire('input');
  }
  assert.equal(f.module.snapshot().gain, 90);
  assert.equal(f.module.snapshot().damping, 90);
  assert.ok(f.invalidations >= 4);
  f.module.setPaused(false);
  assert.equal(f.module.update(1 / 60), true);
  assert.ok(f.module.snapshot().time > before.time);
  assert.equal(f.module.escape(), false, 'Escape is available to shared navigation');
  f.module.dispose();
});

test('lock reticle and polite announcement follow true 3D dwell, not projected pointing', () => {
  const f = fixture({ state: { attitude: D.TARGETS[0].attitude, omega: [0, 0, 0], target: 0 } });
  const reticle = f.scene.getObjectByName('gnc-reticle');
  const mark = reticle.children[5];
  assert.equal(mark.visible, false);
  for (let i = 0; i < 30; i++) f.module.update(1 / 60);
  f.module.draw();
  assert.equal(mark.visible, true);
  assert.deepEqual(f.announcements, ['Earth lock']);
  for (let i = 0; i < 30; i++) f.module.update(1 / 60);
  assert.deepEqual(f.announcements, ['Earth lock'], 'no repeated announcement on every frame');
  getGroup(f, 'gnc-targets').children[1].fire('click');
  f.module.draw();
  assert.equal(mark.visible, false);
  f.module.dispose();
});

test('phone framing preserves the full vehicle and resize does not mutate scenario', () => {
  const f = fixture({ paused: true });
  const before = f.module.snapshot();
  for (const [width, height] of [[390, 844], [844, 390], [768, 900], [769, 900]]) {
    f.module.resize(width, height, 2);
    f.module.draw();
    near(f.camera.aspect, width / height);
    for (const x of [-3.25, 3.25]) {
      const p = new THREE.Vector3(x, 0, 0).project(f.camera);
      assert.ok(Math.abs(p.x) < 1, 'wing tip stays within viewport');
    }
    for (const target of D.TARGETS) {
      const p = new THREE.Vector3(...target.direction).multiplyScalar(target.id === 'earth' ? 3.8 : 4.4).project(f.camera);
      assert.ok(Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.94, 'each target stays inside the viewport with reticle margin');
    }
    assert.deepEqual(f.module.snapshot(), before);
  }
  f.module.dispose();
});

test('Earth reticle is in front of the Earth surface rather than buried inside it', () => {
  const f = fixture();
  const earth = f.scene.getObjectByName('gnc-earth');
  const marker = f.scene.getObjectByName('gnc-reticle');
  const radius = earth.children.find(child => child.isMesh).geometry.parameters.radius;
  assert.ok(marker.position.distanceTo(earth.position) > radius);
  f.module.dispose();
});

test('opening is a near-Earth diagonal maneuver with the lens down-right and toward us', () => {
  const f = fixture();
  const q = f.module.snapshot().attitude;
  const wing = D.rotate(q, [1, 0, 0]), lens = D.rotate(q, [0, 0, 1]);
  assert.ok(wing[0] > 0.4 && wing[1] > 0.4, 'wings rise from bottom-left to top-right');
  assert.ok(lens[0] > 0.2 && lens[1] < -0.3 && lens[2] > 0.2);
  const error = D.length(D.rotationError(q, D.TARGETS[0].attitude));
  assert.ok(error > 0.15 && error < 0.5, 'visible maneuver, not a false opening lock');
  f.module.dispose();
});

test('all-axis wing bounds and reticles leave room for viewport edges and controls', () => {
  const f = fixture({ paused: true });
  const corners = [];
  for (const x of [-3.22, 3.22]) for (const y of [-0.74, 0.74]) for (const z of [-0.03, 0.03]) corners.push([x, y, z]);
  for (const [width, height] of [[864, 600], [390, 844], [844, 390], [320, 568], [768, 900], [769, 900]]) {
    f.module.resize(width, height, 2);
    f.module.draw();
    const controlsTop = height - (width < 600 ? 124 : 82);
    for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]) {
      for (let degrees = 0; degrees < 360; degrees += 15) {
        const q = D.axisAngle(axis, degrees * Math.PI / 180);
        for (const corner of corners) {
          const p = new THREE.Vector3(...D.rotate(q, corner)).project(f.camera);
          const y = (1 - p.y) * height / 2;
          assert.ok(Math.abs(p.x) < 0.94 && y > 12 && y < controlsTop, `${width}×${height} wing stays in safe area`);
        }
      }
    }
    for (let index = 0; index < D.TARGETS.length; index++) {
      getGroup(f, 'gnc-targets').children[index].fire('click');
      f.module.draw();
      const marker = f.scene.getObjectByName('gnc-reticle');
      for (const x of [-0.29, 0.29]) for (const y of [-0.29, 0.29]) {
        const p = new THREE.Vector3(x, y, 0).applyQuaternion(marker.quaternion).add(marker.position).project(f.camera);
        assert.ok(Math.abs(p.x) < 0.96 && (1 - p.y) * height / 2 < controlsTop, 'reticle ticks stay above controls');
      }
    }
  }
  f.module.dispose();
});

test('command position and dash-distance buffers are reused and only updated on target change', () => {
  const f = fixture();
  const command = f.scene.getObjectByName('gnc-command');
  const position = command.geometry.attributes.position, distances = command.geometry.attributes.lineDistance;
  const positionVersion = position.version, distanceVersion = distances.version;
  for (let i = 0; i < 10; i++) { f.module.update(1 / 60); f.module.draw(); }
  assert.equal(command.geometry.attributes.position, position);
  assert.equal(command.geometry.attributes.lineDistance, distances);
  assert.equal(position.version, positionVersion);
  assert.equal(distances.version, distanceVersion);
  getGroup(f, 'gnc-targets').children[1].fire('click');
  f.module.draw();
  assert.equal(command.geometry.attributes.lineDistance, distances);
  assert.equal(position.version, positionVersion + 1);
  assert.equal(distances.version, distanceVersion + 1);
  near(distances.getX(1), 4.4);
  f.module.dispose();
});

test('Earth uses a broad smooth globe, a batched fine grid and color-correct fading atmosphere', () => {
  const f = fixture();
  const earth = f.scene.getObjectByName('gnc-earth');
  const surface = earth.children.find(child => child.isMesh);
  assert.ok(surface.geometry.parameters.radius >= 50);
  assert.ok(surface.geometry.parameters.widthSegments >= 256);
  assert.equal(earth.children.filter(child => child.isLineSegments).length, 1);
  const halo = f.scene.getObjectByName('gnc-atmosphere');
  assert.equal(halo.material.depthWrite, false);
  assert.match(halo.material.fragmentShader, /exp\(/);
  assert.match(halo.material.fragmentShader, /colorspace_fragment/);
  for (const [width, height] of [[864, 600], [390, 844]]) {
    f.module.resize(width, height, 1);
    f.module.draw();
    // Intersect camera rays with the actual sphere at viewport center longitude
    // to locate the limb without depending on WebGL pixel rasterization.
    const sphere = new THREE.Sphere(earth.position, surface.geometry.parameters.radius);
    let firstHit = -1;
    const raycaster = new THREE.Raycaster();
    for (let row = 0; row < 100; row++) {
      raycaster.setFromCamera(new THREE.Vector2(0, 1 - row / 50), f.camera);
      if (raycaster.ray.intersectsSphere(sphere)) { firstHit = row; break; }
    }
    assert.ok(firstHit >= 58 && firstHit <= 78, 'limb begins in the lower portion of the frame');
  }
  f.module.dispose();
});

test('dispose and abort remove controls/listeners and release geometry/materials once', () => {
  const f = fixture();
  const resources = new Set();
  f.scene.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
  });
  const counts = new Map([...resources].map(resource => [resource, 0]));
  for (const resource of resources) resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1));
  const targets = [...getGroup(f, 'gnc-targets').children];
  const sliders = getGroup(f, 'gnc-settings').children.map(label => label.children[0]);
  const draws = f.draws;
  f.abort.abort();
  f.module.dispose();
  assert.equal(f.controls.children.length, 0);
  assert.ok([...counts.values()].every(count => count === 1));
  assert.ok([...targets, ...sliders].every(element => element.listeners.size === 0));
  assert.equal(f.module.update(1), false);
  f.module.draw();
  assert.equal(f.draws, draws);
});
