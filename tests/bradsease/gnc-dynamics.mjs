import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The deployed files are native browser ES modules; importing a data URL keeps
// these tests independent of a repository-wide Node package configuration.
const source = await readFile(new URL('../../bradsease/index/public/js/scenes/gnc/dynamics.js', import.meta.url), 'utf8');
const D = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const identity = [0, 0, 0, 1];
const near = (a, b, epsilon = 1e-9) => assert.ok(Math.abs(a - b) < epsilon, `${a} ≉ ${b}`);
const make = (extra = {}) => D.createModel({ attitude: identity, omega: [0, 0, 0], ...extra });
const run = (model, target, seconds) => {
  for (let i = 0; i < Math.round(seconds / D.STEP); i++) D.integrate(model, target);
  return model;
};

test('pointing attitudes constrain boresight and roll with a unit quaternion', () => {
  for (const target of D.TARGETS) {
    near(D.length(target.attitude), 1);
    D.rotate(target.attitude, [0, 0, 1]).forEach((value, i) => near(value, target.direction[i]));
    const y = D.rotate(target.attitude, [0, 1, 0]);
    const projection = target.reference.map((value, i) => value - D.dot(target.reference, target.direction) * target.direction[i]);
    near(D.dot(y, D.normalize(projection)), 1);
  }
  for (const direction of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, -1, 0]]) {
    const q = D.pointingAttitude(direction, [0, 1, 0]);
    near(D.length(q), 1);
    D.rotate(q, [0, 0, 1]).forEach((value, i) => near(value, direction[i]));
  }
  assert.throws(() => D.pointingAttitude([0, 0, 0], [0, 1, 0]), RangeError);
});

test('all three axes capture, including a roll-only command with unchanged pointing', () => {
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const target = D.axisAngle(axis, 1.1);
    const model = run(make(), target, 16);
    assert.ok(D.length(D.rotationError(model.attitude, target)) < 0.001);
    assert.equal(model.locked, true);
    if (axis[2]) {
      const pointing = D.rotate(model.attitude, [0, 0, 1]);
      near(pointing[0], 0);
      near(pointing[1], 0);
      near(pointing[2], 1);
      assert.ok(Math.abs(model.attitude[2]) > 0.5, 'roll actually changed');
    }
  }
});

test('error uses shortest quaternion rotation and ignores quaternion sign', () => {
  const q = D.axisAngle([0, 0, 1], 350 * Math.PI / 180);
  near(D.rotationError(identity, q)[2], -10 * Math.PI / 180);
  const a = D.rotationError(identity, q);
  const b = D.rotationError(identity, q.map(value => -value));
  a.forEach((value, i) => near(value, b[i]));
  const model = make();
  D.integrate(model, q);
  assert.ok(model.omega[2] < 0);
});

test('high gain low damping overshoots; damping produces a clean capture', () => {
  const target = D.axisAngle([0, 0, 1], 0.8);
  function trial(damping) {
    const model = make({ gain: 85, damping });
    let minimum = Infinity;
    for (let i = 0; i < 12 / D.STEP; i++) {
      D.integrate(model, target);
      minimum = Math.min(minimum, D.rotationError(model.attitude, target)[2]);
    }
    return { minimum, model };
  }
  const low = trial(0), high = trial(75);
  assert.ok(low.minimum < -0.3, 'visible overshoot at low damping');
  assert.ok(high.minimum > -0.005, 'high damping avoids overshoot');
  assert.ok(D.length(D.rotationError(high.model.attitude, target)) < 0.001);
  assert.equal(high.model.locked, true);
});

test('lock requires a continuous dwell at low 3D error and low relative rate', () => {
  const model = make();
  const steps = Math.round(D.LIMITS.dwell / D.STEP);
  for (let i = 0; i < steps - 1; i++) D.integrate(model, identity);
  assert.equal(model.locked, false);
  D.integrate(model, identity);
  assert.equal(model.locked, true);
  model.omega = [0, 0.2, 0];
  D.integrate(model, identity);
  assert.equal(model.locked, false);
  assert.equal(model.dwell, 0);
});

test('apparent screen alignment cannot lock with residual 3D roll or pitch', () => {
  const model = make({ attitude: D.axisAngle([0, 0, 1], 0.3) });
  // Roll preserves the projected instrument direction exactly.
  const pointing = D.rotate(model.attitude, [0, 0, 1]);
  pointing.forEach((value, i) => near(value, [0, 0, 1][i]));
  D.integrate(model, identity);
  assert.equal(model.locked, false);
  assert.equal(model.dwell, 0);
  const pitch = make({ attitude: D.axisAngle([1, 0, 0], Math.PI) });
  D.integrate(pitch, identity);
  assert.equal(pitch.locked, false, 'opposite depth direction is not a lock');
});

test('relative angular rate is compared in the body frame', () => {
  const target = D.axisAngle([0, 0, 1], Math.PI / 2);
  const worldRate = [0.1, 0, 0];
  const bodyRate = D.rotate(D.conjugate(target), worldRate);
  const model = make({ attitude: target, omega: bodyRate });
  const result = D.integrate(model, target, worldRate);
  assert.ok(D.length(result.torque) < 1e-9, 'matched relative rate creates no damping torque');
  const mismatched = make({ attitude: target, omega: worldRate });
  assert.ok(D.length(D.integrate(mismatched, target, worldRate).torque) > 0.1);
});

test('quaternions, rates and torques remain bounded at all slider extremes', () => {
  for (const gain of [0, 100]) for (const damping of [0, 100]) {
    const model = make({ gain, damping });
    for (let i = 0; i < 18000; i++) {
      const target = D.TARGETS[Math.floor(i / 720) % 3].attitude;
      const result = D.integrate(model, target);
      near(D.length(model.attitude), 1, 1e-12);
      assert.ok(D.length(model.omega) <= D.LIMITS.rate + 1e-12);
      assert.ok(D.length(result.torque) <= D.LIMITS.torque + 1e-12);
      assert.ok(model.attitude.every(Number.isFinite));
    }
  }
});

test('fixed-step advancement is deterministic across display cadences', () => {
  const a = make(), b = make();
  for (let i = 0; i < 600; i++) D.advance(a, 1 / 60);
  for (let i = 0; i < 300; i++) D.advance(b, 1 / 30);
  a.attitude.forEach((value, i) => near(value, b.attitude[i], 1e-12));
  a.omega.forEach((value, i) => near(value, b.omega[i], 1e-12));
  near(a.time, b.time, 1e-12);
  assert.equal(a.target, b.target);
});

test('target buttons restart six-second dwell and automatic sequence', () => {
  const model = make();
  for (let i = 0; i < 5 * 60; i++) D.advance(model, 1 / 60);
  assert.equal(model.target, 0);
  D.selectTarget(model, 2);
  assert.equal(model.targetElapsed, 0);
  assert.equal(model.dwell, 0);
  assert.equal(model.locked, false);
  const transitions = [];
  for (let i = 0; i < 360; i++) D.advance(model, 1 / 60, index => transitions.push(index));
  assert.deepEqual(transitions, [0]);
  D.selectTarget(model, 0);
  near(model.targetElapsed, 0);
  D.selectTarget(model, -1);
  assert.equal(model.target, 0);
});

test('snapshot contains plain detached values and restores an ongoing maneuver', () => {
  const model = make({ gain: 78, damping: 24 });
  for (let i = 0; i < 37; i++) D.advance(model, 1 / 60);
  const saved = JSON.parse(JSON.stringify(D.snapshot(model)));
  const restored = D.createModel(saved);
  assert.deepEqual(D.snapshot(restored), saved);
  D.advance(model, 1 / 60);
  D.advance(restored, 1 / 60);
  assert.deepEqual(D.snapshot(restored), D.snapshot(model));
  saved.attitude[0] = 999;
  assert.notEqual(model.attitude[0], 999);
});

test('invalid stored values and invalid elapsed time cannot poison the model', () => {
  const model = D.createModel({ attitude: [0, 0, 0, 0], omega: [Infinity, 0, 0], target: 9, gain: -9, damping: 400 });
  assert.equal(model.target, 0);
  assert.equal(model.gain, 0);
  assert.equal(model.damping, 100);
  near(D.length(model.attitude), 1);
  const before = D.snapshot(model);
  for (const elapsed of [0, -1, NaN, Infinity]) assert.equal(D.advance(model, elapsed), false);
  assert.deepEqual(D.snapshot(model), before);
});

test('an acquired lock survives a plain snapshot while inconsistent lock dwell is rejected', () => {
  const model = make({ attitude: D.TARGETS[0].attitude });
  run(model, D.TARGETS[0].attitude, 2);
  assert.equal(model.locked, true);
  const saved = JSON.parse(JSON.stringify(D.snapshot(model)));
  const restored = D.createModel(saved);
  assert.equal(restored.locked, true);
  assert.deepEqual(D.snapshot(restored), saved);
  const inconsistent = D.createModel({ ...saved, attitude: identity });
  assert.equal(inconsistent.locked, false);
  assert.equal(inconsistent.dwell, 0);
});
