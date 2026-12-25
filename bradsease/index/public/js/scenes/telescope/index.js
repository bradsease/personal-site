import {
  ExposureModel, integrateFrame, detectorSamples, developFrame, detectorBackground, detectorDimensions, frameGain,
  angularDelta, orientationOffset,
} from './model.js';

const svg = (body, viewBox = '0 0 24 24') =>
  `<svg viewBox="${viewBox}" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const aperture = svg('<circle cx="12" cy="12" r="8"/><path d="m8 5 4 7h8M5 12h7l4 7M8 19l4-7 4-7"/>');
const dots = svg('<path d="M6 5h.01M14 4h.01M19 8h.01M10 10h.01M4 14h.01M17 15h.01M10 19h.01M21 21h.01" stroke-width="2.5"/>');
const phone = svg('<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><path d="M10 5h4M11 18.5h2M2 8l2-2M20 18l2-2"/>');
const css = `
.telescope-tools{display:inline-flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px 8px;max-width:100%;color:#d9deff}
.telescope-tools .control-group,#scene-controls .telescope-tools .control-group{display:inline-flex;align-items:center;flex-wrap:nowrap;gap:7px;min-height:44px;margin:0}
.telescope-tools input[type=range],#scene-controls .telescope-tools input[type=range]{width:clamp(54px,12vw,112px);min-height:44px;margin:0;accent-color:#a6afff;cursor:pointer}
.telescope-tools .telescope-aperture{position:relative;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;flex-shrink:0}
.telescope-tools .telescope-aperture>svg,#portfolio .telescope-tools .telescope-aperture>svg{width:24px;height:24px;flex-shrink:0;stroke-width:1.2}
.telescope-tools svg.telescope-progress,#portfolio .telescope-tools svg.telescope-progress{position:absolute;inset:auto;left:50%;top:50%;width:42px;height:42px;max-width:none;max-height:none;transform:translate(-50%,-50%) rotate(-90deg);stroke-width:1.1;pointer-events:none}
.telescope-tools .telescope-progress circle{stroke:#a6afff;fill:none}
.telescope-tools .telescope-progress .progress-track{opacity:.16}
.telescope-tools .telescope-progress .progress-value{stroke-dasharray:113.097;stroke-dashoffset:113.097}
.telescope-tools button{min-width:44px;min-height:44px}
.telescope-tools :focus-visible{outline:2px solid #a6afff;outline-offset:3px}
.telescope-tools button[aria-pressed=true]{color:#a6afff;background:#202346}
@media(max-width:360px){.telescope-tools{gap:4px 6px}.telescope-tools input[type=range],#scene-controls .telescope-tools input[type=range]{width:50px}}
`;

export function mount({
  canvas, renderer, controls, signal, state = {}, invalidate = () => {},
  announce = () => {}, paused = false,
}) {
  const model = new ExposureModel(state);
  const document = controls.ownerDocument;
  const view = document.defaultView;
  const context = renderer;
  const ownAbort = new AbortController();
  const listen = (target, name, handler, options = {}) => {
    target?.addEventListener?.(name, handler, { ...options, signal: ownAbort.signal });
  };
  let disposed = false, isPaused = Boolean(paused);
  let width = 1, height = 1, ratio = 1, detectorWidth = 1, detectorHeight = 1;
  let imageDirty = true, signalDirty = true, cachedSignal = null, samples = null;
  let samplesSerial = -1;
  let backgroundMap = detectorBackground(1, 1);
  const workspace = {}, sampleStorage = {};
  let detectorImage = null;
  let hidden = Boolean(document.hidden || document.visibilityState === 'hidden');
  let lastWall = now(), lastStep = 1 / 60, lastSerial = -1;
  let pointer = null;
  const manual = { ...model.camera };
  let tiltEnabled = false, tiltPending = false, tiltGeneration = 0;
  let orientationListener = null, screenListener = null, fallbackTimer = null;
  let sensorBase = null, lastReading = null, unwrapped = null;
  let filteredTilt = { x: 0, y: 0 }, tiltAnchor = { x: 0, y: 0 };
  let screenAngle = getScreenAngle();
  const previousTabindex = canvas.getAttribute('tabindex');
  const previousLabel = canvas.getAttribute('aria-label');
  const previousTouchAction = canvas.style.touchAction;
  canvas.tabIndex = 0;
  canvas.style.touchAction = 'none';
  canvas.setAttribute('aria-label', 'Telescope star field. Drag or use arrow keys to pan.');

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
    <button type="button" data-tilt aria-label="Enable phone tilt" title="Phone tilt" aria-pressed="false">${phone}</button>
    <span data-progress role="progressbar" aria-label="Exposure progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap"></span>`;
  controls.append(root);
  const exposureInput = root.querySelector('[data-exposure]');
  const noiseInput = root.querySelector('[data-noise]');
  const tiltButton = root.querySelector('[data-tilt]');
  const progress = root.querySelector('[data-progress]');
  const ring = root.querySelector('.progress-value');
  exposureInput.value = String(Math.round(100 * Math.log(model.exposure / 0.01) / Math.log(400)));
  noiseInput.value = String(Math.round(model.noise * 100));
  updateRangeFill(exposureInput);
  updateRangeFill(noiseInput);
  updateExposureName();
  noiseInput.setAttribute('aria-valuetext', `${Math.round(model.noise * 100)} percent`);

  // Never append a second visible canvas or own an animation loop.
  const imageCanvas = document.createElement('canvas');
  const imageContext = imageCanvas.getContext('2d');

  listen(exposureInput, 'input', () => {
    model.setExposure(0.01 * 400 ** (Number(exposureInput.value) / 100));
    updateRangeFill(exposureInput);
    updateExposureName();
    invalidate();
  });
  listen(exposureInput, 'change', () => announce(`Exposure ${durationText(model.exposure)} at the next shutter opening.`));
  listen(noiseInput, 'input', () => {
    model.setNoise(Number(noiseInput.value) / 100);
    updateRangeFill(noiseInput);
    noiseInput.setAttribute('aria-valuetext', `${Math.round(model.noise * 100)} percent`);
    imageDirty = true;
    invalidate();
  });
  listen(noiseInput, 'change', () => announce(`Sensor noise ${Math.round(model.noise * 100)} percent.`));
  listen(tiltButton, 'click', toggleTilt);
  listen(document, 'visibilitychange', () => {
    hidden = Boolean(document.hidden || document.visibilityState === 'hidden');
    lastWall = now();
    if (!hidden) {
      // Recalibrate the sensor at its first visible reading, preserving pointing.
      tiltAnchor = { ...filteredTilt };
      sensorBase = lastReading = unwrapped = null;
      if (!isPaused) recordInput(lastWall);
    }
  });
  listen(canvas, 'pointerdown', event => {
    if (pointer || (event.button !== undefined && event.button !== 0)) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture?.(event.pointerId);
    canvas.focus({ preventScroll: true });
    event.preventDefault();
  });
  listen(canvas, 'pointermove', event => {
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
  const releasePointer = event => {
    if (pointer?.id !== event.pointerId) return;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    pointer = null;
  };
  listen(canvas, 'pointerup', releasePointer);
  listen(canvas, 'pointercancel', releasePointer);
  listen(canvas, 'lostpointercapture', () => { pointer = null; });
  listen(canvas, 'keydown', event => {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const distance = event.shiftKey ? 36 : 12;
    manual.x += move[0] * distance;
    manual.y += move[1] * distance;
    recordInput();
  });

  function now() { return view?.performance?.now?.() ?? 0; }
  function getScreenAngle() {
    return view?.screen?.orientation?.angle ?? view?.orientation ?? 0;
  }
  function durationText(value) {
    return value < 1 ? `${Math.round(value * 1000)} milliseconds` : `${Number(value.toFixed(2))} seconds`;
  }
  function updateExposureName() {
    exposureInput.setAttribute('aria-valuetext', durationText(model.exposure));
  }
  function updateRangeFill(input) {
    input.style.setProperty?.('--v', `${input.value}%`);
  }
  function recordInput(timestamp = now()) {
    // Capture event timing between shell ticks, including coalesced turns.
    // A paused camera change is deferred; the existing shutter stays frozen.
    if (hidden) return;
    if (!isPaused) {
      const stamp = Number.isFinite(timestamp) && Math.abs(timestamp - now()) < 10000 ? timestamp : now();
      // Also bound stale clocks if the host suspends ticks without dispatching a
      // visibility event. Never queue seconds of sensor latency after a return.
      const elapsed = Math.min(0.05, Math.max(0, (stamp - lastWall) / 1000));
      const clockScale = Math.min(1, model.activeDuration / Math.max(lastStep, 1e-6));
      model.recordCamera(manual.x + filteredTilt.x, manual.y + filteredTilt.y, model.time + elapsed * clockScale);
    }
    invalidate();
  }
  function updateProgress() {
    const value = model.activeDuration <= lastStep + 1e-9 ? 1 : model.progress;
    ring.style.strokeDashoffset = String(113.097 * (1 - value));
    progress.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    progress.setAttribute('aria-valuetext', isPaused ? 'Exposure paused' : `${Math.round(value * 100)} percent complete`);
  }

  async function toggleTilt() {
    if (tiltEnabled || tiltPending) {
      stopTilt();
      announce('Phone tilt off. Drag and arrow keys remain available.');
      return;
    }
    if (!view?.DeviceOrientationEvent) {
      announce('Phone tilt unavailable. Drag or use arrow keys.');
      return;
    }
    tiltPending = true;
    const generation = ++tiltGeneration;
    tiltButton.setAttribute('aria-busy', 'true');
    try {
      const Sensor = view.DeviceOrientationEvent;
      const permission = typeof Sensor.requestPermission === 'function' ? await Sensor.requestPermission() : 'granted';
      if (disposed || generation !== tiltGeneration) return;
      if (permission !== 'granted') {
        stopTilt();
        announce('Phone tilt permission denied. Drag or use arrow keys.');
        return;
      }
      tiltPending = false;
      tiltEnabled = true;
      tiltButton.removeAttribute('aria-busy');
      tiltButton.setAttribute('aria-pressed', 'true');
      tiltButton.setAttribute('aria-label', 'Disable phone tilt');
      orientationListener = event => {
        if (hidden) return;
        if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
        if (fallbackTimer !== null) { view.clearTimeout(fallbackTimer); fallbackTimer = null; }
        if (!lastReading) {
          lastReading = { beta: event.beta, gamma: event.gamma };
          unwrapped = { ...lastReading };
          sensorBase = { ...unwrapped };
          announce('Phone tilt on.');
          return;
        }
        unwrapped.beta += angularDelta(event.beta - lastReading.beta);
        unwrapped.gamma += angularDelta(event.gamma - lastReading.gamma);
        lastReading = { beta: event.beta, gamma: event.gamma };
        const offset = orientationOffset(unwrapped.beta, unwrapped.gamma, sensorBase, screenAngle);
        const target = { x: tiltAnchor.x + offset.x, y: tiltAnchor.y + offset.y };
        // A deadband and low-pass filter suppress fine sensor jitter.
        if (Math.hypot(target.x - filteredTilt.x, target.y - filteredTilt.y) > 0.45) {
          filteredTilt.x += (target.x - filteredTilt.x) * 0.22;
          filteredTilt.y += (target.y - filteredTilt.y) * 0.22;
          recordInput(event.timeStamp);
        }
      };
      screenListener = () => {
        screenAngle = getScreenAngle();
        sensorBase = unwrapped ? { ...unwrapped } : null;
        tiltAnchor = { ...filteredTilt };
      };
      view.addEventListener('deviceorientation', orientationListener);
      view.addEventListener('orientationchange', screenListener);
      view.screen?.orientation?.addEventListener('change', screenListener);
      fallbackTimer = view.setTimeout(() => {
        if (!lastReading && !disposed) {
          stopTilt();
          announce('No tilt readings received. Drag or use arrow keys.');
        }
      }, 3500);
    } catch {
      if (disposed || generation !== tiltGeneration) return;
      stopTilt();
      announce('Phone tilt unavailable. Drag or use arrow keys.');
    }
  }
  function stopTilt() {
    ++tiltGeneration;
    if (orientationListener) view.removeEventListener('deviceorientation', orientationListener);
    if (screenListener) {
      view.removeEventListener('orientationchange', screenListener);
      view.screen?.orientation?.removeEventListener('change', screenListener);
    }
    if (fallbackTimer !== null) view.clearTimeout(fallbackTimer);
    // Preserve pointing when turning tilt off; never jump back to the baseline.
    manual.x += filteredTilt.x;
    manual.y += filteredTilt.y;
    filteredTilt = { x: 0, y: 0 };
    tiltAnchor = { x: 0, y: 0 };
    sensorBase = lastReading = unwrapped = null;
    orientationListener = screenListener = null;
    fallbackTimer = null;
    tiltEnabled = tiltPending = false;
    tiltButton.removeAttribute('aria-busy');
    tiltButton.setAttribute('aria-pressed', 'false');
    tiltButton.setAttribute('aria-label', 'Enable phone tilt');
  }

  function configureDetector() {
    const size = detectorDimensions(width, height, model.frame.duration);
    workspace.minStarFlux = size.faintThreshold;
    if (size.width === detectorWidth && size.height === detectorHeight && detectorImage) return;
    detectorWidth = size.width;
    detectorHeight = size.height;
    backgroundMap = detectorBackground(detectorWidth, detectorHeight);
    imageCanvas.width = detectorWidth; imageCanvas.height = detectorHeight;
    detectorImage = imageContext.createImageData(detectorWidth, detectorHeight);
    samplesSerial = -1;
    signalDirty = imageDirty = true;
  }
  function resize(w, h, pixelRatio = 1) {
    width = Math.max(1, w); height = Math.max(1, h);
    ratio = Math.max(1, Math.min(2, pixelRatio));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    configureDetector();
    signalDirty = imageDirty = true;
    invalidate();
  }
  function update(dt) {
    if (disposed || isPaused || hidden) return false;
    const completed = model.advance(dt);
    lastWall = now();
    if (Number.isFinite(dt) && dt > 0) lastStep = dt;
    if (completed) signalDirty = imageDirty = true;
    updateProgress();
    return completed;
  }
  function draw() {
    if (disposed) return;
    if (lastSerial !== model.frame.serial) signalDirty = imageDirty = true;
    if (signalDirty) {
      configureDetector();
      cachedSignal = integrateFrame(model.frame, model.sources, detectorWidth, detectorHeight, workspace);
      signalDirty = false;
    }
    if (imageDirty) {
      if (model.noise > 0 && samplesSerial !== model.frame.serial) {
        samples = detectorSamples(cachedSignal.length, (model.seed ^ Math.imul(model.frame.serial + 1, 0x9e3779b1)) >>> 0, sampleStorage);
        samplesSerial = model.frame.serial;
      }
      if (!detectorImage) detectorImage = imageContext.createImageData(detectorWidth, detectorHeight);
      developFrame(cachedSignal, samples, detectorWidth, detectorHeight, model.noise,
        backgroundMap, detectorImage.data, frameGain(model.frame.duration));
      imageContext.putImageData(detectorImage, 0, 0);
      imageDirty = false;
      lastSerial = model.frame.serial;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.imageSmoothingEnabled = true;
    context.drawImage(imageCanvas, 0, 0, width, height);
    // Detector noise never touches the crisp reticle.
    context.strokeStyle = 'rgba(166,175,255,.40)';
    context.lineWidth = 1;
    context.beginPath();
    const cx = width / 2, cy = height / 2, inset = Math.max(30, Math.min(width, height) * 0.105);
    const canvasTop = canvas.getBoundingClientRect?.().top ?? 0;
    const controlsTop = controls.getBoundingClientRect?.().top;
    const top = Math.max(inset, Math.min(108, height * 0.18));
    const bottom = Number.isFinite(controlsTop) && controlsTop > canvasTop ?
      Math.min(height - inset, controlsTop - canvasTop - 16) : height - inset;
    for (const [x, y, sx, sy] of [
      [inset, top, 1, 1], [width - inset, top, -1, 1],
      ...(bottom > top + 40 ? [[inset, bottom, 1, -1], [width - inset, bottom, -1, -1]] : []),
    ]) {
      context.moveTo(x, y + sy * 16); context.lineTo(x, y); context.lineTo(x + sx * 16, y);
    }
    context.moveTo(cx - 18, cy); context.lineTo(cx - 6, cy);
    context.moveTo(cx + 6, cy); context.lineTo(cx + 18, cy);
    context.moveTo(cx, cy - 18); context.lineTo(cx, cy - 6);
    context.moveTo(cx, cy + 6); context.lineTo(cx, cy + 18);
    context.stroke();
    updateProgress();
  }
  function setPaused(value) {
    const next = Boolean(value);
    if (next === isPaused) return;
    isPaused = next;
    lastWall = now();
    if (!isPaused) recordInput(lastWall);
    updateProgress();
  }
  function snapshot() {
    const result = model.snapshot();
    result.camera = { x: manual.x + filteredTilt.x, y: manual.y + filteredTilt.y };
    return result;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stopTilt();
    ownAbort.abort();
    if (pointer && canvas.hasPointerCapture?.(pointer.id)) canvas.releasePointerCapture(pointer.id);
    pointer = null;
    root.remove();
    imageCanvas.width = imageCanvas.height = 1;
    cachedSignal = samples = backgroundMap = detectorImage = null;
    workspace.signal = sampleStorage.shot = sampleStorage.read = null;
    canvas.style.touchAction = previousTouchAction;
    if (previousTabindex === null) canvas.removeAttribute('tabindex');
    else canvas.setAttribute('tabindex', previousTabindex);
    if (previousLabel === null) canvas.removeAttribute('aria-label');
    else canvas.setAttribute('aria-label', previousLabel);
  }
  signal?.addEventListener('abort', dispose, { once: true, signal: ownAbort.signal });
  if (signal?.aborted) dispose();
  updateProgress();
  return { resize, update, draw, snapshot, dispose, setPaused, escape: () => false };
}
