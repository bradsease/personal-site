import assert from 'node:assert/strict';
import test from 'node:test';
import { Element, fire } from './helpers/element.mjs';
import {
  THREE,
  disposeTree,
  setRenderArea,
} from '../../bradsease/index/public/js/shared/three.js';
import { mount as gnc } from '../../bradsease/index/public/js/scenes/gnc/index.js';
import { mount as missions } from '../../bradsease/index/public/js/scenes/missions/index.js';

class Canvas extends Element {
  copies = 0;
  getContext() {
    return { drawImage: () => this.copies++ };
  }
}
globalThis.document = {
  createElement: (tag) =>
    tag === 'canvas' ? new Canvas(tag) : new Element(tag),
  createElementNS: (_, tag) => new Element(tag),
};

function fixture(ratio) {
  const canvas = new Canvas('canvas');
  const parent = new Element();
  parent.append(canvas);
  const abort = new AbortController();
  const renderer = {
    domElement: canvas,
    getPixelRatio: () => ratio,
    setSize(w, h, updateStyle) {
      assert.equal(updateStyle, false);
      canvas.width = Math.floor(w * ratio);
      canvas.height = Math.floor(h * ratio);
      this.setViewport(0, 0, w, h);
    },
    setViewport(x, y, w, h) {
      this.viewport = [x, y, w, h];
    },
    render(scene, camera) {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      this.scene = scene;
      this.camera = camera;
    },
  };
  renderer.setSize(1366, 768, false);
  return {
    canvas,
    parent,
    renderer,
    controls: new Element(),
    abort,
    signal: abort.signal,
    invalidate() {},
    announce() {},
  };
}

test('render margins preserve the full projection at integer and fractional display scales', () => {
  for (const ratio of [1, 1.25, 1.5, 2]) {
    const { renderer, canvas } = fixture(ratio);
    setRenderArea(renderer, 1366, 768, 894.73, 368.64, 260.3);
    const [top, right, bottom, left] = canvas.style.padding
      .split(' ')
      .map(parseFloat);
    for (const inset of [top, right, bottom, left]) {
      assert.ok(Number.isInteger(inset) && Number.isInteger(inset * ratio));
    }
    assert.deepEqual(renderer.viewport, [-left, -bottom, 1366, 768]);
    assert.equal(canvas.width, Math.floor((1366 - left - right) * ratio));
    assert.equal(canvas.height, Math.floor((768 - top - bottom) * ratio));
    assert.ok(canvas.width * canvas.height < 0.3 * 1366 * 768 * ratio ** 2);
  }
});

test('GNC caches a stationary sky once, restores it on orbit and frees it on exit', () => {
  const ctx = fixture(2);
  const { canvas, parent, renderer } = ctx;
  const scene = gnc(ctx);
  scene.resize(1366, 768);
  scene.draw();
  const background = parent.children[1];
  const planet = renderer.scene.getObjectByName('gnc-earth').children[0];
  const visible = () => renderer.camera.layers.test(planet.layers);
  assert.ok(visible());
  assert.ok(planet.geometry.drawRange.count < planet.geometry.index.count / 4);
  assert.equal(background.getAttribute('aria-hidden'), 'true');
  for (let i = 0; i < 5; i++) {
    scene.update(1 / 60);
    scene.draw();
  }
  assert.equal(background.copies, 1);
  assert.equal(background.width, 2732);
  assert.ok(canvas.width < background.width);
  assert.ok(!visible());
  fire(canvas, 'keydown', { key: 'ArrowLeft' });
  scene.draw();
  assert.ok(visible());
  assert.equal(canvas.width, 2732);
  assert.equal(background.hidden, true);
  scene.draw();
  assert.equal(background.copies, 2);
  renderer.setSize(390, 844, false);
  scene.resize(390, 844);
  scene.draw();
  scene.draw();
  assert.equal(background.copies, 3);
  assert.deepEqual([background.width, background.height], [780, 1688]);
  ctx.abort.abort();
  scene.dispose();
  assert.deepEqual(parent.children, [canvas]);
  assert.equal(canvas.style.padding, '');
});

test('all atlas paths and moving markers stay inside the rendered region while rotating', () => {
  const ctx = fixture(1);
  const { renderer, canvas, controls } = ctx;
  const scene = missions(ctx);
  scene.resize(1366, 768);
  const position = new THREE.Vector3();
  for (const button of controls.children) {
    button.click();
    for (let i = 0; i < 12; i++) {
      fire(canvas, 'keydown', { key: 'ArrowRight' });
      scene.update(0.1);
      scene.draw();
      const [x, y, w, h] = renderer.viewport;
      const project = (object, padding) => {
        position.applyMatrix4(object.matrixWorld).project(renderer.camera);
        const px = ((1 + position.x) * w) / 2 + x;
        const py = ((1 + position.y) * h) / 2 + y;
        assert.ok(px >= padding && px <= canvas.width - padding);
        assert.ok(py >= padding && py <= canvas.height - padding);
      };
      renderer.scene.traverseVisible((object) => {
        if (object.isLine) {
          const points = object.geometry.attributes.position;
          for (let j = 0; j < points.count; j++) {
            position.fromBufferAttribute(points, j);
            project(object, 1);
          }
        } else if (object.isMesh) {
          position.set(0, 0, 0);
          project(object, 6);
        }
      });
    }
  }
  ctx.abort.abort();
  scene.dispose();
  assert.equal(canvas.style.padding, '');
});

test('shared geometry, materials, textures and shader uniforms are disposed once', () => {
  const root = new THREE.Group();
  const map = new THREE.Texture();
  const clouds = new THREE.Texture();
  const geometry = new THREE.BufferGeometry();
  const surface = new THREE.MeshBasicMaterial({ map });
  const shader = new THREE.ShaderMaterial({
    uniforms: {
      day: { value: map },
      clouds: { value: clouds },
      enabled: { value: true },
    },
  });
  const instances = new THREE.InstancedMesh(geometry, surface, 1);
  root.add(instances, new THREE.Mesh(geometry, [surface, shader]));
  const resources = [instances, geometry, surface, shader, map, clouds];
  const disposed = [];
  for (const resource of resources)
    resource.addEventListener('dispose', () => disposed.push(resource));
  disposeTree(root);
  assert.equal(disposed.length, resources.length);
  for (const resource of resources) assert.ok(disposed.includes(resource));
});
