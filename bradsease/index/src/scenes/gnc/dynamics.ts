export interface MotionState {
  attitude: number[];
  omega: number[];
  target: number;
  gain: number;
  damping: number;
  yEffectiveness: number;
  time: number;
  dwell: number;
  accumulator: number;
  targetElapsed: number;
}
export interface Model extends MotionState {
  locked: boolean;
}
// Body-to-world unit quaternions, body angular rates, seconds and radians.
// Kept independent of rendering so the physical and lock criteria are testable.
export const STEP = 1 / 120;
export const LIMITS = Object.freeze({
  torque: 3.5,
  rate: 2.2,
  error: 0.018,
  relativeRate: 0.035,
  dwell: 0.4,
});
export const dot = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + value * b[i], 0);
export const length = (a: number[]) => Math.hypot(...a);
export const normalize = (a: number[]) => {
  const magnitude = length(a);
  return magnitude > 1e-12
    ? a.map((value) => value / magnitude)
    : a.map(() => 0);
};
export const conjugate = (q: number[]) => [-q[0], -q[1], -q[2], q[3]];
export function multiply(a: number[], b: number[]) {
  const [x, y, z, w] = a,
    [X, Y, Z, W] = b;
  return [
    w * X + x * W + y * Z - z * Y,
    w * Y - x * Z + y * W + z * X,
    w * Z + x * Y - y * X + z * W,
    w * W - x * X - y * Y - z * Z,
  ];
}
export function rotate(q: number[], v: number[]) {
  return multiply(multiply(q, [...v, 0]), conjugate(q)).slice(0, 3);
}
export function axisAngle(axis: number[], angle: number) {
  return [
    ...normalize(axis).map((value) => value * Math.sin(angle / 2)),
    Math.cos(angle / 2),
  ];
}
const cross = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const limit = (v: number[], maximum: number) => {
  const magnitude = length(v);
  return magnitude > maximum
    ? v.map((value) => (value * maximum) / magnitude)
    : v;
};

// +Z is the instrument boresight; projected +Y is the secondary reference.
export function pointingAttitude(direction: number[], reference: number[]) {
  const z = normalize(direction);
  if (length(z) < 0.5)
    throw new RangeError('Pointing direction must be nonzero');
  let x = normalize(cross(reference, z));
  if (length(x) < 0.5)
    x = normalize(cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z));
  const y = cross(z, x);
  const [m00, m10, m20] = x;
  const [m01, m11, m21] = y;
  const [m02, m12, m22] = z;
  const trace = m00 + m11 + m22;
  let q, s;
  if (trace > 0) {
    s = Math.sqrt(trace + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  return normalize(q);
}

export function rotationError(attitude: number[], target: number[]) {
  let q = normalize(multiply(conjugate(attitude), target));
  if (q[3] < 0) q = q.map((value) => -value);
  const sine = length(q.slice(0, 3));
  return sine < 1e-10
    ? [0, 0, 0]
    : q
        .slice(0, 3)
        .map(
          (value) => (value * 2 * Math.atan2(sine, Math.max(0, q[3]))) / sine,
        );
}

interface Target {
  id: 'earth' | 'sun' | 'star';
  name: string;
  direction: number[];
  reference: number[];
}

export const TARGETS = Object.freeze(
  (
    [
      {
        id: 'earth',
        name: 'Earth',
        direction: normalize([0.46, -0.69, 0.56]),
        reference: normalize([-0.7, 0.7, 0.4]),
      },
      {
        id: 'sun',
        name: 'Sun',
        direction: normalize([-0.76, 0.36, -0.54]),
        reference: normalize([0.3, 1, 0.2]),
      },
      {
        id: 'star',
        name: 'Star',
        direction: normalize([0.7, 0.5, -0.51]),
        reference: normalize([-0.6, 0.8, 0.1]),
      },
    ] satisfies Target[]
  ).map((target) =>
    Object.freeze({
      ...target,
      attitude: pointingAttitude(target.direction, target.reference),
    }),
  ),
);

const finiteArray = (value: unknown, size: number): value is number[] =>
  Array.isArray(value) && value.length === size && value.every(Number.isFinite);
const bounded = (value: number | undefined, maximum: number, fallback = 0) =>
  value !== undefined && Number.isFinite(value)
    ? Math.min(maximum, Math.max(0, value))
    : fallback;
export function createModel(saved: Readonly<Partial<MotionState>> = {}): Model {
  const validQ = finiteArray(saved.attitude, 4) && length(saved.attitude) > 0.1;
  const model = {
    attitude: validQ
      ? Math.abs(length(saved.attitude) - 1) < 1e-12
        ? [...saved.attitude]
        : normalize(saved.attitude)
      : normalize(
          multiply(TARGETS[0].attitude, axisAngle([0.8, -0.4, 1], 0.32)),
        ),
    omega: finiteArray(saved.omega, 3)
      ? limit([...saved.omega], LIMITS.rate)
      : [-0.11, 0.07, -0.1],
    target:
      saved.target !== undefined &&
      Number.isInteger(saved.target) &&
      TARGETS[saved.target]
        ? saved.target
        : 0,
    gain: bounded(saved.gain, 100, 45),
    damping: bounded(saved.damping, 100, 55),
    yEffectiveness: bounded(saved.yEffectiveness, 100, 100),
    time: bounded(saved.time, Infinity),
    dwell: bounded(saved.dwell, LIMITS.dwell),
    locked: false,
    accumulator: bounded(saved.accumulator, STEP),
    targetElapsed: bounded(saved.targetElapsed, 6),
  };
  model.locked =
    model.dwell >= LIMITS.dwell &&
    length(rotationError(model.attitude, TARGETS[model.target].attitude)) <
      LIMITS.error &&
    length(model.omega) < LIMITS.relativeRate;
  if (!model.locked && model.dwell >= LIMITS.dwell) model.dwell = 0;
  return model;
}
export function selectTarget(model: Model, index: number) {
  if (!Number.isInteger(index) || !TARGETS[index]) return;
  model.target = index;
  model.targetElapsed = 0;
  model.dwell = 0;
  model.locked = false;
}

function relativeRate(model: Model, desiredWorldRate: number[]) {
  const desired = rotate(conjugate(model.attitude), desiredWorldRate);
  return model.omega.map((value, i) => value - desired[i]);
}

// The desired angular velocity is supplied in world coordinates; transform it
// into the same body frame as omega before applying relative-rate damping.
export function integrate(
  model: Model,
  target = TARGETS[model.target].attitude,
  desiredWorldRate = [0, 0, 0],
  dt = STEP,
) {
  const error = rotationError(model.attitude, target);
  const rate = relativeRate(model, desiredWorldRate);
  const kp = 0.6 + model.gain * 0.074;
  const kd = 0.12 + model.damping * 0.078;
  const torque = limit(
    error.map((value, i) => kp * value - kd * rate[i]),
    LIMITS.torque,
  );
  // An actuator fault reduces delivered body-Y torque, including damping.
  // Apply it after the nominal vector limit: X/Z authority stays unchanged.
  torque[1] *= model.yEffectiveness / 100;
  model.omega = limit(
    model.omega.map((value, i) => value + torque[i] * dt),
    LIMITS.rate,
  );
  const speed = length(model.omega);
  if (speed > 1e-12)
    model.attitude = normalize(
      multiply(model.attitude, axisAngle(model.omega, speed * dt)),
    );
  const nextError = length(rotationError(model.attitude, target));
  const nextRelativeRate = length(relativeRate(model, desiredWorldRate));
  model.dwell =
    nextError < LIMITS.error && nextRelativeRate < LIMITS.relativeRate
      ? Math.min(LIMITS.dwell, model.dwell + dt)
      : 0;
  model.locked = model.dwell + 1e-12 >= LIMITS.dwell;
  return {
    error: nextError,
    relativeRate: nextRelativeRate,
    torque: [...torque],
  };
}
export function advance(
  model: Model,
  elapsed: number,
  onTarget?: (index: number) => void,
  onLock?: (index: number) => void,
) {
  if (!Number.isFinite(elapsed) || elapsed <= 0) return false;
  // The shell excludes hidden/paused time. Bound an unexpected stall without
  // introducing a variable integration timestep.
  model.accumulator += Math.min(elapsed, 0.5);
  while (model.accumulator + 1e-12 >= STEP) {
    model.accumulator = Math.max(0, model.accumulator - STEP);
    model.time += STEP;
    model.targetElapsed += STEP;
    if (model.targetElapsed + 1e-9 >= 6) {
      selectTarget(model, (model.target + 1) % TARGETS.length);
      onTarget?.(model.target);
    }
    const wasLocked = model.locked;
    integrate(model);
    if (model.locked && !wasLocked) onLock?.(model.target);
  }
  return true;
}
export function snapshot(model: Model): MotionState {
  return {
    attitude: [...model.attitude],
    omega: [...model.omega],
    target: model.target,
    gain: model.gain,
    damping: model.damping,
    yEffectiveness: model.yEffectiveness,
    time: model.time,
    dwell: model.dwell,
    accumulator: model.accumulator,
    targetElapsed: model.targetElapsed,
  };
}
