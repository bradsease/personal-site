// Loaded only by a 3D registry entry; never imported by the homepage or telescope.
import * as THREE from '../vendor/three/three.module.js';
export { THREE };

export function createRenderer(canvas: HTMLCanvasElement) {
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

// Omit transparent margins from the multisampled buffer. Keep the original
// projection and pointer/focus area by offsetting the WebGL viewport inside
// the full-size border-box canvas. Align the insets to device pixels.
export function setRenderArea(
  renderer: THREE.WebGLRenderer,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
) {
  const ratio = renderer.getPixelRatio();
  // Fractional CSS padding can resample the canvas even at integer DPR.
  function inset(distance: number) {
    let pixels = Math.max(0, Math.floor(distance - radius));
    while (pixels && !Number.isInteger(pixels * ratio)) pixels--;
    return pixels;
  }
  const top = inset(y),
    bottom = inset(height - y);
  const left = inset(x),
    right = inset(width - x);
  const { style } = renderer.domElement;
  style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
  renderer.setSize(width - left - right, height - top - bottom, false);
  renderer.setViewport(-left, -bottom, width, height);
}

export function resetRenderer(renderer: THREE.WebGLRenderer) {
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

export function releaseRenderer(renderer: THREE.WebGLRenderer) {
  renderer.dispose();
  renderer.forceContextLoss();
}

function isRenderable(
  object: THREE.Object3D,
): object is THREE.Mesh | THREE.Line | THREE.Points | THREE.Sprite {
  return (
    object instanceof THREE.Mesh ||
    object instanceof THREE.Line ||
    object instanceof THREE.Points ||
    object instanceof THREE.Sprite
  );
}

// Dispose each resource once, even when multiple meshes or uniforms share it.
export function disposeTree(root: THREE.Object3D) {
  const resources = new Set<{ dispose(): void }>();
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) resources.add(object);
    if (!isRenderable(object)) return;
    if (object.geometry) resources.add(object.geometry);
    for (const material of [object.material].flat()) {
      if (!material) continue;
      resources.add(material);
      const properties: unknown[] = Object.values(material);
      for (const value of properties)
        if (value instanceof THREE.Texture) resources.add(value);
      if (material instanceof THREE.ShaderMaterial) {
        const uniforms: THREE.IUniform<unknown>[] = Object.values(
          material.uniforms,
        );
        for (const { value } of uniforms)
          if (value instanceof THREE.Texture) resources.add(value);
      }
    }
  });
  for (const resource of resources) resource.dispose();
}
