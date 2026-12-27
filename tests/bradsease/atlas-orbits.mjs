import assert from 'node:assert/strict';
import test from 'node:test';
import {
  atDay,
  days,
  earth,
  epoch,
  orbits,
  position,
  rad,
  tau,
  trajectory,
} from '../../bradsease/index/public/js/scenes/missions/orbits.js';
import { missions } from '../../bradsease/index/public/js/scenes/missions/data.js';

const close = (a, b, tolerance = 1e-6) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} ≠ ${b}`);

test('all eleven missions have trajectories', () => {
  assert.equal(Object.keys(missions).length, 11);
  for (const id in missions) assert.ok(trajectory(id).length > 350, id);
});

test('nominal orbits recover altitude and signed inclination from 3D points', () => {
  const expected = {
    aqua: [705, 98.2],
    aura: [705, 98.2],
    terra: [705, 98.2],
    jpss: [824, 98.7],
    ice: [496, 92],
    goes16: [35786, 0],
    goes17: [35786, 0],
    lro: [50, 90],
  };
  for (const [id, [height, tilt]] of Object.entries(expected)) {
    const orbit = orbits[id];
    const samples = trajectory(id);
    for (const p of samples)
      close(Math.hypot(...p) - orbit.body.radius, height, 0.05);
    // The orbital normal from two points a quarter period apart distinguishes
    // a retrograde plane from the same path traversed in the other direction.
    const [a, b, c] = samples[0],
      [x, y, z] = samples[90];
    const normal = [b * z - c * y, c * x - a * z, a * y - b * x];
    close(Math.acos(normal[2] / Math.hypot(...normal)) / rad, tilt);
    samples.at(-1).forEach((value, i) => close(value, samples[0][i]));
  }
  close(orbits.lro.period / 60, 113, 0.1);
  close(orbits.jpss.period / 60, 101.4, 0.1);
});

test('A-Train spacing and local crossing times retain their relative geometry', () => {
  const { aura, aqua, terra } = orbits;
  close(((aqua.phase - aura.phase) * aqua.period) / 360, 15 * 60);
  close((aura.node - aqua.node) * 4, 8);
  close((terra.node - 180 - aqua.node) / 15, -3);
});

test('GOES slots remain fixed for a sidereal day', () => {
  for (const [id, longitude] of [
    ['goes16', -75.2],
    ['goes17', -137],
  ]) {
    for (let i = 0; i <= 24; i++) {
      const [x, y, z] = position(orbits[id], (i * earth.rotation) / 24);
      const angle = longitude * rad + (tau * i) / 24;
      close(x, orbits[id].radius * Math.cos(angle));
      close(y, orbits[id].radius * Math.sin(angle));
      close(z, 0);
    }
  }
});

test('TDRS-13 alone represents the relay constellation over the Atlantic', () => {
  assert.deepEqual(
    Object.keys(missions).filter((id) => id.startsWith('tdrs')),
    ['tdrs13'],
  );
  assert.equal(missions.tdrs13.name, 'TDRS-13');
  const orbit = orbits.tdrs13;
  const path = trajectory('tdrs13');
  assert.equal(path.length, 361);
  const latitudes = [];
  let altitude = 0;
  for (let i = 0; i < 360; i++) {
    const t = (earth.rotation * i) / 360;
    const [x, y, z] = position(orbit, t);
    [x, y, z].forEach((value, j) => close(value, path[i][j]));
    const longitude = ((Math.atan2(y, x) / rad - i + 540) % 360) - 180;
    close(longitude, -11.5, 0.2);
    latitudes.push(Math.atan2(z, Math.hypot(x, y)) / rad);
    altitude += Math.hypot(x, y, z) - earth.radius;
  }
  close(altitude / 360, orbit.altitude, 0.5);
  close(Math.max(...latitudes), 3.53, 0.05);
  close(Math.min(...latitudes), -3.53, 0.05);
  assert.deepEqual(position(orbit, earth.rotation), path[0]);
});

test('daily forecasts are synchronized, spatial, continuous and never artificially closed', () => {
  assert.equal(days, 365);
  assert.equal(epoch, Date.UTC(2027, 1, 1));
  for (const id of ['webb', 'roman', 'earth']) {
    const path = trajectory(id);
    assert.equal(path.length, days + 1);
    assert.deepEqual(atDay(id, days), path.at(-1));
    assert.notDeepEqual(path[0], path.at(-1));
    for (const [i, point] of path.entries()) {
      const distance = Math.hypot(...point);
      if (id === 'earth') {
        assert.ok(point[0] < -1450000 && distance < 1550000);
        assert.ok(Math.abs(point[1]) < 6000 && Math.abs(point[2]) < 6000);
      } else {
        assert.ok(distance > 200000 && distance < 900000);
      }
      if (!i) continue;
      const previous = path[i - 1];
      assert.ok(Math.hypot(...point.map((n, j) => n - previous[j])) < 40000);
      atDay(id, i - 0.5).forEach((value, j) =>
        close(value, (point[j] + previous[j]) / 2),
      );
    }
  }
  for (const id of ['webb', 'roman']) {
    const z = trajectory(id).map((p) => p[2]);
    assert.ok(Math.min(...z) < -150000 && Math.max(...z) > 150000);
  }
});
