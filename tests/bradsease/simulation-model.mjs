// Run: node --test tests/bradsease/simulation*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../../bradsease/index/public/js/scenes/simulation/model.js', import.meta.url), 'utf8');
const model = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const { DEG, TAU, PERIOD, RADIUS, ELEVATION, position, phaseAt, normalize, dot, elevation,
  hasAccess, accessIntervals, initialState, restoreState, addVehicle, addStation,
  deleteVehicle, undo, nearestPhase } = model;
const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} ≠ ${b}`);
const vectorClose = (a, b) => a.forEach((value, axis) => close(value, b[axis]));

test('every RAAN, inclination and phase preserves the preset circular radius', () => {
  for (let raan = 0; raan <= 360; raan += 15) {
    for (let inclination = 0; inclination <= 180; inclination += 10) {
      for (let phase = 0; phase < 360; phase += 17) {
        close(Math.hypot(...position({ raan: raan * DEG, inclination: inclination * DEG }, phase * DEG)), RADIUS);
      }
    }
  }
});
test('RAAN is measured eastward about the polar axis, and 360 wraps to zero', () => {
  vectorClose(position({ raan: 0, inclination: 60 * DEG }, 0), [RADIUS, 0, 0]);
  vectorClose(position({ raan: 90 * DEG, inclination: 60 * DEG }, 0), [0, 0, -RADIUS]);
  for (const inclination of [0, 45, 90, 135, 180]) {
    vectorClose(position({ raan: 0, inclination: inclination * DEG }, .8),
      position({ raan: TAU, inclination: inclination * DEG }, .8));
  }
});
test('polar, prograde, retrograde and equatorial motion use the same transform', () => {
  vectorClose(position({ raan: .7, inclination: Math.PI / 2 }, Math.PI / 2), [0, RADIUS, 0]);
  assert.ok(position({ raan: 0, inclination: 30 * DEG }, .01)[2] < 0);
  assert.ok(position({ raan: 0, inclination: 150 * DEG }, .01)[2] > 0);
  for (const inclination of [0, Math.PI]) {
    for (let phase = 0; phase < TAU; phase += .1) close(position({ raan: .9, inclination }, phase)[1], 0);
  }
  const state = initialState();
  const chosen = 217 * DEG;
  const item = addVehicle(state, { raan: chosen, inclination: 0, phase: .5 });
  close(item.raan, chosen);
  // Tilting retains the chosen (otherwise undefined) equatorial node reference.
  const tilted = { ...item, inclination: 45 * DEG };
  vectorClose(position(tilted, 0), position(item, 0));
});
test('independent finite-difference angular momentum is northward for prograde, southward for retrograde', () => {
  // Cross-product validation does not reuse the transform's algebra or screen
  // projection. In right-handed Three.js, (r × v) · +Y must equal |r × v| cos(i).
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
  ];
  for (const raan of [0, 31, 90, 217, 360]) {
    for (const inclination of [0, 15, 52, 89, 90, 91, 128, 180]) {
      for (const phase of [.1, 1.8, 4.7]) {
        const orbit = { raan: raan * DEG, inclination: inclination * DEG };
        const r = position(orbit, phase), before = position(orbit, phase - 1e-5), after = position(orbit, phase + 1e-5);
        const velocity = after.map((value, axis) => (value - before[axis]) / 2e-5);
        const angularMomentum = cross(r, velocity);
        close(angularMomentum[1] / Math.hypot(...angularMomentum), Math.cos(inclination * DEG), 1e-8);
        if (inclination < 90) assert.ok(angularMomentum[1] > 0);
        if (inclination > 90) assert.ok(angularMomentum[1] < 0);
      }
    }
  }
});
test('starter is already in contact; overhead and antipodal horizon tests disagree', () => {
  const state = initialState(), vehicle = state.vehicles[0], station = state.stations[0].position;
  const point = position(vehicle, phaseAt(vehicle, state.time));
  assert.equal(hasAccess(station, point), true);
  assert.equal(hasAccess(station.map(value => -value), point), false);
  close(elevation(normalize(point), point), Math.PI / 2, 1e-7);
  assert.ok(dot(station, normalize(point)) > .999999);
});
test('sampled arcs and live access agree throughout a full orbit independently of camera', () => {
  const stations = [[1, 0, 0], normalize([1, 1, 1]), normalize([-1, -.2, .6])];
  for (const inclination of [0, 52, 90, 128, 180]) {
    const orbit = { raan: 34 * DEG, inclination: inclination * DEG };
    const intervals = accessIntervals(orbit, stations);
    for (let phase = .00013; phase < TAU; phase += .0071) {
      const expected = stations.some(station => hasAccess(station, position(orbit, phase)));
      assert.equal(intervals.some(([a, b]) => phase >= a && phase <= b), expected);
    }
    for (const [a, b] of intervals) {
      for (const boundary of [a, b]) {
        if (boundary === 0 || boundary === TAU) continue;
        const errors = stations.map(station => Math.abs(elevation(station, position(orbit, boundary)) - ELEVATION));
        assert.ok(Math.min(...errors) < 1e-8, `unrefined rise/set: ${errors}`);
      }
    }
  }
});
test('access interval union handles wrap, no stations and unreachable polar regions', () => {
  const orbit = { raan: 0, inclination: 0 };
  const arcs = accessIntervals(orbit, [[1, 0, 0]]);
  assert.equal(arcs.length, 2);
  close(arcs[0][0], 0); close(arcs[1][1], TAU);
  assert.deepEqual(accessIntervals(orbit, []), []);
  assert.deepEqual(accessIntervals(orbit, [[0, 1, 0]]), []);
  assert.deepEqual(accessIntervals(orbit, [[1, 0, 0], [1, 0, 0]]), arcs);
});
test('confirm starts at the stationary draft position at current time, not preview opening time', () => {
  const state = initialState();
  const draft = { raan: .2, inclination: .7, phase: 2.3 };
  const before = position(draft, draft.phase);
  state.time += 57;
  const confirmed = addVehicle(state, draft);
  vectorClose(position(confirmed, phaseAt(confirmed, state.time)), before);
  close(phaseAt(confirmed, state.time + PERIOD / 4), model.wrap(draft.phase + Math.PI / 2));
  vectorClose(position(confirmed, phaseAt(confirmed, state.time + PERIOD)), before);
});
test('delete any vehicle then undo advances its original phase without disturbing other orbits', () => {
  const state = initialState();
  const starter = structuredClone(state.vehicles[0]);
  const second = addVehicle(state, { raan: 1.2, inclination: 1.8, phase: .3 });
  const secondBefore = structuredClone(second);
  state.time = 45;
  assert.equal(deleteVehicle(state, starter.id), true);
  state.time = 92;
  assert.equal(undo(state), true);
  assert.deepEqual(state.vehicles[0], starter);
  assert.deepEqual(state.vehicles[1], secondBefore);
  close(phaseAt(state.vehicles[0], state.time), phaseAt(starter, 92));
  assert.equal(undo(state), true);
  assert.deepEqual(state.vehicles, [starter]);
});
test('final vehicle deletion, station creation and vehicle recreation remain valid', () => {
  const state = initialState();
  deleteVehicle(state, state.vehicles[0].id);
  assert.equal(state.vehicles.length, 0);
  const station = addStation(state, [0, 8, 0]);
  assert.deepEqual(station.position, [0, 1, 0]);
  const vehicle = addVehicle(state, { raan: .3, inclination: 1.1, phase: .6 });
  assert.ok(vehicle);
  assert.equal(state.stations.length, 2);
  undo(state);
  assert.equal(state.vehicles.length, 0);
  undo(state);
  assert.equal(state.stations.length, 1);
  undo(state);
  assert.equal(state.vehicles.length, 1);
});
test('limits are five vehicles and eight stations, without recording rejected edits', () => {
  const state = initialState();
  while (state.vehicles.length < 5) assert.ok(addVehicle(state, { raan: 0, inclination: .5, phase: .2 }));
  while (state.stations.length < 8) assert.ok(addStation(state, [1, 0, 0]));
  const before = structuredClone(state);
  assert.equal(addVehicle(state, { raan: 0, inclination: 0, phase: 0 }), false);
  assert.equal(addStation(state, [1, 0, 0]), false);
  assert.equal(deleteVehicle(state, 9999), false);
  assert.deepEqual(state, before);
});
test('all edits and undo preserve the view, and snapshots restore plain values without aliasing', () => {
  const state = initialState();
  state.camera = { longitude: 5.7, latitude: -1.3 };
  const camera = structuredClone(state.camera);
  addStation(state, [1, 2, 3]);
  const v = addVehicle(state, { raan: 1, inclination: 2, phase: 3 });
  deleteVehicle(state, v.id);
  undo(state); undo(state); undo(state);
  assert.deepEqual(state.camera, camera);
  const restored = restoreState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored, state);
  restored.stations[0].position[0] += .1;
  assert.notDeepEqual(restored, state);
  assert.deepEqual(restoreState({}), initialState());
});
test('projected phase selection uses the transformed orbit and ignores hidden points', () => {
  const orbit = { raan: .9, inclination: .8 };
  const chosen = 83 * DEG, target = position(orbit, chosen);
  const project = p => [p[0] * 100, p[1] * 100];
  const result = nearestPhase(orbit, project, target[0] * 100, target[1] * 100,
    p => p[2] < 0);
  assert.ok(result.phase !== null);
  assert.ok(result.distance < .01);
  vectorClose(position(orbit, result.phase), target);
  assert.equal(nearestPhase(orbit, project, 0, 0, () => false).phase, null);
});
