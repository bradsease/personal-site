import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ExposureModel,
  makeSources,
  sourcePosition,
  sourceFlux,
  integrateFrame,
  detectorSamples,
  developFrame,
  detectorBackground,
  detectorDimensions,
  frameGain,
} from '../../bradsease/index/public/js/scenes/telescope/model.js';

const close = (a, b, tolerance = 1e-7) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const point = {
  id: 1,
  kind: 'star',
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  flux: 80,
  modulation: 0,
  phase: 0,
  period: 1,
};
const frame = (
  start,
  end,
  path = [
    { time: start, x: 0, y: 0 },
    { time: end, x: 0, y: 0 },
  ],
) => ({ start, end, duration: end - start, path, seed: 1, serial: 1 });
const sum = (values) => values.reduce((a, b) => a + b, 0);
const variance = (values) => {
  const mean = sum(values) / values.length;
  return sum(values.map((value) => (value - mean) ** 2)) / values.length;
};

test('seeded field is reproducible; spacecraft have independent velocities and gradual light curves', () => {
  assert.deepEqual(makeSources(631), makeSources(631));
  assert.notDeepEqual(makeSources(631)[0], makeSources(632)[0]);
  const satellites = makeSources().filter((item) => item.kind === 'satellite');
  assert.equal(
    new Set(satellites.map((item) => `${item.vx},${item.vy}`)).size,
    satellites.length,
  );
  assert.ok(sourceFlux(satellites[0], 0) > 10 * sourceFlux(satellites[1], 0));
  for (const item of satellites) {
    assert.ok(Math.abs(sourceFlux(item, 1) - sourceFlux(item, 1.001)) < 1);
    assert.ok(sourceFlux(item, 0) !== sourceFlux(item, 5));
  }
});

test('held image changes only on shutter closure; 250 ms is four consecutive images per active second', () => {
  const model = new ExposureModel({ exposure: 0.25 });
  const first = model.frame;
  assert.equal(model.advance(0.125), false);
  assert.equal(model.frame, first);
  close(model.progress, 0.5);
  model.advance(0.125);
  assert.notEqual(model.frame, first);
  assert.equal(model.frame.start, 0);
  close(model.frame.end, 0.25);
  for (let i = 0; i < 3; i++) {
    const last = model.frame;
    model.advance(0.25);
    close(model.frame.start, last.end);
    assert.deepEqual(model.frame.path[0], last.path.at(-1));
    const spacecraft = model.sources.find((item) => item.kind === 'satellite');
    assert.deepEqual(
      sourcePosition(spacecraft, last.end, last.path.at(-1)),
      sourcePosition(spacecraft, model.frame.start, model.frame.path[0]),
    );
  }
  assert.equal(model.serial, 4);
  close(model.time, 1);
});

test('duration changes wait for next shutter opening without gaps', () => {
  const model = new ExposureModel({ exposure: 0.25 });
  model.advance(0.1);
  model.setExposure(1);
  assert.equal(model.activeDuration, 0.25);
  close(model.progress, 0.4);
  model.advance(0.15);
  close(model.frame.duration, 0.25);
  close(model.activeDuration, 1);
  model.advance(0.5);
  close(model.progress, 0.5);
  model.advance(0.5);
  close(model.frame.duration, 1);
  close(model.frame.start, 0.25);
  close(model.frame.end, 1.25);
  const satellite = model.sources.find((item) => item.kind === 'satellite');
  close(
    (Math.hypot(satellite.vx, satellite.vy) * model.frame.duration) /
      (Math.hypot(satellite.vx, satellite.vy) * 0.25),
    4,
  );
});

test('sub-refresh exposures slow active time instead of skipping unseen segments', () => {
  const model = new ExposureModel({ exposure: 0.01 });
  let end = 0;
  for (let i = 0; i < 10; i++) {
    assert.equal(model.advance(1 / 60), true);
    close(model.frame.start, end);
    close(model.frame.duration, 0.01);
    end = model.frame.end;
  }
  close(model.time, 0.1);
  assert.equal(model.serial, 10);
  model.advance(10);
  assert.equal(model.serial, 11);
});

test('out-and-back camera history blurs stars; first fully stationary capture restores points', () => {
  const model = new ExposureModel({ exposure: 0.25 });
  model.recordCamera(0, 0, 0);
  model.recordCamera(80, 0, 0.1);
  model.recordCamera(0, 0, 0.2);
  model.advance(0.25);
  assert.ok(model.frame.path.some((item) => item.x === 80));
  const moving = integrateFrame(model.frame, [point], 128, 128);
  const stationary = integrateFrame(frame(0, 0.25), [point], 128, 128);
  assert.ok(Math.max(...moving) < Math.max(...stationary) / 3);
  close(sum(moving), sum(stationary), 0.05);
  model.advance(0.25);
  assert.ok(model.frame.path.every((item) => item.x === 0 && item.y === 0));
  const restored = integrateFrame(model.frame, [point], 128, 128);
  assert.deepEqual(restored, stationary);
});

test('camera endpoints are continuous between panning exposures', () => {
  const model = new ExposureModel({ exposure: 0.25 });
  model.recordCamera(20, 10, 0.25);
  model.advance(0.25);
  const previous = model.frame;
  model.recordCamera(40, 20, 0.5);
  model.advance(0.25);
  assert.deepEqual(model.frame.path[0], previous.path.at(-1));
  const satellite = model.sources.find((item) => item.kind === 'satellite');
  assert.deepEqual(
    sourcePosition(satellite, previous.end, previous.path.at(-1)),
    sourcePosition(satellite, model.frame.start, model.frame.path[0]),
  );
});

test('all unresolved sources use exactly the same PSF with no kind-specific visibility floor', () => {
  const star = integrateFrame(frame(0, 1), [point], 128, 128);
  const spacecraft = integrateFrame(
    frame(0, 1),
    [{ ...point, kind: 'satellite' }],
    128,
    128,
  );
  assert.deepEqual(star, spacecraft);
  const dark = integrateFrame(
    frame(0, 1),
    [{ ...point, kind: 'satellite', flux: 0 }],
    128,
    128,
  );
  assert.equal(sum(dark), 0);
  const dim = integrateFrame(
    frame(0, 1),
    [{ ...point, flux: 0.00001 }],
    128,
    128,
  );
  assert.ok(sum(dim) < 0.00002);
});

test('time-weighted PSF produces the same constant-speed streak in reverse', () => {
  const forward = frame(0, 1, [
    { time: 0, x: -90, y: -30 },
    { time: 1, x: 90, y: 30 },
  ]);
  const reverse = frame(0, 1, [
    { time: 0, x: 90, y: 30 },
    { time: 1, x: -90, y: -30 },
  ]);
  const a = integrateFrame(forward, [point], 128, 128);
  const b = integrateFrame(reverse, [point], 128, 128);
  for (let i = 0; i < a.length; i++) close(a[i], b[i], 1e-5);
  const twice = integrateFrame(frame(0, 2), [point], 128, 128);
  const once = integrateFrame(frame(0, 1), [point], 128, 128);
  close(sum(twice) / sum(once), 2);
});

test('swept-field culling preserves wrapped sources and turns outside the final camera view', () => {
  const stationary = integrateFrame(frame(0, 1), [point], 128, 128);
  const wrapped = integrateFrame(
    frame(0, 1, [
      { time: 0, x: 2400, y: -1800 },
      { time: 1, x: 2400, y: -1800 },
    ]),
    [point],
    128,
    128,
  );
  assert.deepEqual(wrapped, stationary);
  const excursion = integrateFrame(
    frame(0, 1, [
      { time: 0, x: 900, y: 0 },
      { time: 0.5, x: 0, y: 0 },
      { time: 1, x: 900, y: 0 },
    ]),
    [point],
    128,
    128,
  );
  assert.ok(sum(excursion) > 0);
  assert.ok(sum(excursion) < sum(stationary));
});

test('common path kernels never merge sources with unlike angular velocities', () => {
  const capture = frame(0, 1);
  const satellite = { ...point, kind: 'satellite', vx: 90, vy: 30 };
  const star = integrateFrame(capture, [point], 128, 128);
  const moving = integrateFrame(capture, [satellite], 128, 128);
  const both = integrateFrame(capture, [point, satellite], 128, 128);
  assert.ok(Math.max(...moving) < Math.max(...star) / 3);
  for (let i = 0; i < both.length; i++)
    close(both[i], star[i] + moving[i], 1e-5);
  close(sum(star), sum(moving), 1e-4);
});

test('wide and tall detectors include every visible periodic field copy without a border cutoff', () => {
  const wide = integrateFrame(frame(0, 1), [point], 800, 64);
  for (const x of [160, 400, 640]) assert.ok(wide[32 * 800 + x] > 1);
  const tall = integrateFrame(frame(0, 1), [point], 64, 800);
  for (const y of [40, 220, 400, 580, 760]) assert.ok(tall[y * 64 + 32] > 1);
});

test('seeded angular distribution keeps satellites in view well after the opening tracks leave', () => {
  const satellites = makeSources().filter(
    (source) => source.kind === 'satellite',
  );
  for (let time = 0; time <= 180; time += 2) {
    const visible = satellites.filter((source) => {
      const position = sourcePosition(source, time, { x: 0, y: 0 });
      return (
        Math.abs(position.x) < 450 &&
        Math.abs(position.y) < 320 &&
        sourceFlux(source, time) > 100
      );
    });
    assert.ok(
      visible.length > 0,
      `No visible satellite at ${time} active seconds`,
    );
  }
});

test('render buffers are reusable without reusing or freezing an exposure noise sample', () => {
  const workspace = {},
    noiseStorage = {};
  const signal = integrateFrame(frame(0, 1), [point], 128, 128, workspace);
  const first = signal.slice();
  assert.equal(
    integrateFrame(frame(0, 1), [point], 128, 128, workspace),
    signal,
  );
  assert.deepEqual(signal, first);
  const samples = detectorSamples(signal.length, 9, noiseStorage);
  const shot = samples.shot,
    read = samples.read,
    firstShot = shot.slice();
  assert.equal(detectorSamples(signal.length, 10, noiseStorage), samples);
  assert.equal(samples.shot, shot);
  assert.equal(samples.read, read);
  assert.notDeepEqual(samples.shot, firstShot);
  const target = new Uint8ClampedArray(signal.length * 4);
  assert.equal(
    developFrame(
      signal,
      samples,
      128,
      128,
      0.36,
      detectorBackground(128, 128),
      target,
    ),
    target,
  );
});

test('high-cadence detector budgets reduce faint counts first without dropping shutters or changing phone framing', () => {
  const normal = detectorDimensions(1000, 760, 0.65);
  const short = detectorDimensions(1000, 760, 0.01);
  assert.deepEqual(normal, { width: 1000, height: 760, faintThreshold: 0 });
  assert.deepEqual(detectorDimensions(1000, 760, 0.04), normal);
  assert.ok(short.width * short.height <= 321000);
  assert.equal(short.faintThreshold, 80);
  close(short.width / short.height, 1000 / 760, 0.005);
  assert.deepEqual(
    detectorDimensions(360, 640, 0.01),
    detectorDimensions(360, 640, 0.65),
  );
  const model = new ExposureModel({ exposure: 0.65 });
  model.setExposure(0.01);
  assert.deepEqual(detectorDimensions(1000, 760, model.frame.duration), normal);
  model.advance(0.65);
  assert.deepEqual(detectorDimensions(1000, 760, model.frame.duration), normal);
  model.advance(1 / 60);
  assert.deepEqual(detectorDimensions(1000, 760, model.frame.duration), short);
  close(model.frame.start, 0.65);
  close(model.frame.end, 0.66);
});

test('calibrated bright track stays legible at maximum noise, and short-shutter points use a shared gain', () => {
  const sources = makeSources();
  const satellite = sources.find((source) => source.kind === 'satellite');
  const capture = frame(-0.65, 0);
  const signal = integrateFrame(capture, [satellite], 320, 240);
  const samples = detectorSamples(signal.length, 123);
  const background = detectorBackground(320, 240);
  const noisy = developFrame(signal, samples, 320, 240, 1, background);
  const empty = developFrame(
    new Float32Array(signal.length),
    samples,
    320,
    240,
    1,
    background,
  );
  const core = [];
  for (let i = 0; i < signal.length; i++) {
    if (signal[i] > 8) core.push(noisy[i * 4] - empty[i * 4]);
  }
  assert.ok(core.length > 5);
  assert.ok(sum(core) / core.length > 55);
  const stars = sources.filter((source) => source.kind === 'star');
  const short = integrateFrame(frame(0, 0.01), stars, 320, 240);
  const shortImage = developFrame(
    short,
    samples,
    320,
    240,
    0,
    background,
    undefined,
    frameGain(0.01),
  );
  let visiblePixels = 0;
  for (let i = 0; i < short.length; i++)
    if (shortImage[i * 4] > 80) visiblePixels++;
  assert.ok(
    visiblePixels > 15,
    `${visiblePixels} visible short-shutter star pixels`,
  );
  assert.equal(frameGain(0.65), 1);
});

test('detector grain is independent, deterministic per exposure, and scales shot plus read noise', () => {
  const a = detectorSamples(16000, 123),
    b = detectorSamples(16000, 123),
    c = detectorSamples(16000, 124);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.shot, c.shot);
  assert.notDeepEqual(a.shot, a.read);
  const low = Array.from(a.shot, (value, i) => value + 1.35 * a.read[i]);
  const high = Array.from(
    a.shot,
    (value, i) => Math.sqrt(101) * value + 1.35 * a.read[i],
  );
  assert.ok(variance(high) > variance(low) * 20);
  const signal = new Float32Array(16000);
  signal[8000] = 80;
  const clean = developFrame(signal, a, 160, 100, 0);
  assert.deepEqual(clean, developFrame(signal, c, 160, 100, 0));
  const noisy = developFrame(signal, a, 160, 100, 0.36);
  assert.notDeepEqual(clean, noisy);
  assert.deepEqual(noisy, developFrame(signal, b, 160, 100, 0.36));
  assert.deepEqual(noisy, developFrame(signal, a, 160, 100, 0.36));
});

test('plain-value snapshot preserves held frame, pending shutter, grain seed, and motion history', () => {
  const original = new ExposureModel({ exposure: 0.65, noise: 0.47 });
  original.recordCamera(30, 20, 0.1);
  original.recordCamera(0, 0, 0.3);
  original.advance(0.2);
  original.setExposure(1.2);
  const copy = new ExposureModel(
    JSON.parse(JSON.stringify(original.snapshot())),
  );
  assert.deepEqual(copy.snapshot(), original.snapshot());
  original.advance(0.45);
  copy.advance(0.45);
  assert.deepEqual(copy.snapshot(), original.snapshot());
});

test('a long diagonal exposure preserves total flux with sparse kernel storage', () => {
  const path = [
    { time: 0, x: -260, y: -260 },
    { time: 1, x: 260, y: 260 },
  ];
  // At two pixels per unit the track bounds exceed a million pixels.
  const signal = integrateFrame(frame(0, 1, path), [point], 1280, 1280);
  close(sum(signal), point.flux, 1e-4);
});

test('clean development needs no samples and noisy development requires them', () => {
  const signal = new Float32Array(4);
  assert.equal(developFrame(signal, null, 2, 2, 0).length, 16);
  assert.throws(
    () => developFrame(signal, null, 2, 2, 0.36),
    /requires samples/,
  );
});
