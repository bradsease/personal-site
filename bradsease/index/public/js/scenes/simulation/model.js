// Distances are Earth radii, angles radians, and time synthetic seconds.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const RADIUS = 1.48;
export const PERIOD = 160;
export const ELEVATION = 5 * DEG;
export const MAX_VEHICLES = 5;
export const MAX_STATIONS = 8;
export const wrap = angle => angle >= 0 && angle < TAU ? angle : ((angle % TAU) + TAU) % TAU;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const normalize = a => {
  const length = Math.hypot(...a);
  return a.map(value => value / (length || 1));
};
export function position(orbit, phase) {
  const c = Math.cos(orbit.raan), s = Math.sin(orbit.raan);
  const u = Math.cos(phase), v = Math.sin(phase), i = orbit.inclination;
  return [
    RADIUS * (c * u - s * v * Math.cos(i)),
    RADIUS * v * Math.sin(i),
    -RADIUS * (s * u + c * v * Math.cos(i)),
  ];
}
export function phaseAt(vehicle, time) {
  return wrap(vehicle.phase + (time - vehicle.epoch) * TAU / PERIOD);
}
export function elevation(station, point) {
  const direction = point.map((value, axis) => value - station[axis]);
  return Math.asin(Math.max(-1, Math.min(1, dot(normalize(station), normalize(direction)))));
}
export const hasAccess = (station, point) => elevation(station, point) >= ELEVATION;

// Scan an entire period, then bisect rise/set independently for each station.
// Intervals are unwrapped in [0, 2π]; the seam may split an access opportunity.
export function accessIntervals(orbit, stations, samples = 240) {
  const intervals = [];
  for (const station of stations) {
    const fixed = station.position || station;
    const f = phase => elevation(fixed, position(orbit, phase)) - ELEVATION;
    const root = (a, b) => {
      const sign = f(a) >= 0;
      for (let j = 0; j < 32; j++) {
        const middle = (a + b) / 2;
        if ((f(middle) >= 0) === sign) a = middle;
        else b = middle;
      }
      return (a + b) / 2;
    };
    let start = f(0) >= 0 ? 0 : null;
    let previous = f(0) >= 0;
    for (let j = 1; j <= samples; j++) {
      const phase = TAU * j / samples;
      const active = f(phase) >= 0;
      if (active !== previous) {
        const crossing = root(phase - TAU / samples, phase);
        if (active) start = crossing;
        else { intervals.push([start, crossing]); start = null; }
      }
      previous = active;
    }
    if (start !== null) intervals.push([start, TAU]);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  // Union opportunities so overlapping stations don't double the arc brightness.
  return intervals.reduce((result, interval) => {
    const last = result[result.length - 1];
    if (last && interval[0] <= last[1] + 1e-8) last[1] = Math.max(last[1], interval[1]);
    else result.push([...interval]);
    return result;
  }, []);
}

const clone = value => JSON.parse(JSON.stringify(value));
export function initialState() {
  const vehicle = { id: 1, raan: 5 * DEG, inclination: 52 * DEG, phase: .65, epoch: 0 };
  return {
    time: 0, nextId: 3, vehicles: [vehicle],
    stations: [{ id: 2, position: normalize(position(vehicle, vehicle.phase)) }],
    history: [], camera: { longitude: 340 * DEG, latitude: 12 * DEG },
  };
}
export function restoreState(value) {
  if (!value || !Array.isArray(value.vehicles) || !Array.isArray(value.stations)) return initialState();
  const state = clone(value);
  if (!Number.isFinite(state.time) || !Number.isInteger(state.nextId) ||
      state.vehicles.length > MAX_VEHICLES || state.stations.length > MAX_STATIONS ||
      !state.vehicles.every(v => Number.isFinite(v.raan) && Number.isFinite(v.inclination) &&
        Number.isFinite(v.phase) && Number.isFinite(v.epoch)) ||
      !state.stations.every(s => Array.isArray(s.position) && s.position.length === 3 &&
        s.position.every(Number.isFinite))) return initialState();
  state.history = Array.isArray(state.history) ? state.history : [];
  state.camera = state.camera && Number.isFinite(state.camera.longitude) && Number.isFinite(state.camera.latitude)
    ? { longitude: wrap(state.camera.longitude), latitude: Math.max(-Math.PI / 2,
      Math.min(Math.PI / 2, state.camera.latitude)) } : { longitude: 340 * DEG, latitude: 12 * DEG };
  return state;
}
export function addVehicle(state, draft) {
  if (state.vehicles.length >= MAX_VEHICLES) return false;
  const vehicle = { id: state.nextId++, raan: wrap(draft.raan),
    inclination: Math.max(0, Math.min(Math.PI, draft.inclination)),
    phase: wrap(draft.phase), epoch: state.time };
  state.vehicles.push(vehicle);
  state.history.push({ type: 'addVehicle', item: clone(vehicle) });
  return vehicle;
}
export function addStation(state, point) {
  if (state.stations.length >= MAX_STATIONS) return false;
  const station = { id: state.nextId++, position: normalize(point) };
  state.stations.push(station);
  state.history.push({ type: 'addStation', item: clone(station) });
  return station;
}
export function deleteVehicle(state, id) {
  const index = state.vehicles.findIndex(vehicle => vehicle.id === id);
  if (index < 0) return false;
  const [item] = state.vehicles.splice(index, 1);
  state.history.push({ type: 'deleteVehicle', item: clone(item), index });
  return true;
}
export function undo(state) {
  const action = state.history.pop();
  if (!action) return false;
  if (action.type === 'addVehicle') state.vehicles = state.vehicles.filter(v => v.id !== action.item.id);
  if (action.type === 'addStation') state.stations = state.stations.filter(s => s.id !== action.item.id);
  if (action.type === 'deleteVehicle') state.vehicles.splice(action.index, 0, clone(action.item));
  return true;
}

// Find a phase from a projected orbit by minimizing screen distance. This does
// not change camera or time and is also used while the simulation is paused.
export function nearestPhase(orbit, project, x, y, visible = () => true) {
  let phase = null, distance = Infinity;
  const count = 720;
  for (let j = 0; j < count; j++) {
    const candidate = TAU * j / count;
    const point = position(orbit, candidate);
    if (!visible(point)) continue;
    const projected = project(point);
    const d = (projected[0] - x) ** 2 + (projected[1] - y) ** 2;
    if (d < distance) { distance = d; phase = candidate; }
  }
  return { phase, distance: Math.sqrt(distance) };
}
