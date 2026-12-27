import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The deployed files are native browser ES modules; importing a data URL keeps
// these tests independent of a repository-wide Node package configuration.
const source = await readFile(
  new URL(
    '../../bradsease/index/public/js/scenes/gnc/dynamics.js',
    import.meta.url,
  ),
  'utf8',
);
const D = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
);
const identity = [0, 0, 0, 1];
const near = (a, b, epsilon = 1e-9) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} ≉ ${b}`);
const make = (extra = {}) =>
  D.createModel({ attitude: identity, omega: [0, 0, 0], ...extra });
const run = (model, target, seconds) => {
  for (let i = 0; i < Math.round(seconds / D.STEP); i++)
    D.integrate(model, target);
  return model;
};

test('pointing attitudes constrain boresight and roll with a unit quaternion', () => {
  for (const target of D.TARGETS) {
    near(D.length(target.attitude), 1);
    D.rotate(target.attitude, [0, 0, 1]).forEach((value, i) =>
      near(value, target.direction[i]),
    );
    const y = D.rotate(target.attitude, [0, 1, 0]);
    const projection = target.reference.map(
      (value, i) =>
        value - D.dot(target.reference, target.direction) * target.direction[i],
    );
    near(D.dot(y, D.normalize(projection)), 1);
  }
  for (const direction of [
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 0],
    [0, -1, 0],
  ]) {
    const q = D.pointingAttitude(direction, [0, 1, 0]);
    near(D.length(q), 1);
    D.rotate(q, [0, 0, 1]).forEach((value, i) => near(value, direction[i]));
  }
  assert.throws(() => D.pointingAttitude([0, 0, 0], [0, 1, 0]), RangeError);
});

test('all three axes capture, including a roll-only command with unchanged pointing', () => {
  for (const axis of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]) {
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
  const q = D.axisAngle([0, 0, 1], (350 * Math.PI) / 180);
  near(D.rotationError(identity, q)[2], (-10 * Math.PI) / 180);
  const a = D.rotationError(identity, q);
  const b = D.rotationError(
    identity,
    q.map((value) => -value),
  );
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
  const low = trial(0),
    high = trial(75);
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
  assert.ok(
    D.length(result.torque) < 1e-9,
    'matched relative rate creates no damping torque',
  );
  const mismatched = make({ attitude: target, omega: worldRate });
  assert.ok(D.length(D.integrate(mismatched, target, worldRate).torque) > 0.1);
});

test('quaternions, rates and torques remain bounded at all slider extremes', () => {
  for (const gain of [0, 100])
    for (const damping of [0, 100]) {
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
  const a = make(),
    b = make();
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
  for (let i = 0; i < 360; i++)
    D.advance(model, 1 / 60, (index) => transitions.push(index));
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
  const model = D.createModel({
    attitude: [0, 0, 0, 0],
    omega: [Infinity, 0, 0],
    target: 9,
    gain: -9,
    damping: 400,
  });
  assert.equal(model.target, 0);
  assert.equal(model.gain, 0);
  assert.equal(model.damping, 100);
  near(D.length(model.attitude), 1);
  const before = D.snapshot(model);
  for (const elapsed of [0, -1, NaN, Infinity])
    assert.equal(D.advance(model, elapsed), false);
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

// Frozen nominal integration equations from before the actuator variant.
// This oracle intentionally has no actuator-effectiveness operation.
function nominalStep(model, target, desiredWorldRate = [0, 0, 0]) {
  const cap = (v, maximum) => {
    const magnitude = D.length(v);
    return magnitude > maximum
      ? v.map((value) => (value * maximum) / magnitude)
      : v;
  };
  const error = D.rotationError(model.attitude, target);
  const desiredBodyRate = D.rotate(
    D.conjugate(model.attitude),
    desiredWorldRate,
  );
  const relativeRate = model.omega.map(
    (value, i) => value - desiredBodyRate[i],
  );
  const kp = 0.6 + model.gain * 0.074,
    kd = 0.12 + model.damping * 0.078;
  const torque = cap(
    error.map((value, i) => kp * value - kd * relativeRate[i]),
    D.LIMITS.torque,
  );
  model.omega = cap(
    model.omega.map((value, i) => value + torque[i] * D.STEP),
    D.LIMITS.rate,
  );
  const speed = D.length(model.omega);
  if (speed > 1e-12)
    model.attitude = D.normalize(
      D.multiply(model.attitude, D.axisAngle(model.omega, speed * D.STEP)),
    );
  const nextError = D.length(D.rotationError(model.attitude, target));
  const nextRelativeRate = D.length(
    model.omega.map(
      (value, i) =>
        value - D.rotate(D.conjugate(model.attitude), desiredWorldRate)[i],
    ),
  );
  model.dwell =
    nextError < D.LIMITS.error && nextRelativeRate < D.LIMITS.relativeRate
      ? Math.min(D.LIMITS.dwell, model.dwell + D.STEP)
      : 0;
  model.locked = model.dwell + 1e-12 >= D.LIMITS.dwell;
  return {
    error: nextError,
    relativeRate: nextRelativeRate,
    torque: [...torque],
  };
}

test('100% Y actuator authority is bit-for-bit identical to the original nominal controller', () => {
  for (const [gain, damping] of [
    [0, 0],
    [45, 55],
    [100, 100],
  ]) {
    const model = make({
      gain,
      damping,
      yEffectiveness: 100,
      omega: [0.2, -0.15, 0.1],
    });
    const nominal = D.createModel(D.snapshot(model));
    for (let i = 0; i < 2400; i++) {
      const target = D.TARGETS[Math.floor(i / 400) % 3].attitude;
      const rate = i < 1200 ? [0, 0, 0] : [0.015, -0.02, 0.01];
      assert.deepEqual(
        D.integrate(model, target, rate),
        nominalStep(nominal, target, rate),
      );
      assert.deepEqual(model, nominal);
    }
  }
});

test('actuator defaults, clamping and legacy snapshots use 100% rather than a false fault', () => {
  assert.equal(make().yEffectiveness, 100);
  for (const yEffectiveness of [undefined, NaN, Infinity, null, '0']) {
    assert.equal(make({ yEffectiveness }).yEffectiveness, 100);
  }
  assert.equal(make({ yEffectiveness: -2 }).yEffectiveness, 0);
  assert.equal(make({ yEffectiveness: 120 }).yEffectiveness, 100);
  for (const value of [0, 1, 37, 100]) {
    const model = make({ yEffectiveness: value });
    const saved = JSON.parse(JSON.stringify(D.snapshot(model)));
    assert.equal(saved.yEffectiveness, value);
    assert.deepEqual(D.snapshot(D.createModel(saved)), saved);
  }
  const legacy = D.snapshot(make());
  delete legacy.yEffectiveness;
  assert.equal(D.createModel(legacy).yEffectiveness, 100);
});

test('partial and total loss scale only delivered Y torque after PD saturation, including damping', () => {
  for (const scenario of [
    {
      target: D.axisAngle([1, 1, 1], 1.5),
      omega: [0.1, -0.08, 0.2],
      gain: 100,
      damping: 100,
      saturated: true,
    },
    {
      target: identity,
      omega: [0.03, 0.12, -0.06],
      gain: 45,
      damping: 60,
      saturated: false,
    },
    {
      target: D.axisAngle([1, 1, 1], 0.2),
      omega: [0, 0, 0],
      gain: 25,
      damping: 0,
      saturated: false,
    },
  ])
    for (const percent of [0, 25, 63, 100]) {
      const nominal = make(scenario),
        fault = make({ ...scenario, yEffectiveness: percent });
      const originalRate = [...fault.omega];
      const normal = D.integrate(nominal, scenario.target);
      const delivered = D.integrate(fault, scenario.target);
      if (scenario.saturated) near(D.length(normal.torque), D.LIMITS.torque);
      else assert.ok(D.length(normal.torque) < D.LIMITS.torque);
      assert.equal(delivered.torque[0], normal.torque[0]);
      assert.equal(delivered.torque[2], normal.torque[2]);
      assert.equal(delivered.torque[1], normal.torque[1] * (percent / 100));
      assert.equal(fault.omega[0], nominal.omega[0]);
      assert.equal(fault.omega[2], nominal.omega[2]);
      near(fault.omega[1], originalRate[1] + delivered.torque[1] * D.STEP);
      assert.ok(D.length(delivered.torque) <= D.LIMITS.torque + 1e-12);
    }
});

test('total Y loss preserves existing angular rate and cannot fake a low-rate lock', () => {
  const target = D.axisAngle([0, 1, 0], 1.1);
  const model = make({ yEffectiveness: 0, omega: [0, 0.25, 0] });
  const before = [...model.attitude];
  for (let i = 0; i < 1200; i++) {
    const result = D.integrate(model, target);
    assert.equal(Math.abs(result.torque[1]), 0);
    assert.equal(model.omega[1], 0.25);
    assert.equal(model.locked, false);
    assert.equal(model.dwell, 0);
  }
  assert.notDeepEqual(
    model.attitude,
    before,
    'loss of torque is not loss of existing momentum',
  );
  model.yEffectiveness = 100;
  run(model, target, 20);
  assert.equal(model.locked, true);
  assert.ok(D.length(D.rotationError(model.attitude, target)) < 0.001);
});

test('pure-Y maneuver fails with zero authority, responds partially, then recovers normally', () => {
  const target = D.axisAngle([0, 1, 0], 1.2);
  const model = make({ yEffectiveness: 0 });
  run(model, target, 4);
  assert.deepEqual(model.attitude, identity);
  assert.deepEqual(model.omega, [0, 0, 0]);
  assert.equal(model.locked, false);
  model.yEffectiveness = 25;
  run(model, target, 1);
  assert.ok(D.length(D.rotationError(model.attitude, target)) < 1.2);
  assert.ok(model.omega[1] > 0);
  model.yEffectiveness = 100;
  run(model, target, 16);
  assert.equal(model.locked, true);
  assert.ok(D.length(D.rotationError(model.attitude, target)) < 0.001);
  // A fault does not invalidate a genuine stationary lock by itself.
  const steady = make({ yEffectiveness: 0 });
  run(steady, identity, 1);
  assert.equal(steady.locked, true);
});

test('faulted fixed-step evolution stays deterministic and bounded through extremes and remounts', () => {
  for (const yEffectiveness of [0, 1, 50, 100]) {
    const a = make({ yEffectiveness, gain: 100, damping: 0 });
    const b = D.createModel(D.snapshot(a));
    for (let i = 0; i < 600; i++) D.advance(a, 1 / 60);
    for (let i = 0; i < 300; i++) D.advance(b, 1 / 30);
    const { accumulator: aRemainder, ...aValues } = D.snapshot(a);
    const { accumulator: bRemainder, ...bValues } = D.snapshot(b);
    assert.deepEqual(aValues, bValues);
    near(aRemainder, bRemainder, 1e-12);
    const restored = D.createModel(JSON.parse(JSON.stringify(D.snapshot(a))));
    D.advance(a, 1 / 60);
    D.advance(restored, 1 / 60);
    assert.deepEqual(D.snapshot(a), D.snapshot(restored));
    for (let i = 0; i < 3000; i++) {
      const result = D.integrate(
        a,
        D.TARGETS[Math.floor(i / 360) % 3].attitude,
      );
      near(D.length(a.attitude), 1, 1e-12);
      assert.ok(D.length(a.omega) <= D.LIMITS.rate + 1e-12);
      assert.ok(D.length(result.torque) <= D.LIMITS.torque + 1e-12);
      assert.ok(a.attitude.every(Number.isFinite));
    }
  }
});
