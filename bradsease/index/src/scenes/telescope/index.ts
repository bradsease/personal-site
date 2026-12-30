import type { Scene, SceneContext } from '../../shared/scene.js';
import type {
  Frame,
  ExposureState,
  Workspace,
  SampleStorage,
  Samples,
} from './model.js';
import { bindCanvas } from '../../shared/canvas.js';
import { svg, updateRangeFill } from '../../shared/controls.js';
import {
  ExposureModel,
  integrateFrame,
  detectorSamples,
  developFrame,
  detectorBackground,
  detectorDimensions,
  frameGain,
} from './model.js';

const aperture = svg(
  '<circle cx="12" cy="12" r="8"/><path d="m8 5 4 7h8M5 12h7l4 7M8 19l4-7 4-7"/>',
);
const dots = svg(
  '<path d="M6 5h.01M14 4h.01M19 8h.01M10 10h.01M4 14h.01M17 15h.01M10 19h.01M21 21h.01" stroke-width="2.5"/>',
);
const css = `
.telescope-tools{display:inline-flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px 8px;max-width:100%;color:#d9deff}
#scene-controls .telescope-tools .control-group{flex-wrap:nowrap;gap:7px;margin:0}
#scene-controls .telescope-tools input[type=range]{width:clamp(68px,16vw,112px);min-height:44px}
.telescope-tools .telescope-aperture{position:relative;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;flex-shrink:0}
#portfolio .telescope-tools .telescope-aperture>svg{stroke-width:1.2}
#portfolio .telescope-tools svg.telescope-progress{position:absolute;inset:auto;left:50%;top:50%;width:42px;height:42px;max-width:none;max-height:none;transform:translate(-50%,-50%) rotate(-90deg);stroke-width:1.1;pointer-events:none}
.telescope-tools .telescope-progress circle{stroke:#a6afff;fill:none}
.telescope-tools .telescope-progress .progress-track{opacity:.16}
.telescope-tools .telescope-progress .progress-value{stroke-dasharray:113.097;stroke-dashoffset:113.097}
`;

function detectorContext(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  return context;
}

function toolbarElements(root: HTMLElement) {
  const view = root.ownerDocument.defaultView;
  const exposureInput = root.querySelector('[data-exposure]');
  const noiseInput = root.querySelector('[data-noise]');
  const progress = root.querySelector('[data-progress]');
  const ring = root.querySelector('.progress-value');
  if (
    !view ||
    !(exposureInput instanceof view.HTMLInputElement) ||
    !(noiseInput instanceof view.HTMLInputElement) ||
    !progress ||
    !(ring instanceof view.SVGCircleElement)
  )
    throw new Error('Missing telescope controls');
  return { exposureInput, noiseInput, progress, ring };
}

export function mount({
  canvas,
  renderer: context,
  controls,
  signal,
  state = {},
  invalidate = () => {},
  announce = () => {},
  paused = false,
}: SceneContext<
  CanvasRenderingContext2D,
  Partial<ExposureState>
>): Scene<ExposureState> {
  const model = new ExposureModel(state);
  const document = controls.ownerDocument;
  const view = document.defaultView;
  const {
    listen,
    restore,
    signal: localSignal,
  } = bindCanvas(
    canvas,
    'Telescope star field. Drag or use arrow keys to pan.',
  );
  let isPaused = Boolean(paused);
  let width = 1,
    height = 1,
    ratio = 1;
  const workspace: Workspace = {},
    sampleStorage: SampleStorage = {};
  let detectorImage: ImageData | null,
    backgroundMap: Float32Array | null,
    samples: Samples | null,
    capturedFrame: Frame | null,
    developedNoise: number | null;

  let lastWall = now(),
    lastStep = 1 / 60;
  let pointer: { id: number; x: number; y: number } | null = null;
  const manual = { ...model.camera };
  const root = document.createElement('div');
  root.className = 'telescope-tools';
  root.innerHTML = `<style>${css}</style>
    <label class="control-group" title="Exposure">
      <span class="telescope-aperture">${aperture}
        <svg class="telescope-progress" viewBox="0 0 42 42" aria-hidden="true">
          <circle class="progress-track" cx="21" cy="21" r="18"/>
          <circle class="progress-value" cx="21" cy="21" r="18"/>
        </svg>
      </span>
      <input data-exposure type="range" min="0" max="100" step="1" aria-label="Exposure duration">
    </label>
    <label class="control-group" title="Sensor noise">${dots}
      <input data-noise type="range" min="0" max="100" step="1" aria-label="Sensor noise">
    </label>
    <span data-progress role="progressbar" aria-label="Exposure progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" class="sr-only"></span>`;
  controls.append(root);
  const { exposureInput, noiseInput, progress, ring } = toolbarElements(root);
  exposureInput.value = String(
    Math.round((100 * Math.log(model.exposure / 0.01)) / Math.log(400)),
  );
  noiseInput.value = String(Math.round(model.noise * 100));
  updateRangeFill(exposureInput);
  updateRangeFill(noiseInput);
  updateExposureName();
  noiseInput.setAttribute(
    'aria-valuetext',
    `${Math.round(model.noise * 100)} percent`,
  );

  // Never append a second visible canvas or own an animation loop.
  const imageCanvas = document.createElement('canvas');
  const imageContext = detectorContext(imageCanvas);

  listen(exposureInput, 'input', () => {
    model.setExposure(0.01 * 400 ** (Number(exposureInput.value) / 100));
    updateRangeFill(exposureInput);
    updateExposureName();
    invalidate();
  });
  listen(exposureInput, 'change', () =>
    announce(
      `Exposure ${durationText(model.exposure)} at the next shutter opening.`,
    ),
  );
  listen(noiseInput, 'input', () => {
    model.setNoise(Number(noiseInput.value) / 100);
    updateRangeFill(noiseInput);
    noiseInput.setAttribute(
      'aria-valuetext',
      `${Math.round(model.noise * 100)} percent`,
    );
    invalidate();
  });
  listen(noiseInput, 'change', () =>
    announce(`Sensor noise ${Math.round(model.noise * 100)} percent.`),
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      lastWall = now();
      if (!document.hidden && !isPaused) recordInput(lastWall);
    },
    { signal: localSignal },
  );
  listen(canvas, 'pointerdown', (event) => {
    if (pointer || (event.button !== undefined && event.button !== 0)) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture?.(event.pointerId);
    canvas.focus({ preventScroll: true });
    event.preventDefault();
  });
  listen(canvas, 'pointermove', (event) => {
    if (!pointer || event.pointerId !== pointer.id) return;
    const events = event.getCoalescedEvents?.() || [event];
    for (const point of events.length ? events : [event]) {
      const worldPerPixel = 640 / Math.max(1, Math.min(width, height));
      manual.x -= (point.clientX - pointer.x) * worldPerPixel;
      manual.y -= (point.clientY - pointer.y) * worldPerPixel;
      pointer.x = point.clientX;
      pointer.y = point.clientY;
      recordInput(point.timeStamp);
    }
    event.preventDefault();
  });
  const releasePointer = (event: PointerEvent) => {
    if (pointer?.id !== event.pointerId) return;
    if (canvas.hasPointerCapture?.(event.pointerId))
      canvas.releasePointerCapture(event.pointerId);
    pointer = null;
  };
  listen(canvas, 'pointerup', releasePointer);
  listen(canvas, 'pointercancel', releasePointer);
  listen(canvas, 'lostpointercapture', () => {
    pointer = null;
  });
  listen(canvas, 'keydown', (event) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const distance = event.shiftKey ? 36 : 12;
    manual.x += move[0] * distance;
    manual.y += move[1] * distance;
    recordInput();
  });

  function now() {
    return view?.performance?.now?.() ?? 0;
  }
  function durationText(value: number) {
    return value < 1
      ? `${Math.round(value * 1000)} milliseconds`
      : `${Number(value.toFixed(2))} seconds`;
  }
  function updateExposureName() {
    exposureInput.setAttribute('aria-valuetext', durationText(model.exposure));
  }
  function recordInput(timestamp = now()) {
    // Capture event timing between shell ticks, including coalesced turns.
    // A paused camera change is deferred; the existing shutter stays frozen.
    if (document.hidden) return;
    if (!isPaused) {
      const stamp =
        Number.isFinite(timestamp) && Math.abs(timestamp - now()) < 10000
          ? timestamp
          : now();
      // Bound stale clocks if the host suspends ticks without a visibility event.
      const elapsed = Math.min(0.05, Math.max(0, (stamp - lastWall) / 1000));
      const clockScale = Math.min(
        1,
        model.activeDuration / Math.max(lastStep, 1e-6),
      );
      model.recordCamera(manual.x, manual.y, model.time + elapsed * clockScale);
    }
    invalidate();
  }
  function updateProgress() {
    const value = model.activeDuration <= lastStep + 1e-9 ? 1 : model.progress;
    ring.style.strokeDashoffset = String(113.097 * (1 - value));
    progress.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    progress.setAttribute(
      'aria-valuetext',
      isPaused
        ? 'Exposure paused'
        : `${Math.round(value * 100)} percent complete`,
    );
  }

  function resize(w: number, h: number, pixelRatio = 1) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    ratio = Math.max(1, Math.min(2, pixelRatio));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    capturedFrame = null;
    invalidate();
  }
  function update(dt: number) {
    if (localSignal.aborted || isPaused || document.hidden) return false;
    const completed = model.advance(dt);
    lastWall = now();
    if (Number.isFinite(dt) && dt > 0) lastStep = dt;
    updateProgress();
    return completed;
  }
  function developExposure() {
    const { frame, noise } = model;
    if (capturedFrame !== frame) {
      const size = detectorDimensions(width, height, frame.duration);
      const { width: w, height: h } = size;
      if (
        !detectorImage ||
        w !== imageCanvas.width ||
        h !== imageCanvas.height
      ) {
        imageCanvas.width = w;
        imageCanvas.height = h;
        backgroundMap = detectorBackground(w, h);
        detectorImage = imageContext.createImageData(w, h);
      }
      workspace.minStarFlux = size.faintThreshold;
      integrateFrame(frame, model.sources, w, h, workspace);
      capturedFrame = frame;
      samples = developedNoise = null;
    }
    // A noise adjustment redevelops the same exposure with the same grain.
    if (developedNoise !== noise) {
      const signal = workspace.signal;
      if (!signal || !backgroundMap || !detectorImage)
        throw new Error('Missing detector buffers');
      if (noise > 0)
        samples ??= detectorSamples(
          signal.length,
          (model.seed ^ Math.imul(frame.serial + 1, 0x9e3779b1)) >>> 0,
          sampleStorage,
        );
      developFrame(
        signal,
        samples,
        imageCanvas.width,
        imageCanvas.height,
        noise,
        backgroundMap,
        detectorImage.data,
        frameGain(frame.duration),
      );
      imageContext.putImageData(detectorImage, 0, 0);
      developedNoise = noise;
    }
  }
  function draw() {
    if (localSignal.aborted) return;
    developExposure();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.imageSmoothingEnabled = true;
    context.drawImage(imageCanvas, 0, 0, width, height);
    // Detector noise never touches the crisp reticle.
    context.strokeStyle = 'rgba(166,175,255,.40)';
    context.lineWidth = 1;
    context.beginPath();
    const cx = width / 2,
      cy = height / 2,
      inset = Math.max(30, Math.min(width, height) * 0.105);
    const canvasTop = canvas.getBoundingClientRect?.().top ?? 0;
    const controlsTop = controls.getBoundingClientRect?.().top;
    const top = Math.max(inset, Math.min(108, height * 0.18));
    const bottom =
      Number.isFinite(controlsTop) && controlsTop > canvasTop
        ? Math.min(height - inset, controlsTop - canvasTop - 16)
        : height - inset;
    for (const sign of [-1, 1]) {
      const x = sign === 1 ? inset : width - inset;
      for (const y of bottom > top + 40 ? [top, bottom] : [top]) {
        context.moveTo(x, y + (y === top ? 16 : -16));
        context.lineTo(x, y);
        context.lineTo(x + sign * 16, y);
      }
      context.moveTo(cx + sign * 18, cy);
      context.lineTo(cx + sign * 6, cy);
      context.moveTo(cx, cy + sign * 18);
      context.lineTo(cx, cy + sign * 6);
    }
    context.stroke();
    updateProgress();
  }
  function setPaused(value: boolean) {
    const next = Boolean(value);
    if (next === isPaused) return;
    isPaused = next;
    lastWall = now();
    if (!isPaused) recordInput(lastWall);
    updateProgress();
  }
  function snapshot() {
    const result = model.snapshot();
    result.camera = { ...manual };
    return result;
  }
  function dispose() {
    if (localSignal.aborted) return;
    restore();
    if (pointer && canvas.hasPointerCapture?.(pointer.id))
      canvas.releasePointerCapture(pointer.id);
    pointer = null;
    root.remove();
    imageCanvas.width = imageCanvas.height = 1;
    samples = backgroundMap = detectorImage = null;
    workspace.signal = sampleStorage.shot = sampleStorage.read = null;
  }
  signal?.addEventListener('abort', dispose, {
    once: true,
    signal: localSignal,
  });
  if (signal?.aborted) dispose();
  updateProgress();
  return {
    resize,
    update,
    draw,
    snapshot,
    dispose,
    setPaused,
    escape: () => false,
  };
}
