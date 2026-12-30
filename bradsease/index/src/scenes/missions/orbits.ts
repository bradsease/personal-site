import type { MissionId } from './data.js';
import { samples as tdrs13 } from './tdrs13.js';
import * as forecast from './forecast.js';

export type ForecastId = Exclude<keyof typeof forecast, 'start'>;
interface CircularOrbit {
  body: typeof earth;
  radius: number;
  altitude: number;
  inclination: number;
  node: number;
  phase: number;
  period: number;
  samples?: never;
}
type Orbit =
  | CircularOrbit
  | { samples: number[][]; altitude: number; inclination: number };

export const earth = { radius: 6378.137, mu: 398600.4418, rotation: 86164.09 };
export const moon = { radius: 1737.4, mu: 4902.8, rotation: 27.32166 * 86400 };
export const tau = Math.PI * 2;
export const rad = Math.PI / 180;

// Nominal circular mission configurations, not elements at a common epoch.
// Node and phase are angles in an illustrative equatorial frame initially
// aligned with the prime meridian. Model the original A-Train geometry.
function circle(
  body: typeof earth,
  altitude: number,
  inclination: number,
  node: number,
  phase: number,
): CircularOrbit {
  const radius = body.radius + altitude;
  const period = tau * Math.sqrt(radius ** 3 / body.mu);
  return { body, radius, altitude, inclination, node, phase, period };
}
const aqua = circle(earth, 705, 98.2, -57, 76);
const geoAltitude =
  Math.cbrt(earth.mu * (earth.rotation / tau) ** 2) - earth.radius;
export const orbits = {
  aqua,
  aura: circle(
    earth,
    705,
    98.2,
    aqua.node + 2,
    aqua.phase - (360 * 900) / aqua.period,
  ),
  jpss: circle(earth, 824, 98.7, aqua.node, -55),
  // 10:30 descending node vs Aqua's 13:30 ascending node.
  terra: circle(earth, 705, 98.2, aqua.node + 135, 215),
  ice: circle(earth, 496, 92, -165, 25),
  goes16: circle(earth, geoAltitude, 0, -75.2, 0),
  goes17: circle(earth, geoAltitude, 0, -137, 0),
  tdrs13: { samples: tdrs13, altitude: 35786, inclination: 3.53 },
  lro: circle(moon, 50, 90, -48, 65),
} satisfies Record<Exclude<MissionId, ForecastId>, Orbit>;

// Standard right-handed equatorial axes, in km. Phase increases in the
// orbital plane, so inclinations over 90° yield retrograde ground motion.
export function position(orbit: Orbit, seconds: number) {
  if (orbit.samples) {
    const fraction = (seconds % earth.rotation) / earth.rotation;
    return interpolate(orbit.samples, fraction * (orbit.samples.length - 1));
  }
  const { radius, node, inclination, phase, period } = orbit;
  const u = phase * rad + (seconds * tau) / period;
  const a = radius * Math.cos(u);
  const b = radius * Math.sin(u);
  const c = b * Math.cos(inclination * rad);
  const n = node * rad;
  return [
    a * Math.cos(n) - c * Math.sin(n),
    a * Math.sin(n) + c * Math.cos(n),
    b * Math.sin(inclination * rad),
  ];
}

export const days = forecast.earth.length - 1;
export const epoch = Date.parse(forecast.start);
export function atDay(id: ForecastId, day: number) {
  return interpolate(forecast[id], day);
}

function interpolate(values: number[][], index: number) {
  const i = Math.min(Math.floor(index), values.length - 2);
  return values[i].map(
    (value, j) => value + (index - i) * (values[i + 1][j] - value),
  );
}

export function isForecast(id: MissionId | ForecastId): id is ForecastId {
  return Object.hasOwn(forecast, id);
}

export function trajectory(id: MissionId | ForecastId) {
  if (isForecast(id)) return forecast[id];
  const orbit = orbits[id];
  if (orbit.samples) return orbit.samples;
  return Array.from({ length: 361 }, (_, i) =>
    position(orbit, (orbit.period * i) / 360),
  );
}
