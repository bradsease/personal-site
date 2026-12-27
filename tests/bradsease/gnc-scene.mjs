import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../bradsease/index/public/js/', import.meta.url);
const data = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const threeURL = data(
  await readFile(new URL('vendor/three/three.module.js', root), 'utf8'),
);
const dynamicsURL = data(
  await readFile(new URL('scenes/gnc/dynamics.js', root), 'utf8'),
);
const THREE = await import(threeURL);
const D = await import(dynamicsURL);
const source = await readFile(new URL('scenes/gnc/index.js', root), 'utf8');
const { mount } = await import(
  data(
    source
      .replace(
        "import { THREE } from '../../shared/three.js';",
        `import * as THREE from '${threeURL}';`,
      )
      .replace("'./dynamics.js'", `'${dynamicsURL}'`),
  )
);

class Element {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = {
      setProperty(name, value) {
        this[name] = String(value);
      },
    };
    this.captures = new Set();
  }
  append(...children) {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }
  setAttribute(key, value) {
    this.attributes.set(key, String(value));
  }
  getAttribute(key) {
    return this.attributes.get(key);
  }
  removeAttribute(key) {
    this.attributes.delete(key);
  }
  addEventListener(type, handler) {
    this.listeners.set(type, handler);
  }
  removeEventListener(type) {
    this.listeners.delete(type);
  }
  remove() {
    if (this.parent)
      this.parent.children = this.parent.children.filter(
        (child) => child !== this,
      );
  }
  focus(options) {
    document.activeElement = this;
    this.focusOptions = options;
  }
  setPointerCapture(id) {
    this.captures.add(id);
  }
  hasPointerCapture(id) {
    return this.captures.has(id);
  }
  releasePointerCapture(id) {
    this.captures.delete(id);
    this.fire('lostpointercapture', { pointerId: id });
  }
  fire(type, extra = {}) {
    const event = {
      target: this,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      isPrimary: true,
      clientX: 100,
      clientY: 100,
      timeStamp: 0,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      },
      ...extra,
    };
    this.listeners.get(type)?.(event);
    return event;
  }
}
globalThis.document = { createElement: (tag) => new Element(tag) };
function fixture(options = {}) {
  const controls = new Element(),
    canvas = new Element('canvas');
  const abort = new AbortController();
  const announcements = [];
  let invalidations = 0,
    draws = 0,
    scene,
    camera;
  const renderer = {
    render(s, c) {
      scene = s;
      camera = c;
      s.updateMatrixWorld(true);
      c.updateMatrixWorld(true);
      draws++;
    },
  };
  const module = mount({
    canvas,
    renderer,
    controls,
    signal: abort.signal,
    invalidate: () => invalidations++,
    announce: (message) => announcements.push(message),
    ...options,
  });
  module.resize(1280, 800, 1);
  module.draw();
  return {
    module,
    controls,
    canvas,
    abort,
    announcements,
    get scene() {
      return scene;
    },
    get camera() {
      return camera;
    },
    get draws() {
      return draws;
    },
    get invalidations() {
      return invalidations;
    },
  };
}
const getGroup = (f, className) =>
  f.controls.children.find((child) => child.className?.includes(className));
const near = (a, b, epsilon = 1e-6) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} ≉ ${b}`);

test('GNC mounts real perspective geometry with a single spacecraft attitude transform', () => {
  const f = fixture();
  assert.ok(f.camera.isPerspectiveCamera);
  assert.equal(
    f.scene.background,
    null,
    'shell remains the transparent Twilight background',
  );
  const vehicle = f.scene.getObjectByName('gnc-spacecraft');
  assert.ok(vehicle.isGroup);
  assert.ok(vehicle.children.filter((object) => object.isMesh).length > 15);
  assert.ok(vehicle.children.every((child) => child.parent === vehicle));
  const zValues = new Set();
  vehicle.traverse((object) => {
    if (object.isMesh) {
      assert.equal(object.material.depthTest, true);
      assert.equal(object.material.depthWrite, true);
      zValues.add(object.position.z);
    }
  });
  assert.ok(
    zValues.size > 5,
    'bus, wing, instrument and fittings have genuine depth',
  );
  assert.ok(
    f.scene.getObjectByName('gnc-command').material.isLineDashedMaterial,
  );
  assert.ok(f.scene.getObjectByName('gnc-beam').material.isLineBasicMaterial);
  f.module.dispose();
});

test('camera remains independent of body rotation; ray is the physical 3D boresight', () => {
  const f = fixture();
  const position = f.camera.position.toArray(),
    quaternion = f.camera.quaternion.toArray();
  const initial = f.scene
    .getObjectByName('gnc-spacecraft')
    .quaternion.toArray();
  for (let i = 0; i < 90; i++) f.module.update(1 / 60);
  f.module.draw();
  assert.deepEqual(f.camera.position.toArray(), position);
  assert.deepEqual(f.camera.quaternion.toArray(), quaternion);
  const saved = f.module.snapshot();
  assert.notDeepEqual(saved.attitude, initial);
  const points =
    f.scene.getObjectByName('gnc-beam').geometry.attributes.position;
  const expected = D.rotate(saved.attitude, [0, 0, 1]);
  const delta = [
    points.getX(1) - points.getX(0),
    points.getY(1) - points.getY(0),
    points.getZ(1) - points.getZ(0),
  ];
  D.normalize(delta).forEach((value, i) => near(value, expected[i]));
  assert.ok(Math.abs(delta[2]) > 0.1, 'ray is not constrained to screen plane');
  f.module.dispose();
});

test('native targets and sliders are named, immediate, pressed and usable while paused', () => {
  const f = fixture({ paused: true });
  const targets = getGroup(f, 'gnc-targets').children;
  const settings = getGroup(f, 'gnc-settings').children;
  assert.deepEqual(
    targets.map((button) => button.getAttribute('aria-label')),
    ['Earth pointing', 'Sun pointing', 'Star pointing'],
  );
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
  assert.equal(
    f.module.escape(),
    false,
    'Escape is available to shared navigation',
  );
  f.module.dispose();
});

test('lock reticle and polite announcement follow true 3D dwell, not projected pointing', () => {
  const f = fixture({
    state: { attitude: D.TARGETS[0].attitude, omega: [0, 0, 0], target: 0 },
  });
  const reticle = f.scene.getObjectByName('gnc-reticle');
  const mark = reticle.children[5];
  assert.equal(mark.visible, false);
  for (let i = 0; i < 30; i++) f.module.update(1 / 60);
  f.module.draw();
  assert.equal(mark.visible, true);
  assert.deepEqual(f.announcements, ['Earth lock']);
  for (let i = 0; i < 30; i++) f.module.update(1 / 60);
  assert.deepEqual(
    f.announcements,
    ['Earth lock'],
    'no repeated announcement on every frame',
  );
  getGroup(f, 'gnc-targets').children[1].fire('click');
  f.module.draw();
  assert.equal(mark.visible, false);
  f.module.dispose();
});

test('phone framing preserves the full vehicle and resize does not mutate scenario', () => {
  const f = fixture({ paused: true });
  const before = f.module.snapshot();
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 900],
    [769, 900],
  ]) {
    f.module.resize(width, height, 2);
    f.module.draw();
    near(f.camera.aspect, width / height);
    for (const x of [-3.25, 3.25]) {
      const p = new THREE.Vector3(x, 0, 0).project(f.camera);
      assert.ok(Math.abs(p.x) < 1, 'wing tip stays within viewport');
    }
    for (const target of D.TARGETS) {
      const p = new THREE.Vector3(...target.direction)
        .multiplyScalar(target.id === 'earth' ? 3.8 : 4.4)
        .project(f.camera);
      assert.ok(
        Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.94,
        'each target stays inside the viewport with reticle margin',
      );
    }
    assert.deepEqual(f.module.snapshot(), before);
  }
  f.module.dispose();
});

test('Earth reticle is in front of the Earth surface rather than buried inside it', () => {
  const f = fixture();
  const earth = f.scene.getObjectByName('gnc-earth');
  const marker = f.scene.getObjectByName('gnc-reticle');
  const radius =
    earth.children.find((child) => child.isMesh).geometry.parameters.radius *
    earth.scale.x;
  assert.ok(marker.position.distanceTo(earth.position) > radius);
  f.module.dispose();
});

test('opening is a near-Earth diagonal maneuver with the lens down-right and toward us', () => {
  const f = fixture();
  const q = f.module.snapshot().attitude;
  const wing = D.rotate(q, [1, 0, 0]),
    lens = D.rotate(q, [0, 0, 1]);
  assert.ok(
    wing[0] > 0.4 && wing[1] > 0.4,
    'wings rise from bottom-left to top-right',
  );
  assert.ok(lens[0] > 0.2 && lens[1] < -0.3 && lens[2] > 0.2);
  const error = D.length(D.rotationError(q, D.TARGETS[0].attitude));
  assert.ok(
    error > 0.15 && error < 0.5,
    'visible maneuver, not a false opening lock',
  );
  f.module.dispose();
});

test('all-axis wing bounds and reticles leave room for viewport edges and controls', () => {
  const f = fixture({ paused: true });
  const corners = [];
  for (const x of [-3.22, 3.22])
    for (const y of [-0.74, 0.74])
      for (const z of [-0.03, 0.03]) corners.push([x, y, z]);
  for (const [width, height] of [
    [864, 600],
    [390, 844],
    [844, 390],
    [320, 568],
    [768, 900],
    [769, 900],
  ]) {
    f.module.resize(width, height, 2);
    f.module.draw();
    const controlsTop = height - (width < 600 ? 124 : 82);
    for (const axis of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 1, 1],
    ]) {
      for (let degrees = 0; degrees < 360; degrees += 15) {
        const q = D.axisAngle(axis, (degrees * Math.PI) / 180);
        for (const corner of corners) {
          const p = new THREE.Vector3(...D.rotate(q, corner)).project(f.camera);
          const y = ((1 - p.y) * height) / 2;
          assert.ok(
            Math.abs(p.x) < 0.94 && y > 12 && y < controlsTop,
            `${width}×${height} wing stays in safe area`,
          );
        }
      }
    }
    for (let index = 0; index < D.TARGETS.length; index++) {
      getGroup(f, 'gnc-targets').children[index].fire('click');
      f.module.draw();
      const marker = f.scene.getObjectByName('gnc-reticle');
      for (const x of [-0.29, 0.29])
        for (const y of [-0.29, 0.29]) {
          const p = new THREE.Vector3(x, y, 0)
            .applyQuaternion(marker.quaternion)
            .add(marker.position)
            .project(f.camera);
          assert.ok(
            Math.abs(p.x) < 0.96 && ((1 - p.y) * height) / 2 < controlsTop,
            'reticle ticks stay above controls',
          );
        }
    }
  }
  f.module.dispose();
});

test('command position and dash-distance buffers are reused and untouched without target or camera changes', () => {
  const f = fixture();
  const command = f.scene.getObjectByName('gnc-command');
  const position = command.geometry.attributes.position,
    distances = command.geometry.attributes.lineDistance;
  const positionVersion = position.version,
    distanceVersion = distances.version;
  for (let i = 0; i < 10; i++) {
    f.module.update(1 / 60);
    f.module.draw();
  }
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
  const surface = earth.children.find((child) => child.isMesh);
  assert.ok(surface.geometry.parameters.radius >= 50);
  assert.ok(surface.geometry.parameters.widthSegments >= 256);
  assert.equal(
    earth.children.filter((child) => child.isLineSegments).length,
    1,
  );
  const halo = f.scene.getObjectByName('gnc-atmosphere');
  assert.equal(halo.material.depthWrite, false);
  assert.match(halo.material.fragmentShader, /exp\(/);
  assert.match(halo.material.fragmentShader, /colorspace_fragment/);
  for (const [width, height] of [
    [864, 600],
    [390, 844],
  ]) {
    f.module.resize(width, height, 1);
    f.module.draw();
    // Intersect camera rays with the actual sphere at viewport center longitude
    // to locate the limb without depending on WebGL pixel rasterization.
    const sphere = new THREE.Sphere(
      earth.position,
      surface.geometry.parameters.radius * earth.scale.x,
    );
    let firstHit = -1;
    const raycaster = new THREE.Raycaster();
    for (let row = 0; row < 100; row++) {
      raycaster.setFromCamera(new THREE.Vector2(0, 1 - row / 50), f.camera);
      if (raycaster.ray.intersectsSphere(sphere)) {
        firstHit = row;
        break;
      }
    }
    assert.ok(
      firstHit >= 58 && firstHit <= 78,
      'limb begins in the lower portion of the frame',
    );
  }
  f.module.dispose();
});

test('dispose and abort remove controls/listeners and release geometry/materials once', () => {
  const f = fixture();
  const resources = new Set();
  f.scene.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
  });
  const counts = new Map([...resources].map((resource) => [resource, 0]));
  for (const resource of resources)
    resource.addEventListener('dispose', () =>
      counts.set(resource, counts.get(resource) + 1),
    );
  const targets = [...getGroup(f, 'gnc-targets').children];
  const sliders = getGroup(f, 'gnc-settings').children.map(
    (label) => label.children[0],
  );
  const draws = f.draws;
  f.abort.abort();
  f.module.dispose();
  assert.equal(f.controls.children.length, 0);
  assert.ok([...counts.values()].every((count) => count === 1));
  assert.ok(
    [...targets, ...sliders].every((element) => element.listeners.size === 0),
  );
  assert.equal(f.module.update(1), false);
  f.module.draw();
  assert.equal(f.draws, draws);
});

const physics = (saved) => {
  const { view, ...model } = saved;
  return model;
};
function dragBy(f, dx, dy, pointerType = 'mouse', pointerId = 1) {
  f.canvas.fire('pointerdown', { pointerType, pointerId, timeStamp: 100 });
  f.canvas.fire('pointermove', {
    pointerType,
    pointerId,
    clientX: 100 + dx,
    clientY: 100 + dy,
    timeStamp: 120,
  });
  f.canvas.fire('pointerup', {
    pointerType,
    pointerId,
    clientX: 100 + dx,
    clientY: 100 + dy,
    buttons: 0,
    timeStamp: 140,
  });
  f.module.draw();
}
function setOrbit(f, yaw, pitch, width, height) {
  const current = f.module.snapshot().view,
    scale = (Math.PI * 2) / Math.max(360, Math.min(width, height));
  dragBy(f, -(yaw - current.yaw) / scale, (pitch - current.pitch) / scale);
}

test('original camera pose, framing and reset remain exact; camera is focusable and named', () => {
  const f = fixture({ paused: true });
  assert.deepEqual(f.camera.position.toArray(), [0, 0, 11.1]);
  assert.deepEqual(f.camera.quaternion.toArray(), [0, 0, 0, 1]);
  assert.equal(f.camera.view.offsetY, 800 * 0.065);
  assert.deepEqual(f.module.snapshot().view, { yaw: 0, pitch: 0 });
  assert.equal(f.canvas.getAttribute('tabindex'), '0');
  assert.match(
    f.canvas.getAttribute('aria-label'),
    /Drag.*arrow keys.*Home.*double-click.*double-tap/,
  );
  assert.equal(f.canvas.style.cursor, 'grab');
  assert.equal(f.canvas.style.touchAction, 'none');
  const cameraBefore = f.camera.matrixWorld.toArray(),
    projectionBefore = f.camera.projectionMatrix.toArray();
  dragBy(f, 100, 40);
  f.canvas.fire('keydown', { key: 'Home' });
  f.module.draw();
  assert.deepEqual(f.camera.matrixWorld.toArray(), cameraBefore);
  assert.deepEqual(f.camera.projectionMatrix.toArray(), projectionBefore);
  assert.deepEqual(f.announcements, ['Camera view restored']);
  f.module.dispose();
});

test('mouse orbit works while paused without changing dynamics, commands, sliders or timer', () => {
  const f = fixture({ paused: true });
  const before = f.module.snapshot(),
    cameraBefore = f.camera.position.toArray();
  f.canvas.fire('pointerdown', { pointerId: 7 });
  assert.equal(f.canvas.style.cursor, 'grabbing');
  assert.equal(f.canvas.hasPointerCapture(7), true);
  assert.equal(document.activeElement, f.canvas);
  assert.deepEqual(f.canvas.focusOptions, { preventScroll: true });
  f.canvas.fire('pointermove', { pointerId: 7, clientX: 220, clientY: 150 });
  f.module.draw();
  assert.notDeepEqual(f.camera.position.toArray(), cameraBefore);
  assert.ok(
    f.module.snapshot().view.yaw > Math.PI,
    'rightward drag decreases azimuth',
  );
  assert.ok(
    f.module.snapshot().view.pitch > 0,
    'downward drag increases latitude',
  );
  assert.deepEqual(physics(f.module.snapshot()), physics(before));
  assert.equal(f.module.update(1), false);
  f.canvas.fire('pointerup', {
    pointerId: 7,
    clientX: 220,
    clientY: 150,
    buttons: 0,
  });
  assert.equal(f.canvas.style.cursor, 'grab');
  assert.equal(f.canvas.hasPointerCapture(7), false);
  f.module.dispose();
});

test('camera input during playback is independent of model evolution and true 3D lock', () => {
  const initial = {
    attitude: D.TARGETS[0].attitude,
    omega: [0, 0, 0],
    target: 0,
  };
  const f = fixture({ state: initial }),
    reference = fixture({ state: initial });
  dragBy(f, -170, 55);
  for (let i = 0; i < 90; i++) {
    f.module.update(1 / 60);
    reference.module.update(1 / 60);
  }
  f.module.draw();
  reference.module.draw();
  assert.deepEqual(
    physics(f.module.snapshot()),
    physics(reference.module.snapshot()),
  );
  assert.deepEqual(f.announcements, reference.announcements);
  assert.deepEqual(f.announcements, ['Earth lock']);
  assert.equal(
    f.scene.getObjectByName('gnc-reticle').children[5].visible,
    true,
  );
  const position = f.camera.position.toArray();
  f.module.update(0.1);
  f.module.draw();
  assert.deepEqual(
    f.camera.position.toArray(),
    position,
    'controller does not move camera',
  );
  assert.deepEqual(
    f.scene.getObjectByName('gnc-reticle').quaternion.toArray(),
    f.camera.quaternion.toArray(),
  );
  assert.deepEqual(
    f.scene.getObjectByName('gnc-dial').quaternion.toArray(),
    f.camera.quaternion.toArray(),
  );
  f.module.dispose();
  reference.module.dispose();
});

test('one-finger orbit ignores other pointers; cancellation, capture loss and blur end gestures', () => {
  const f = fixture({ paused: true });
  const original = f.module.snapshot();
  f.canvas.fire('pointerdown', { pointerType: 'touch', pointerId: 3 });
  f.canvas.fire('pointerdown', {
    pointerType: 'touch',
    pointerId: 4,
    isPrimary: false,
  });
  f.canvas.fire('pointermove', {
    pointerType: 'touch',
    pointerId: 4,
    clientX: 250,
  });
  assert.deepEqual(f.module.snapshot(), original);
  f.canvas.fire('pointermove', {
    pointerType: 'touch',
    pointerId: 3,
    clientX: 170,
  });
  const moved = f.module.snapshot();
  assert.notDeepEqual(moved.view, original.view);
  f.canvas.fire('pointercancel', { pointerType: 'touch', pointerId: 3 });
  assert.equal(f.canvas.hasPointerCapture(3), false);
  assert.equal(f.canvas.style.cursor, 'grab');
  f.canvas.fire('pointermove', {
    pointerType: 'touch',
    pointerId: 3,
    clientX: 300,
  });
  assert.deepEqual(f.module.snapshot(), moved);
  for (const cancellation of ['lostpointercapture', 'blur']) {
    f.canvas.fire('pointerdown', { pointerType: 'touch', pointerId: 5 });
    f.canvas.fire(cancellation, { pointerId: 5 });
    assert.equal(f.canvas.captures.size, 0);
    assert.equal(f.canvas.style.cursor, 'grab');
  }
  f.canvas.fire('pointerdown', { button: 2 });
  f.canvas.fire('pointermove', { clientX: 300 });
  assert.deepEqual(
    f.module.snapshot(),
    moved,
    'right mouse button is not an orbit gesture',
  );
  f.module.dispose();
});

test('focused arrow keys orbit with full longitude and clamped pitch, without zoom or pan', () => {
  const f = fixture({ paused: true });
  const before = physics(f.module.snapshot()),
    distance = f.camera.position.length();
  const ignored = f.canvas.fire('keydown', {
    key: 'ArrowRight',
    target: getGroup(f, 'gnc-targets').children[0],
  });
  assert.equal(ignored.defaultPrevented, false);
  f.canvas.fire('keydown', { key: 'ArrowRight', ctrlKey: true });
  assert.deepEqual(f.module.snapshot().view, { yaw: 0, pitch: 0 });
  for (let i = 0; i < 60; i++) {
    const event = f.canvas.fire('keydown', { key: 'ArrowRight' });
    assert.equal(event.defaultPrevented, true);
    assert.equal(event.propagationStopped, true);
  }
  assert.ok(
    f.module.snapshot().view.yaw >= 0 &&
      f.module.snapshot().view.yaw < Math.PI * 2,
  );
  for (let i = 0; i < 40; i++) f.canvas.fire('keydown', { key: 'ArrowUp' });
  near(f.module.snapshot().view.pitch, (80 * Math.PI) / 180);
  near(f.camera.position.length(), distance);
  assert.ok(
    new THREE.Vector3(0, 1, 0).applyQuaternion(f.camera.quaternion).y > 0.17,
    'camera does not flip',
  );
  for (let i = 0; i < 80; i++) f.canvas.fire('keydown', { key: 'ArrowDown' });
  near(f.module.snapshot().view.pitch, (-80 * Math.PI) / 180);
  near(f.camera.position.length(), distance);
  assert.deepEqual(physics(f.module.snapshot()), before);
  assert.equal(
    f.canvas.fire('keydown', { key: 'Escape' }).defaultPrevented,
    false,
  );
  assert.equal(f.module.escape(), false);
  f.module.dispose();
});

test('resize and plain snapshots preserve user orbit; invalid saved views are sanitized', () => {
  const f = fixture({ paused: true });
  dragBy(f, 90, -32, 'touch');
  const saved = JSON.parse(JSON.stringify(f.module.snapshot())),
    direction = f.camera.position.clone().normalize();
  f.canvas.fire('pointerdown', { pointerId: 4 });
  f.module.resize(390, 844, 2);
  f.module.draw();
  assert.equal(
    f.canvas.captures.size,
    0,
    'resize cancels capture without losing view',
  );
  assert.deepEqual(f.module.snapshot(), saved);
  assert.ok(
    f.camera.position.clone().normalize().distanceTo(direction) < 1e-12,
  );
  const restored = fixture({ paused: true, state: saved });
  restored.module.resize(390, 844, 2);
  restored.module.draw();
  assert.deepEqual(restored.module.snapshot(), saved);
  assert.deepEqual(
    restored.camera.position.toArray(),
    f.camera.position.toArray(),
  );
  const invalid = fixture({ state: { view: { yaw: Infinity, pitch: -999 } } });
  assert.equal(invalid.module.snapshot().view.yaw, 0);
  near(invalid.module.snapshot().view.pitch, (-80 * Math.PI) / 180);
  f.module.dispose();
  restored.module.dispose();
  invalid.module.dispose();
});

test('double-click and deliberate double-tap restore only the camera; drag is never a tap', () => {
  const f = fixture({ paused: true });
  const before = physics(f.module.snapshot());
  dragBy(f, 70, 40);
  f.canvas.fire('dblclick');
  assert.deepEqual(f.module.snapshot().view, { yaw: 0, pitch: 0 });
  dragBy(f, -130, -25, 'touch');
  const tap = (time, id = 8) => {
    f.canvas.fire('pointerdown', {
      pointerType: 'touch',
      pointerId: id,
      timeStamp: time,
    });
    f.canvas.fire('pointerup', {
      pointerType: 'touch',
      pointerId: id,
      buttons: 0,
      timeStamp: time + 70,
    });
  };
  tap(500);
  assert.notEqual(f.module.snapshot().view.yaw, 0, 'single tap does not reset');
  tap(700);
  assert.deepEqual(f.module.snapshot().view, { yaw: 0, pitch: 0 });
  assert.deepEqual(physics(f.module.snapshot()), before);
  dragBy(f, 80, 0, 'touch');
  tap(1000);
  const view = f.module.snapshot().view;
  f.canvas.fire('pointerdown', {
    pointerType: 'touch',
    pointerId: 8,
    timeStamp: 1150,
  });
  f.canvas.fire('pointercancel', {
    pointerType: 'touch',
    pointerId: 8,
    timeStamp: 1180,
  });
  tap(1300);
  assert.deepEqual(
    f.module.snapshot().view,
    view,
    'cancelled tap cannot complete a double tap',
  );
  f.module.dispose();
});

test('arbitrary orbit views keep spacecraft, distant Earth, stars and world-ray reticles valid', () => {
  const f = fixture({ paused: true });
  const earth = f.scene.getObjectByName('gnc-earth');
  const earthRadius =
    earth.children.find((child) => child.isMesh).geometry.parameters.radius *
    earth.scale.x;
  const stars =
    f.scene.getObjectByName('gnc-stars').geometry.attributes.position;
  for (const axis of ['X', 'Y', 'Z']) {
    let positive = false,
      negative = false;
    for (let i = 0; i < stars.count; i++) {
      const value = stars[`get${axis}`](i);
      positive ||= value > 500;
      negative ||= value < -500;
    }
    assert.ok(positive && negative, `stars cover both ${axis} hemispheres`);
  }
  const command = f.scene.getObjectByName('gnc-command'),
    distances = command.geometry.attributes.lineDistance;
  const physicsBefore = physics(f.module.snapshot());
  for (const [width, height] of [
    [864, 600],
    [390, 844],
    [844, 390],
  ]) {
    f.module.resize(width, height, 2);
    f.module.draw();
    const controlsTop = height - (width < 600 ? 124 : 82);
    assert.ok(
      earth.position.length() - earthRadius > f.camera.position.length() + 3.4,
      'Earth lies outside every camera-to-vehicle segment',
    );
    for (const degrees of [-80, -40, 0, 40, 80])
      for (let yaw = 0; yaw < 360; yaw += 30) {
        setOrbit(
          f,
          (yaw * Math.PI) / 180,
          (degrees * Math.PI) / 180,
          width,
          height,
        );
        for (let index = 0; index < D.TARGETS.length; index++) {
          getGroup(f, 'gnc-targets').children[index].fire('click');
          f.module.draw();
          const marker = f.scene.getObjectByName('gnc-reticle');
          D.normalize(marker.position.toArray()).forEach((value, i) =>
            near(value, D.TARGETS[index].direction[i]),
          );
          assert.ok(
            marker.position.length() > 0.5,
            'indicator does not collapse onto the vehicle',
          );
          assert.equal(command.geometry.attributes.lineDistance, distances);
          for (const x of [-0.29, 0.29])
            for (const y of [-0.29, 0.29]) {
              const p = new THREE.Vector3(x, y, 0)
                .applyQuaternion(marker.quaternion)
                .add(marker.position)
                .project(f.camera);
              const pixelY = ((1 - p.y) * height) / 2;
              assert.ok(
                Math.abs(p.x) < 0.97 &&
                  pixelY >= 85 - 1e-6 &&
                  pixelY <= controlsTop + 1e-6,
                'all reticle ticks stay in safe frame',
              );
            }
        }
        const vehicle = f.scene.getObjectByName('gnc-spacecraft');
        for (const x of [-3.22, 3.22])
          for (const y of [-0.74, 0.74]) {
            const p = new THREE.Vector3(x, y, 0)
              .applyQuaternion(vehicle.quaternion)
              .project(f.camera);
            const pixelY = ((1 - p.y) * height) / 2;
            assert.ok(
              Math.abs(p.x) < 0.94 && pixelY > 12 && pixelY < controlsTop,
            );
          }
      }
  }
  assert.deepEqual(
    physics(f.module.snapshot()).attitude,
    physicsBefore.attitude,
  );
  assert.deepEqual(physics(f.module.snapshot()).omega, physicsBefore.omega);
  assert.equal(f.module.snapshot().time, physicsBefore.time);
  f.module.dispose();
});

test('abort during captured drag removes canvas handlers and restores shared canvas properties', () => {
  const f = fixture({ paused: true });
  f.canvas.fire('pointerdown', { pointerId: 12 });
  f.canvas.fire('pointermove', { pointerId: 12, clientX: 180 });
  const before = f.module.snapshot();
  f.abort.abort();
  assert.equal(f.canvas.captures.size, 0);
  assert.equal(f.canvas.listeners.size, 0);
  assert.equal(f.canvas.style.cursor, undefined);
  assert.equal(f.canvas.style.touchAction, undefined);
  assert.equal(f.canvas.getAttribute('aria-label'), undefined);
  assert.equal(f.canvas.getAttribute('tabindex'), undefined);
  f.canvas.fire('pointermove', { pointerId: 12, clientX: 300 });
  f.canvas.fire('keydown', { key: 'Home' });
  f.module.resize(1000, 600, 1);
  assert.deepEqual(f.module.snapshot(), before);
  f.module.dispose();
  const next = fixture({ paused: true });
  assert.deepEqual(
    next.module.snapshot().view,
    { yaw: 0, pitch: 0 },
    'another mount inherits no camera handlers or state',
  );
  next.module.dispose();
});

test('fault slider starts nominal with a named native range, outlined warning icon and logical focus order', () => {
  const f = fixture({ paused: true });
  const fault = getGroup(f, 'gnc-fault'),
    input = fault.children[0];
  assert.equal(input.type, 'range');
  assert.equal(input.min, '0');
  assert.equal(input.max, '100');
  assert.equal(input.step, '1');
  assert.equal(input.value, '100');
  assert.equal(f.module.snapshot().yEffectiveness, 100);
  assert.equal(
    input.getAttribute('aria-label'),
    'Y-axis actuator fault — remaining control',
  );
  assert.equal(
    input.getAttribute('aria-valuetext'),
    '100% remaining control — normal',
  );
  assert.match(input.title, /100%.*normal/);
  assert.match(fault.innerHTML, /gnc-fault-triangle.*M12 3 22 21H2Z/);
  assert.match(fault.innerHTML, /gnc-fault-bang/);
  assert.equal(
    fault.getAttribute('data-fault'),
    'false',
    'no warning fill or alert at nominal',
  );
  assert.deepEqual(
    f.announcements,
    [],
    'normal mount does not announce a fault',
  );
  assert.equal(input.style['--v'], '100%');
  const targets = getGroup(f, 'gnc-targets'),
    settings = getGroup(f, 'gnc-settings');
  assert.ok(
    f.controls.children.indexOf(targets) < f.controls.children.indexOf(fault),
  );
  assert.ok(
    f.controls.children.indexOf(fault) < f.controls.children.indexOf(settings),
  );
  assert.equal(
    settings.children.length,
    2,
    'only gain/damping occupy the second phone row',
  );
  assert.equal(settings.children[0].children[0].style['--v'], '45%');
  assert.equal(settings.children[1].children[0].style['--v'], '55%');
  const css = f.controls.children.find(
    (child) => child.tagName === 'style',
  ).textContent;
  assert.match(css, /min-height:44px/);
  assert.match(css, /\.gnc-fault input\{width:80px\}/);
  assert.match(
    css,
    /\[data-fault="true"\].*\.gnc-fault-triangle\{fill:#ff8b91;stroke:#ff8b91\}/,
  );
  assert.match(
    css,
    /\[data-fault="true"\].*\.gnc-fault-bang\{stroke:#12172b\}/,
  );
  f.module.dispose();
});

test('fault control responds paused without altering dynamics, view, command, lock or timer', () => {
  const f = fixture({
    paused: true,
    state: {
      attitude: D.TARGETS[0].attitude,
      omega: [0, 0, 0],
      target: 0,
      dwell: D.LIMITS.dwell,
    },
  });
  const fault = getGroup(f, 'gnc-fault'),
    input = fault.children[0],
    before = f.module.snapshot();
  const camera = f.camera.position.toArray(),
    command =
      f.scene.getObjectByName('gnc-command').geometry.attributes.position;
  const commandVersion = command.version,
    initialInvalidations = f.invalidations;
  assert.equal(
    f.scene.getObjectByName('gnc-reticle').children[5].visible,
    true,
  );
  for (const [remaining, condition] of [
    [42, 'partial failure'],
    [0, 'total loss'],
    [100, 'normal'],
  ]) {
    input.value = String(remaining);
    input.fire('input');
    f.module.draw();
    assert.deepEqual(f.module.snapshot(), {
      ...before,
      yEffectiveness: remaining,
    });
    assert.equal(fault.getAttribute('data-fault'), String(remaining < 100));
    assert.equal(
      input.getAttribute('aria-valuetext'),
      `${remaining}% remaining control — ${condition}`,
    );
    assert.equal(input.style['--v'], `${remaining}%`);
    assert.equal(f.module.update(1), false);
    assert.deepEqual(f.camera.position.toArray(), camera);
    assert.equal(command.version, commandVersion);
    assert.equal(
      f.scene.getObjectByName('gnc-reticle').children[5].visible,
      true,
      'fault status is not a fabricated loss of lock',
    );
  }
  assert.ok(f.invalidations >= initialInvalidations + 3);
  input.value = '30';
  input.fire('input');
  input.fire('change');
  assert.deepEqual(f.announcements, [
    'Y-axis actuator: 30% remaining control — partial failure',
  ]);
  f.module.dispose();
});

test('fault setting reaches fixed-step dynamics only on playback and persists independently of camera orbit', () => {
  const f = fixture({ paused: true });
  dragBy(f, 90, 30);
  const fault = getGroup(f, 'gnc-fault'),
    input = fault.children[0];
  const before = f.module.snapshot();
  input.value = '0';
  input.fire('input');
  const saved = JSON.parse(JSON.stringify(f.module.snapshot()));
  assert.deepEqual(saved, { ...before, yEffectiveness: 0 });
  const expected = D.createModel(saved);
  f.module.setPaused(false);
  f.module.update(1 / 60);
  D.advance(expected, 1 / 60);
  assert.deepEqual(physics(f.module.snapshot()), D.snapshot(expected));
  assert.deepEqual(f.module.snapshot().view, saved.view);
  const restored = fixture({ state: f.module.snapshot(), paused: true });
  assert.equal(restored.module.snapshot().yEffectiveness, 0);
  const restoredFault = getGroup(restored, 'gnc-fault'),
    restoredInput = restoredFault.children[0];
  assert.equal(restoredFault.getAttribute('data-fault'), 'true');
  assert.equal(restoredInput.value, '0');
  assert.equal(restoredInput.style['--v'], '0%');
  assert.equal(
    restoredInput.getAttribute('aria-valuetext'),
    '0% remaining control — total loss',
  );
  assert.deepEqual(restored.module.snapshot(), f.module.snapshot());
  const legacy = f.module.snapshot();
  delete legacy.yEffectiveness;
  const nominal = fixture({ state: legacy, paused: true });
  assert.equal(nominal.module.snapshot().yEffectiveness, 100);
  assert.equal(
    getGroup(nominal, 'gnc-fault').getAttribute('data-fault'),
    'false',
  );
  f.module.dispose();
  assert.equal(input.listeners.size, 0);
  restored.module.dispose();
  nominal.module.dispose();
});

test('compact landscape uses one intrinsic-width row without changing narrow portrait rules', () => {
  const f = fixture({ paused: true });
  const css = f.controls.children.find(
    (child) => child.tagName === 'style',
  ).textContent;
  assert.match(
    css,
    /@media\(min-width:540px\) and \(max-width:680px\) and \(orientation:landscape\)/,
  );
  assert.match(
    css,
    /#scene-controls\.gnc\{width:max-content;flex-wrap:nowrap;gap:4px\}/,
  );
  assert.match(css, /#scene-controls\.gnc \.gnc-settings\{flex-basis:auto\}/);
  assert.match(
    css,
    /#scene-controls\.gnc \.gnc-setting input\{width:72px;flex:0 0 72px\}/,
  );
  assert.match(
    css,
    /@media\(max-width:600px\)\{\s*\.gnc-settings\{flex-basis:100%/,
  );
  for (const button of getGroup(f, 'gnc-targets').children) {
    assert.equal(button.style.minWidth, '44px');
    assert.equal(button.style.minHeight, '44px');
  }
  f.module.dispose();
});

test('measured landscape toolbar and safe insets bound reticles and full spacecraft rotation without frame layout reads', () => {
  const f = fixture({ paused: true });
  let width = 640,
    height = 360,
    toolbarHeight = 54,
    inset = 22,
    measurements = 0;
  f.canvas.getBoundingClientRect = () => {
    measurements++;
    return { top: 17, left: 13, width, height };
  };
  f.controls.getBoundingClientRect = () => {
    measurements++;
    return {
      top: 17 + height - inset - toolbarHeight,
      height: toolbarHeight,
      width: 465,
    };
  };
  f.module.resize(width, height, 2);
  f.module.draw();
  near(
    f.camera.position.length(),
    12.4,
    1e-12,
    'preserve opening framing when it fits',
  );
  const configurations = [
    [540, 360, 54, 14],
    [541, 360, 54, 22],
    [600, 350, 54, 22],
    [640, 360, 54, 22],
    [673, 350, 54, 44],
    [680, 360, 54, 34],
    // Simulate unexpected wrapping / larger accessibility layout. Geometry
    // safety must use the measured top, not assumptions about row count.
    [640, 360, 98, 22],
    [600, 350, 98, 34],
    [600, 350, 120, 44],
  ];
  const qValues = [
    [0, 0, 0, 1],
    D.axisAngle([1, 1, 1], 1.2),
    f.module.snapshot().attitude,
  ];
  for (const configuration of configurations) {
    [width, height, toolbarHeight, inset] = configuration;
    f.module.resize(width, height, 2);
    const measuredAtResize = measurements,
      bottom = height - inset - toolbarHeight - 12;
    for (const pitch of [-80, -30, 40, 80])
      for (const yaw of [0, 1.7, 3.4, 5.1]) {
        setOrbit(f, yaw, (pitch * Math.PI) / 180, width, height);
        for (let target = 0; target < D.TARGETS.length; target++) {
          getGroup(f, 'gnc-targets').children[target].fire('click');
          f.module.draw();
          const marker = f.scene.getObjectByName('gnc-reticle');
          for (const x of [-0.29, 0.29])
            for (const y of [-0.29, 0.29]) {
              const p = new THREE.Vector3(x, y, 0)
                .applyQuaternion(marker.quaternion)
                .add(marker.position)
                .project(f.camera);
              assert.ok(
                ((1 - p.y) * height) / 2 <= bottom + 1e-6,
                `${width}×${height}: reticle clears measured toolbar with ${inset}px inset`,
              );
            }
        }
        for (const q of qValues)
          for (const x of [-3.22, 3.22])
            for (const y of [-0.74, 0.74])
              for (const z of [-0.03, 0.03]) {
                const p = new THREE.Vector3(...D.rotate(q, [x, y, z])).project(
                  f.camera,
                );
                const pixelY = ((1 - p.y) * height) / 2;
                assert.ok(
                  Math.abs(p.x) < 0.97 &&
                    pixelY >= 12 - 1e-6 &&
                    pixelY <= bottom + 1e-6,
                  'full rotating spacecraft clears measured toolbar',
                );
              }
      }
    f.module.setPaused(false);
    for (let frame = 0; frame < 10; frame++) {
      f.module.update(1 / 60);
      f.module.draw();
    }
    f.module.setPaused(true);
    assert.equal(
      measurements,
      measuredAtResize,
      'draw, playback and camera dragging never query DOM layout',
    );
  }
  f.module.dispose();
});

test('toolbar observer measures after reveal/reflow and disconnects on exit', () => {
  const previousObserver = globalThis.ResizeObserver;
  let callback,
    observed,
    disconnected = false;
  globalThis.ResizeObserver = class {
    constructor(handler) {
      callback = handler;
    }
    observe(element) {
      observed = element;
    }
    disconnect() {
      disconnected = true;
    }
  };
  let f;
  try {
    f = fixture({ paused: true });
    assert.equal(observed, f.controls);
    let toolbarHeight = 54,
      measurements = 0;
    f.canvas.getBoundingClientRect = () => {
      measurements++;
      return { top: 0, height: 350, width: 600 };
    };
    f.controls.getBoundingClientRect = () => {
      measurements++;
      return {
        top: 350 - 22 - toolbarHeight,
        height: toolbarHeight,
        width: 465,
      };
    };
    f.module.resize(600, 350, 2);
    const distance = f.camera.position.length();
    toolbarHeight = 98;
    callback();
    assert.ok(
      f.camera.position.length() > distance,
      'reflow fits to the newly visible toolbar',
    );
    f.abort.abort();
    assert.equal(disconnected, true);
    const before = measurements;
    callback();
    assert.equal(
      measurements,
      before,
      'late observer delivery cannot touch a disposed scene',
    );
  } finally {
    f?.module.dispose();
    if (previousObserver === undefined) delete globalThis.ResizeObserver;
    else globalThis.ResizeObserver = previousObserver;
  }
});
