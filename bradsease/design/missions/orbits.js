import { relays } from './tdrs.js';
import * as forecast from './forecast.js';

export const earth = { radius: 6378.137, mu: 398600.4418, rotation: 86164.09 };
export const moon = { radius: 1737.4, mu: 4902.8, rotation: 27.32166 * 86400 };
export const tau = Math.PI * 2;
export const rad = Math.PI / 180;

// Nominal circular mission configurations, not elements at a common epoch.
// Node and phase are angles in an illustrative equatorial frame initially
// aligned with the prime meridian. Model the original A-Train geometry.
function circle(body, altitude, inclination, node, phase) {
  const radius = body.radius + altitude;
  const period = tau * Math.sqrt(radius ** 3 / body.mu);
  return { body, radius, altitude, inclination, node, phase, period };
}
const aqua = circle(earth, 705, 98.2, -57, 76);
const geoAltitude = Math.cbrt(earth.mu * (earth.rotation / tau) ** 2) - earth.radius;
export const orbits = {
  aqua,
  aura: circle(earth, 705, 98.2, aqua.node + 2, aqua.phase - 360 * 900 / aqua.period),
  jpss: circle(earth, 824, 98.7, aqua.node, -55),
  // 10:30 descending node vs Aqua's 13:30 ascending node.
  terra: circle(earth, 705, 98.2, aqua.node + 135, 215),
  ice: circle(earth, 496, 92, -165, 25),
  goes16: circle(earth, geoAltitude, 0, -75.2, 0),
  goes17: circle(earth, geoAltitude, 0, -137, 0),
  ...relays,
  lro: circle(moon, 50, 90, -48, 65),
};

// Standard right-handed equatorial axes, in km. Phase increases in the
// orbital plane, so inclinations over 90° yield retrograde ground motion.
export function position(orbit, seconds) {
  if (orbit.samples) {
    // One sidereal day of SGP4 samples shares the GEO clock and repeats.
    const index = (seconds % earth.rotation) / earth.rotation * (orbit.samples.length - 1);
    const v = interpolate(orbit.samples, index);
    // Interpolating across a chord alone produces a spurious altitude dip.
    const i = Math.floor(index);
    const r0 = Math.hypot(...orbit.samples[i]);
    const r1 = Math.hypot(...orbit.samples[i+1]);
    const scale = (r0 + (index-i) * (r1-r0)) / Math.hypot(...v);
    return v.map(value => value * scale);
  }
  const { radius, node, inclination, phase, period } = orbit;
  const u = phase * rad + seconds * tau / period;
  const a = radius * Math.cos(u);
  const b = radius * Math.sin(u);
  const c = b * Math.cos(inclination * rad);
  const n = node * rad;
  return [a * Math.cos(n) - c * Math.sin(n),
          a * Math.sin(n) + c * Math.cos(n), b * Math.sin(inclination * rad)];
}

// Geocentric coordinates in the same rotating frame as the GEO view.
export function groundPosition([x,y,z], seconds) {
  const angle = Math.atan2(y,x) - tau * (seconds % earth.rotation) / earth.rotation;
  return {
    longitude: (angle / rad + 540) % 360 - 180,
    latitude: Math.atan2(z, Math.hypot(x,y)) / rad,
    altitude: Math.hypot(x,y,z) - earth.radius,
  };
}

export const days = forecast.earth.length - 1;
export const epoch = Date.parse(forecast.start);
export function atDay(id, day) {
  return interpolate(forecast[id], day);
}

function interpolate(values, index) {
  const i = Math.min(Math.floor(index), values.length - 2);
  return values[i].map((value, j) => value + (index - i) * (values[i + 1][j] - value));
}

export function trajectory(id) {
  const orbit = orbits[id];
  if (!orbit) return forecast[id];
  if (orbit.samples) return orbit.samples;
  return Array.from({ length: 361 }, (_, i) => position(orbit, orbit.period * i / 360));
}
