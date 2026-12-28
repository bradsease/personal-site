// Loaded only by a 3D registry entry; never imported by the homepage or telescope.
import * as THREE from '../vendor/three/three.module.js';
export { THREE };

export function createRenderer(canvas) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2 is unavailable');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  resetRenderer(renderer);
  return renderer;
}

export function resetRenderer(renderer) {
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.autoClear = true;
  renderer.sortObjects = true;
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x0b0d1b, 0);
  renderer.clear(true, true, true);
  renderer.renderLists.dispose();
  renderer.info.reset();
}

export function releaseRenderer(renderer) {
  renderer.dispose();
  renderer.forceContextLoss();
}

// Dispose each resource once, even when multiple meshes or uniforms share it.
export function disposeTree(root) {
  const resources = new Set();
  root.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    for (const material of [object.material].flat().filter(Boolean)) {
      resources.add(material);
      for (const value of Object.values(material))
        if (value?.isTexture) resources.add(value);
      for (const { value } of Object.values(material.uniforms ?? {}))
        if (value?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose();
}
