interface Point {
  x: number;
  y: number;
}
interface TimedPoint extends Point {
  time: number;
}
interface Source extends Point {
  id: number;
  kind: 'star' | 'satellite';
  vx: number;
  vy: number;
  flux: number;
  modulation: number;
  phase: number;
  period: number;
}
export interface Frame {
  serial: number;
  seed: number;
  start: number;
  end: number;
  duration: number;
  path: TimedPoint[];
}
export interface ExposureState {
  seed: number;
  exposure: number;
  noise: number;
  time: number;
  camera: Point;
  serial: number;
  activeDuration: number;
  start: number;
  path: TimedPoint[];
  frame: Frame;
  queue: TimedPoint[];
}
interface PsfTable {
  radius: number;
  count: number;
  kernels: Float64Array[];
}
interface Kernel {
  x: Int32Array;
  y: Int32Array;
  offset: Int32Array;
  value: Float32Array;
}
interface Track {
  path: TimedPoint[];
  distance: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  phases: Map<number, Kernel>;
  storage?:
    | { dense: Float64Array; sparse?: never }
    | { dense?: never; sparse: Map<number, number> };
  touched?: number[];
}
interface BackgroundProfile {
  photons: Float32Array;
  root: Float32Array;
  paletteBase: Uint16Array;
  clean: Uint32Array;
}
export interface Workspace {
  signal?: Float32Array | null;
  minStarFlux?: number;
}
export interface Samples {
  shot: Float32Array;
  read: Float32Array;
}
export type SampleStorage = { [key in keyof Samples]?: Float32Array | null };

// Detector-independent, deterministic exposure clock. All times are active seconds.
export const FIELD = { width: 2400, height: 1800 };
export const DEFAULT_EXPOSURE = 0.65;
export const DEFAULT_NOISE = 0.36;

export function detectorDimensions(
  width: number,
  height: number,
  duration: number,
) {
  const nativeScale = Math.min(1, 1000 / width, 760 / height);
  // Keep the default image fine-grained; very fast shutters trade detector
  // sampling density, not captures or motion history, for a refresh-sized cost.
  const budget = duration < 1 / 30 ? 320000 : 760000;
  const scale = Math.min(nativeScale, Math.sqrt(budget / (width * height)));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    faintThreshold: scale < nativeScale ? 80 : 0,
  };
}

export function random(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let n = value;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSources(seed = 631): Source[] {
  const rng = random(seed);
  const stars = Array.from({ length: 1900 }, (_, id): Source => ({
    id,
    kind: 'star',
    x: (rng() - 0.5) * FIELD.width,
    y: (rng() - 0.5) * FIELD.height,
    vx: 0,
    vy: 0,
    flux: 35 + rng() ** 3 * 850,
    modulation: 0,
    phase: 0,
    period: 1,
  }));
  const satellites = [
    // x, y, vx, vy, flux, modulation, phase, period
    [-225, -120, 66, 24, 2880, 0.4, 1.2, 19],
    [195, 96, -49, 36, 135, 0.94, -0.9, 13],
    [40, 205, 32, -72, 516, 0.8, 0.2, 23],
    [-360, 180, 91, -12, 270, 0.9, 3.1, 17],
  ].map(([x, y, vx, vy, flux, modulation, phase, period]) => ({
    x,
    y,
    vx,
    vy,
    flux,
    modulation,
    phase,
    period,
  }));
  // A seeded angular distribution keeps new sources entering the detector;
  // nothing respawns at a shutter boundary or gains a visibility floor.
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column < 8; column++) {
      const angle = rng() * Math.PI * 2,
        speed = 30 + rng() * 70;
      satellites.push({
        x: ((column + 0.2 + rng() * 0.6) * FIELD.width) / 8 - FIELD.width / 2,
        y: ((row + 0.2 + rng() * 0.6) * FIELD.height) / 6 - FIELD.height / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        flux: 60 + rng() ** 3 * 1400,
        modulation: 0.85 + rng() * 0.12,
        phase: rng() * Math.PI * 2,
        period: 11 + rng() * 24,
      });
    }
  }
  return stars.concat(
    satellites.map((source, id): Source => ({
      ...source,
      id: stars.length + id,
      kind: 'satellite',
    })),
  );
}

export function wrap(value: number, period: number) {
  return ((((value + period / 2) % period) + period) % period) - period / 2;
}

export function sourcePosition(source: Source, time: number, camera: Point) {
  return {
    x: wrap(source.x + source.vx * time - camera.x, FIELD.width),
    y: wrap(source.y + source.vy * time - camera.y, FIELD.height),
  };
}

export function sourceFlux(source: Source, time: number) {
  return (
    source.flux *
    (1 +
      source.modulation *
        Math.sin((time * Math.PI * 2) / source.period + source.phase))
  );
}

const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(high, n));
const cameraCopy = ({ x, y }: Point) => ({ x, y });

function finite(value: unknown): value is number {
  return Number.isFinite(value);
}

export class ExposureModel {
  declare seed: number;
  declare sources: Source[];
  declare exposure: number;
  declare noise: number;
  declare time: number;
  declare camera: Point;
  declare serial: number;
  declare queue: TimedPoint[];
  declare activeDuration: number;
  declare start: number;
  declare path: TimedPoint[];
  declare frame: Frame;
  constructor(state: Partial<ExposureState> = {}) {
    state = state && typeof state === 'object' ? state : {};
    this.seed = finite(state.seed) ? state.seed >>> 0 : 631;
    this.sources = makeSources(this.seed);
    this.exposure = DEFAULT_EXPOSURE;
    this.noise = DEFAULT_NOISE;
    this.setExposure(state.exposure);
    this.setNoise(state.noise);
    this.time = finite(state.time) ? state.time : 0;
    this.camera = {
      x: finite(state.camera?.x) ? state.camera.x : 0,
      y: finite(state.camera?.y) ? state.camera.y : 0,
    };
    this.serial = finite(state.serial) ? state.serial : 0;
    this.queue = Array.isArray(state.queue)
      ? state.queue.filter(validPoint).map((point) => ({ ...point }))
      : [];
    this.activeDuration = this.exposure;
    this.start = this.time;
    this.path = [{ time: this.time, ...this.camera }];
    // An already-completed opening exposure, not a live preview.
    this.frame = {
      serial: this.serial,
      seed: this.seed,
      start: this.time - this.exposure,
      end: this.time,
      duration: this.exposure,
      path: [
        { time: this.time - this.exposure, ...this.camera },
        { time: this.time, ...this.camera },
      ],
    };
    if (validFrame(state.frame)) this.frame = copyFrame(state.frame);
    if (
      finite(state.activeDuration) &&
      finite(state.start) &&
      Array.isArray(state.path) &&
      state.path.length &&
      state.start <= this.time &&
      this.time - state.start < state.activeDuration &&
      state.activeDuration >= 0.01
    ) {
      this.activeDuration = clamp(state.activeDuration, 0.01, 4);
      this.start = state.start;
      this.path = state.path.filter(validPoint).map((point) => ({ ...point }));
      if (!this.path.length) this.path = [{ time: this.time, ...this.camera }];
    }
  }

  setExposure(seconds?: number) {
    if (finite(seconds)) this.exposure = clamp(seconds, 0.01, 4);
  }

  setNoise(value?: number) {
    if (finite(value)) this.noise = clamp(value, 0, 1);
  }

  recordCamera(x: number, y: number, time = this.time) {
    if (![x, y, time].every(Number.isFinite)) return;
    const previous = this.queue.at(-1);
    this.queue.push({
      time: Math.max(this.time, previous?.time ?? this.time, time),
      x,
      y,
    });
    this.camera = { x, y };
  }

  advance(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    const remaining = this.start + this.activeDuration - this.time;
    // Never drop captures. Very short shutters slow simulation to one per refresh.
    let budget = dt >= this.activeDuration ? remaining : dt;
    let completed = false;
    while (budget > 1e-10) {
      const end = Math.min(
        this.time + budget,
        this.start + this.activeDuration,
      );
      this.appendUntil(end);
      budget -= end - this.time;
      this.time = end;
      if (this.time >= this.start + this.activeDuration - 1e-10) {
        this.frame = {
          serial: ++this.serial,
          seed: this.seed,
          start: this.start,
          end: this.time,
          duration: this.activeDuration,
          path: this.path.map((point) => ({ ...point })),
        };
        const camera = this.lastPoint;
        this.start = this.time;
        this.activeDuration = this.exposure;
        this.path = [{ time: this.time, x: camera.x, y: camera.y }];
        completed = true;
        // A pending shorter shutter also cannot make us skip a frame.
        budget = Math.min(budget, Math.max(0, this.activeDuration - 1e-9));
      }
    }
    return completed;
  }

  private get lastPoint() {
    const point = this.path.at(-1);
    if (!point) throw new Error('Empty exposure path');
    return point;
  }

  appendUntil(end: number) {
    while (this.queue.length && this.queue[0].time <= end) {
      const point = this.queue[0];
      this.queue.shift();
      this.path.push({
        ...point,
        time: Math.max(this.lastPoint.time, point.time),
      });
    }
    const last = this.lastPoint;
    const next = this.queue[0];
    if (next && next.time > last.time) {
      const fraction = clamp((end - last.time) / (next.time - last.time), 0, 1);
      this.path.push({
        time: end,
        x: last.x + (next.x - last.x) * fraction,
        y: last.y + (next.y - last.y) * fraction,
      });
    } else if (end > last.time) {
      this.path.push({ time: end, x: last.x, y: last.y });
    }
    // Bound stationary histories, preserving every turn/reversal.
    while (this.path.length >= 3) {
      const n = this.path.length;
      const a = this.path[n - 3],
        b = this.path[n - 2],
        c = this.path[n - 1];
      if (a.x !== b.x || b.x !== c.x || a.y !== b.y || b.y !== c.y) break;
      this.path.splice(-2, 1);
    }
  }

  get progress() {
    return clamp((this.time - this.start) / this.activeDuration, 0, 1);
  }

  snapshot(): ExposureState {
    return {
      seed: this.seed,
      exposure: this.exposure,
      noise: this.noise,
      time: this.time,
      camera: cameraCopy(this.camera),
      serial: this.serial,
      activeDuration: this.activeDuration,
      start: this.start,
      path: this.path.map((point) => ({ ...point })),
      frame: copyFrame(this.frame),
      queue: this.queue.map((point) => ({ ...point })),
    };
  }
}

function validPoint(point: TimedPoint) {
  return point && [point.time, point.x, point.y].every(Number.isFinite);
}

function validFrame(frame?: Frame): frame is Frame {
  if (!frame) return false;
  return (
    [frame.serial, frame.seed, frame.start, frame.end, frame.duration].every(
      Number.isFinite,
    ) &&
    frame.duration > 0 &&
    Array.isArray(frame.path) &&
    frame.path.length >= 2 &&
    frame.path.every(validPoint)
  );
}

function copyFrame(frame: Frame) {
  return { ...frame, path: frame.path.map((point) => ({ ...point })) };
}

function evictOldest<K, V>(cache: Map<K, V>) {
  const first = cache.keys().next();
  if (!first.done) cache.delete(first.value);
}

const psfTables = new Map<number, PsfTable>();
// Quarter-detector-pixel positioning bounds the cache at 16 common kernels.
// The PSF itself is still sampled at 1/64 pixel for every source's trajectory.
const SOURCE_PHASES = 4;
function psfTable(scale: number) {
  const sigma = Math.max(0.58, 0.8 * scale);
  const cached = psfTables.get(sigma);
  if (cached) return cached;
  const radius = Math.ceil(sigma * 3),
    count = radius * 2 + 2;
  const kernels = Array.from({ length: 64 }, (_, phase) => {
    const kernel = new Float64Array(count);
    let total = 0;
    for (let k = 0; k < count; k++) {
      kernel[k] = Math.exp(
        -((k - radius - phase / 64) ** 2) / (2 * sigma * sigma),
      );
      total += kernel[k];
    }
    for (let k = 0; k < count; k++) kernel[k] /= total;
    return kernel;
  });
  const table = { radius, count, kernels };
  if (psfTables.size >= 4) evictOldest(psfTables);
  psfTables.set(sigma, table);
  return table;
}

function trajectory(
  frame: Frame,
  vx: number,
  vy: number,
  scale: number,
  radius: number,
): Track {
  const origin = frame.path[0];
  const path = frame.path.map((point) => ({
    time: point.time,
    x: (vx * (point.time - frame.start) - point.x + origin.x) * scale,
    y: (vy * (point.time - frame.start) - point.y + origin.y) * scale,
  }));
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity,
    distance = 0;
  for (let i = 0; i < path.length; i++) {
    const point = path[i];
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
    if (i)
      distance += Math.hypot(point.x - path[i - 1].x, point.y - path[i - 1].y);
  }
  return {
    path,
    distance,
    left: Math.floor(left) - radius - 1,
    right: Math.ceil(right) + radius + 2,
    top: Math.floor(top) - radius - 1,
    bottom: Math.ceil(bottom) + radius + 2,
    phases: new Map<number, Kernel>(),
  };
}

// Integrate one sparse path kernel for each *identical* velocity and source
// subpixel phase. Stars share their camera trajectory; spacecraft do not borrow
// it unless their angular velocity is exactly the same. Turns are never merged.
function pathKernel(
  track: Track,
  phaseX: number,
  phaseY: number,
  psf: PsfTable,
  detectorWidth: number,
) {
  const key = phaseX + phaseY * SOURCE_PHASES;
  const cached = track.phases.get(key);
  if (cached) return cached;
  const stride = track.right - track.left + 1,
    rows = track.bottom - track.top + 1;
  const { dense, sparse } = (track.storage ??=
    stride * rows <= 1000000
      ? { dense: new Float64Array(stride * rows) }
      : { sparse: new Map<number, number>() });
  const touched = (track.touched ||= []);
  touched.length = 0;
  const { count, radius, kernels } = psf;
  for (let segment = 1; segment < track.path.length; segment++) {
    const a = track.path[segment - 1],
      b = track.path[segment],
      duration = b.time - a.time;
    if (duration <= 0) continue;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.65));
    const weight = duration / steps;
    for (let step = 0; step < steps; step++) {
      const u = (step + 0.5) / steps;
      const qx = Math.round((a.x + dx * u + phaseX / SOURCE_PHASES) * 64);
      const qy = Math.round((a.y + dy * u + phaseY / SOURCE_PHASES) * 64);
      const floorX = Math.floor(qx / 64),
        floorY = Math.floor(qy / 64);
      const kernelX = kernels[qx - floorX * 64],
        kernelY = kernels[qy - floorY * 64];
      const left = floorX - radius - track.left,
        top = floorY - radius - track.top;
      for (let ky = 0; ky < count; ky++) {
        let index = (top + ky) * stride + left;
        const rowWeight = weight * kernelY[ky];
        for (let kx = 0; kx < count; kx++, index++) {
          const value = rowWeight * kernelX[kx];
          if (dense) {
            if (dense[index] === 0) touched.push(index);
            dense[index] += value;
          } else {
            if (!sparse.has(index)) touched.push(index);
            sparse.set(index, (sparse.get(index) || 0) + value);
          }
        }
      }
    }
  }
  const length = touched.length;
  const x = new Int32Array(length),
    y = new Int32Array(length),
    offset = new Int32Array(length);
  const value = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const index = touched[i];
    x[i] = (index % stride) + track.left;
    y[i] = Math.floor(index / stride) + track.top;
    offset[i] = x[i] + y[i] * detectorWidth;
    value[i] = dense ? dense[index] : (sparse.get(index) ?? 0);
    if (dense) dense[index] = 0;
  }
  sparse?.clear();
  const result = { x, y, offset, value };
  track.phases.set(key, result);
  return result;
}

// All sources use the same normalized Gaussian PSF and one shared photon scale.
// The optional workspace only reuses storage; it never changes the model.
export function integrateFrame(
  frame: Frame,
  sources: Source[],
  width: number,
  height: number,
  workspace: Workspace = {},
) {
  const length = width * height;
  const signal =
    workspace.signal?.length === length
      ? workspace.signal
      : new Float32Array(length);
  workspace.signal = signal;
  signal.fill(0);
  const scale = Math.min(width, height) / 640,
    psf = psfTable(scale);
  const groups = new Map<string, Track>();
  const origin = frame.path[0];
  const periodX = FIELD.width * scale,
    periodY = FIELD.height * scale;
  const middle = (frame.start + frame.end) / 2;
  for (const source of sources) {
    const key = `${source.vx},${source.vy}`;
    let track = groups.get(key);
    if (!track) {
      track = trajectory(frame, source.vx, source.vy, scale, psf.radius);
      groups.set(key, track);
    }
    // Under heavy smear reduce only faint stars, never spacecraft, first.
    // No source gets a visibility floor or a different brightness rule.
    const faintThreshold = Math.max(
      workspace.minStarFlux || 0,
      track.distance > 180 ? 80 : 0,
    );
    if (source.kind === 'star' && source.flux < faintThreshold) continue;
    const x =
      width / 2 + (source.x + source.vx * frame.start - origin.x) * scale;
    const y =
      height / 2 + (source.y + source.vy * frame.start - origin.y) * scale;
    const firstX = Math.ceil((-x - track.right) / periodX);
    const lastX = Math.floor((width - 1 - x - track.left) / periodX);
    const firstY = Math.ceil((-y - track.bottom) / periodY);
    const lastY = Math.floor((height - 1 - y - track.top) / periodY);
    if (firstX > lastX || firstY > lastY) continue;
    const flux = sourceFlux(source, middle);
    if (flux <= 0) continue;
    // Draw every visible periodic copy: wide/short and tall/narrow detectors
    // must not expose the nominal field tile's border.
    for (let copyY = firstY; copyY <= lastY; copyY++) {
      for (let copyX = firstX; copyX <= lastX; copyX++) {
        const qx = Math.round((x + copyX * periodX) * SOURCE_PHASES);
        const qy = Math.round((y + copyY * periodY) * SOURCE_PHASES);
        const floorX = Math.floor(qx / SOURCE_PHASES),
          floorY = Math.floor(qy / SOURCE_PHASES);
        const kernel = pathKernel(
          track,
          qx - floorX * SOURCE_PHASES,
          qy - floorY * SOURCE_PHASES,
          psf,
          width,
        );
        if (
          floorX + track.left >= 0 &&
          floorX + track.right < width &&
          floorY + track.top >= 0 &&
          floorY + track.bottom < height
        ) {
          const anchor = floorY * width + floorX;
          for (let i = 0; i < kernel.value.length; i++) {
            signal[anchor + kernel.offset[i]] += flux * kernel.value[i];
          }
        } else {
          for (let i = 0; i < kernel.value.length; i++) {
            const py = floorY + kernel.y[i];
            if (py < 0 || py >= height) continue;
            const px = floorX + kernel.x[i];
            if (px >= 0 && px < width)
              signal[py * width + px] += flux * kernel.value[i];
          }
        }
      }
    }
  }
  return signal;
}

// Fixed per-capture detector samples. Slider changes rescale, never reroll, grain.
// A symmetric inverse-CDF table gives independent approximately normal samples
// without evaluating log/sin/cos for every detector pixel on every shutter.
const NORMAL = Float32Array.from({ length: 4096 }, (_, i) => {
  const x = 2 * ((i + 0.5) / 4096) - 1;
  const logarithm = Math.log(1 - x * x);
  const a = 2 / (Math.PI * 0.147) + logarithm / 2;
  return (
    Math.SQRT2 *
    Math.sign(x) *
    Math.sqrt(Math.sqrt(a * a - logarithm / 0.147) - a)
  );
});

export function detectorSamples(
  length: number,
  seed: number,
  storage: SampleStorage = {},
): Samples {
  const shot =
    storage.shot?.length === length ? storage.shot : new Float32Array(length);
  const read =
    storage.read?.length === length ? storage.read : new Float32Array(length);
  const samples = Object.assign(storage, { shot, read });
  let state = seed | 0;
  for (let i = 0; i < length; i++) {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    bits = (bits ^ (bits >>> 14)) >>> 0;
    shot[i] = NORMAL[bits & 4095];
    read[i] = NORMAL[(bits >>> 12) & 4095];
  }
  return samples;
}

const backgroundProfiles = new WeakMap<Float32Array, BackgroundProfile>();
const PALETTE_WIDTH = 768;
// Color depends only on radial background and developed luminance. Quantizing
// the very subtle falloff to 64 levels is below an 8-bit color step, and lets
// the hot detector loop write one packed RGBA value instead of three clamps.
const detectorPalette = Uint32Array.from(
  { length: 64 * PALETTE_WIDTH },
  (_, i) => {
    const falloff = Math.floor(i / PALETTE_WIDTH) / 63,
      light = (i % PALETTE_WIDTH) - 256;
    const r = Math.max(0, Math.min(255, Math.round(11 + falloff * 9 + light)));
    const g = Math.max(0, Math.min(255, Math.round(13 + falloff * 9 + light)));
    const b = Math.max(0, Math.min(255, Math.round(27 + falloff * 16 + light)));
    return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  },
);
function backgroundProfile(map: Float32Array) {
  const cached = backgroundProfiles.get(map);
  if (cached) return cached;
  const length = map.length;
  const photons = new Float32Array(length),
    root = new Float32Array(length);
  const paletteBase = new Uint16Array(length),
    clean = new Uint32Array(length);
  for (let i = 0; i < length; i++) {
    photons[i] = 0.9 + map[i] * 1.3;
    root[i] = Math.sqrt(photons[i]);
    paletteBase[i] = Math.round(map[i] * 63) * PALETTE_WIDTH;
    clean[i] = detectorPalette[paletteBase[i] + 256];
  }
  const profile = { photons, root, paletteBase, clean };
  backgroundProfiles.set(map, profile);
  return profile;
}

export function detectorBackground(width: number, height: number) {
  return Float32Array.from({ length: width * height }, (_, i) => {
    const x = (i % width) / width - 0.5,
      y = Math.floor(i / width) / height - 0.5;
    return Math.max(0, 1 - Math.hypot(x * 1.1, y) * 1.5);
  });
}

const TONE = Float32Array.from(
  { length: 32768 },
  (_, i) => 220 * (1 - Math.exp(-i / (64 * 24))),
);
const defaultBackgrounds = new Map<string, Float32Array>();
function defaultBackground(width: number, height: number) {
  const key = `${width},${height}`;
  const cached = defaultBackgrounds.get(key);
  if (cached) return cached;
  const result = detectorBackground(width, height);
  if (defaultBackgrounds.size >= 2) evictOldest(defaultBackgrounds);
  defaultBackgrounds.set(key, result);
  return result;
}
const LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;
const pixelViews = new WeakMap<Uint8ClampedArray, Uint32Array>();

// One gain for the entire frame, including photon/read noise, not per-source
// boosts. Short shutters retain useful point-source contrast without changing
// their optical profile or the time-integrated photon signal.
export function frameGain(duration: number) {
  return Math.max(1, Math.sqrt(DEFAULT_EXPOSURE / Math.max(0.01, duration)));
}

export function developFrame(
  signal: Float32Array,
  samples: Samples | null,
  width: number,
  height: number,
  noise: number,
  backgroundMap = defaultBackground(width, height),
  target?: Uint8ClampedArray,
  gain = 1,
) {
  const pixels =
    target?.length === width * height * 4
      ? target
      : new Uint8ClampedArray(width * height * 4);
  let words = pixelViews.get(pixels);
  if (!words && LITTLE_ENDIAN && pixels.byteOffset % 4 === 0) {
    words = new Uint32Array(
      pixels.buffer,
      pixels.byteOffset,
      pixels.length / 4,
    );
    pixelViews.set(pixels, words);
  }
  // Only unaligned buffers or big-endian platforms need individual channels.
  function writeChannels(i: number, light: number) {
    const red = Math.fround(11 + backgroundMap[i] * 9);
    pixels[i * 4] = red + light;
    pixels[i * 4 + 1] = red + 2 + light;
    pixels[i * 4 + 2] = Math.fround(27 + backgroundMap[i] * 16) + light;
    pixels[i * 4 + 3] = 255;
  }
  const profile = backgroundProfile(backgroundMap);
  const strength = noise * 0.7,
    readStrength = strength * 1.35;
  const { photons: basePhotons, root, paletteBase } = profile;
  if (noise === 0) {
    if (words) words.set(profile.clean);
    for (let i = 0; i < signal.length; i++) {
      if (words && signal[i] === 0) continue;
      const tone = Math.round(signal[i] * gain * 64);
      const light = TONE[tone <= 0 ? 0 : tone >= 32767 ? 32767 : tone];
      if (words) {
        words[i] = detectorPalette[paletteBase[i] + Math.round(light) + 256];
      } else writeChannels(i, light);
    }
    return pixels;
  }
  if (!samples) throw new Error('Detector noise requires samples');
  for (let i = 0; i < signal.length; i++) {
    const source = signal[i],
      background = basePhotons[i],
      photons = source + background;
    const deviation =
      strength *
        (source === 0 ? root[i] : Math.sqrt(photons)) *
        samples.shot[i] +
      readStrength * samples.read[i];
    const measured = Math.max(0, photons + deviation);
    const tone = Math.round((measured - background) * gain * 64);
    const light = TONE[tone <= 0 ? 0 : tone >= 32767 ? 32767 : tone];
    const grain = (measured - photons) * 1.1;
    const luminance = light + grain;
    if (words) {
      const level = Math.round(luminance) + 256;
      words[i] =
        detectorPalette[
          paletteBase[i] +
            (level < 0 ? 0 : level >= PALETTE_WIDTH ? PALETTE_WIDTH - 1 : level)
        ];
    } else writeChannels(i, luminance);
  }
  return pixels;
}
