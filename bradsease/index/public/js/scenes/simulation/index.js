import { THREE } from '../../shared/three.js';
import {
  TAU, DEG, RADIUS, MAX_VEHICLES, MAX_STATIONS, wrap, normalize, dot,
  position, phaseAt, hasAccess, accessIntervals, restoreState,
  addVehicle, addStation, deleteVehicle, undo, nearestPhase,
} from './model.js';
import { colors, vector, line, ring, spacecraft, earth, stars, disposeObject, svg } from './art.js';

export function mount({ canvas, renderer, controls, signal, state: saved, invalidate = () => {},
  announce = () => {}, paused = false }) {
  const state = restoreState(saved);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, .1, 40);
  const raycaster = new THREE.Raycaster();
  const listeners = new AbortController();
  let width = 1, height = 1, scale = 90, disposed = false;
  let draft = null, selected = null, placing = false, focusedVehicle = null;
  let gesture = null, reticle = [0, 0], stationPoint = null, needsDraw = true;
  let dynamicDirty = true, notifyContacts = false;
  let contactPairs = new Set();
  const background = canvas.style.background;
  const oldTouchAction = canvas.style.touchAction;
  const oldCursor = canvas.style.cursor;
  const oldLabel = canvas.getAttribute('aria-label');
  const oldTabIndex = canvas.getAttribute('tabindex');
  canvas.style.background = 'radial-gradient(ellipse at 48% 44%, #202346 0%, #0b0d1b 72%)';
  canvas.style.touchAction = 'none';
  canvas.tabIndex = 0;
  renderer.setClearColor(0x0b0d1b, 0);

  scene.add(new THREE.AmbientLight(0xa6afff, 1.3));
  const sun = new THREE.DirectionalLight(0xcdd4ff, 2.2);
  sun.position.set(3, 4, 5);
  scene.add(sun);
  const world = earth();
  scene.add(world.group, stars());
  const scenario = new THREE.Group();
  const previewGroup = new THREE.Group();
  scene.add(scenario, previewGroup);
  const trackObjects = [];
  const craftObjects = new Map();
  const stationObjects = new Map();
  let previewObject = null;
  let targets = new Map();
  const highlight = ring();
  scene.add(highlight);
  highlight.visible = false;
  const placement = new THREE.Group();
  const placementRing = ring(.065);
  placement.add(placementRing);
  placement.add(line([[-.095, 0, 0], [-.04, 0, 0]], colors.amber));
  placement.add(line([[.04, 0, 0], [.095, 0, 0]], colors.amber));
  placement.add(line([[0, -.095, 0], [0, -.04, 0]], colors.amber));
  placement.add(line([[0, .04, 0], [0, .095, 0]], colors.amber));
  placement.visible = false;
  scene.add(placement);
  const linkGeometry = new THREE.CylinderGeometry(1, 1, 1, 7);
  const links = new THREE.InstancedMesh(linkGeometry, new THREE.MeshBasicMaterial({
    color: colors.amber,
  }), (MAX_VEHICLES + 1) * MAX_STATIONS);
  links.count = 0;
  links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  links.frustumCulled = false;
  scene.add(links);
  const linkMatrix = new THREE.Matrix4(), linkRotation = new THREE.Quaternion();
  const north = new THREE.Vector3(0, 1, 0);

  const style = document.createElement('style');
  style.textContent = `
    .simulation-tools{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;max-width:calc(100vw - 32px)}
    .simulation-tools button{min-width:44px;min-height:44px}
    .simulation-tools svg{width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:1.45;stroke-linecap:round;stroke-linejoin:round;flex:none}
    .simulation-tools .simulation-sliders{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 16px}
    .simulation-tools label{display:inline-flex;align-items:center;gap:9px;min-height:44px}
    .simulation-tools input{width:112px;accent-color:#a6afff}
    .simulation-tools .simulation-separator{height:24px;width:1px;margin:0 5px;background:#41496b;flex:none}
    .simulation-targets{position:fixed;inset:0;pointer-events:none;z-index:3}
    .simulation-targets button{position:absolute;transform:translate(-50%,-50%);width:44px;height:44px;min-width:44px;min-height:44px;border:1px solid transparent!important;border-radius:50%;background:transparent!important;color:#ffcf8e;pointer-events:auto;padding:0;cursor:pointer}
    .simulation-targets button:hover{border-color:#ffcf8e!important}
    .simulation-targets button:focus-visible{outline:2px solid #a6afff;outline-offset:3px}
    .simulation-targets button[hidden]{display:none!important}
    @media(max-width:560px){.simulation-tools .simulation-sliders{flex-basis:100%}}
    @media(max-width:440px){.simulation-tools input{width:94px}.simulation-tools .simulation-sliders{gap:4px 10px}}
  `;
  const tools = document.createElement('div');
  tools.className = 'simulation-tools';
  const targetLayer = document.createElement('div');
  targetLayer.className = 'simulation-targets';
  targetLayer.setAttribute('role', 'group');
  targetLayer.setAttribute('aria-label', 'Visible spacecraft');
  controls.append(style, tools);
  canvas.after(targetLayer);

  const request = () => { needsDraw = true; dynamicDirty = true; invalidate(); };
  function listen(element, event, callback) {
    element.addEventListener(event, callback, { signal: listeners.signal });
  }
  function button(parent, icon, label, action, disabled = false) {
    const element = document.createElement('button');
    element.type = 'button';
    element.innerHTML = svg(icon);
    element.setAttribute('aria-label', label);
    element.title = label;
    element.disabled = disabled;
    element.onclick = action;
    parent.append(element);
    return element;
  }
  function focusCanvas() { canvas.focus({ preventScroll: true }); }
  function focusTool(label) {
    const target = [...tools.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label && !b.disabled);
    (target || canvas).focus({ preventScroll: true });
  }
  function canvasLabel() {
    canvas.setAttribute('aria-label', draft
      ? 'Choose spacecraft starting position. Arrow keys move along the orbit. Shift and arrows rotate the camera. Enter confirms. Escape cancels.'
      : placing
        ? 'Place ground station. Arrow keys move the surface reticle. Shift and arrows rotate the camera. Enter places. Escape cancels.'
        : 'Orbital simulation. Drag or use arrow keys to rotate Earth. Tab to a visible spacecraft to select it.');
    canvas.style.cursor = placing ? 'crosshair' : 'grab';
  }
  function slider(parent, key, icon, label, max) {
    const wrapper = document.createElement('label');
    wrapper.innerHTML = svg(icon);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0'; input.max = String(max); input.step = '1';
    input.value = String(Math.round(draft[key] / DEG));
    input.setAttribute('aria-label', label);
    const describe = () => input.setAttribute('aria-valuetext', `${input.value} degrees`);
    describe();
    input.oninput = () => {
      if (!draft) return;
      draft[key] = Number(input.value) * DEG;
      describe();
      rebuildPreview();
      shadeTracks();
      request();
    };
    wrapper.append(input);
    parent.append(wrapper);
  }
  function renderTools() {
    tools.replaceChildren();
    if (draft) {
      button(tools, 'close', 'Cancel spacecraft placement', cancel);
      button(tools, 'check', 'Confirm spacecraft', confirm);
      const sliders = document.createElement('div');
      sliders.className = 'simulation-sliders';
      slider(sliders, 'raan', 'raan', 'Right ascension of ascending node', 360);
      slider(sliders, 'inclination', 'inclination', 'Inclination', 180);
      tools.append(sliders);
    } else if (selected !== null) {
      button(tools, 'close', 'Close spacecraft panel', cancel);
      button(tools, 'trash', 'Delete selected spacecraft', () => {
        deleteVehicle(state, selected);
        selected = null;
        rebuild(); renderTools(); request();
        announce('Spacecraft deleted. Undo is available.');
        focusTool('Undo last change');
      });
    } else if (placing) {
      const station = button(tools, 'station', 'Place ground station', cancel);
      station.setAttribute('aria-pressed', 'true');
      button(tools, 'close', 'Cancel station placement', cancel);
      button(tools, 'check', 'Confirm ground station', placeStation, !stationPoint);
    } else {
      const station = button(tools, 'station', 'Place ground station', beginStation,
        state.stations.length >= MAX_STATIONS);
      station.setAttribute('aria-pressed', 'false');
      button(tools, 'satellite', 'Add spacecraft', beginVehicle, state.vehicles.length >= MAX_VEHICLES);
      const separator = document.createElement('span');
      separator.className = 'simulation-separator';
      separator.setAttribute('aria-hidden', 'true');
      tools.append(separator);
      button(tools, 'undo', 'Undo last change', () => {
        if (!undo(state)) return;
        rebuild(); renderTools(); request();
        announce('Last scenario change undone.');
        focusTool('Undo last change');
      }, !state.history.length);
    }
    world.placementSurface.visible = placing;
    canvasLabel();
  }
  function aimStation() {
    raycaster.setFromCamera(new THREE.Vector2(...reticle), camera);
    const hit = raycaster.intersectObject(world.globe, false)[0];
    stationPoint = hit ? normalize(hit.point.toArray()) : null;
    placement.visible = placing && !!stationPoint;
    if (stationPoint) {
      placement.position.copy(vector(stationPoint).multiplyScalar(1.012));
      placement.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), vector(stationPoint));
    }
    const confirmButton = [...tools.querySelectorAll('button')].find(
      b => b.getAttribute('aria-label') === 'Confirm ground station');
    if (confirmButton) confirmButton.disabled = !stationPoint;
  }
  function rotate(dx, dy) {
    state.camera.longitude = wrap(state.camera.longitude + dx);
    state.camera.latitude = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, state.camera.latitude + dy));
    updateCamera();
    request();
  }
  function updateCamera() {
    const { longitude, latitude } = state.camera;
    camera.position.set(8 * Math.cos(latitude) * Math.cos(longitude),
      8 * Math.sin(latitude), -8 * Math.cos(latitude) * Math.sin(longitude));
    // This up vector stays defined exactly at either pole.
    camera.up.set(-Math.sin(latitude) * Math.cos(longitude), Math.cos(latitude),
      Math.sin(latitude) * Math.sin(longitude));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    world.halo.quaternion.copy(camera.quaternion);
    if (placing) aimStation();
    shadeTracks();
  }
  function beginStation() {
    if (state.stations.length >= MAX_STATIONS) return;
    clearGesture();
    selected = null; draft = null; placing = true; reticle = [0, 0];
    aimStation(); rebuild(); renderTools(); request(); focusCanvas();
    announce('Station placement. Rotate Earth, then tap its surface. Arrow keys move the reticle; Enter places.');
  }
  function beginVehicle() {
    if (state.vehicles.length >= MAX_VEHICLES) return;
    clearGesture();
    placing = false; selected = null;
    placement.visible = false;
    draft = { raan: wrap((30 + state.vehicles.length * 67) * DEG), inclination: 52 * DEG, phase: 0 };
    const a = position(draft, 0), b = position(draft, Math.PI / 2);
    const view = camera.position.toArray();
    draft.phase = wrap(Math.atan2(dot(b, view), dot(a, view)));
    rebuild(); renderTools(); request(); focusCanvas();
    announce('Spacecraft preview. Adjust orbit angles, then choose its starting position. Enter confirms.');
  }
  function confirm() {
    if (!draft) return;
    clearGesture();
    const result = addVehicle(state, draft);
    if (!result) return;
    draft = null;
    rebuild(); renderTools(); request();
    announce('Spacecraft added at the chosen starting position.');
    focusTool('Add spacecraft');
  }
  function placeStation() {
    if (!placing || !stationPoint) return;
    clearGesture();
    if (!addStation(state, stationPoint)) return;
    placing = false; placement.visible = false;
    rebuild(); renderTools(); request(); focusTool('Place ground station');
    announce('Ground station placed.');
  }
  function cancel() {
    if (!draft && !placing && selected === null) return false;
    clearGesture();
    const wasSelected = selected, wasDraft = !!draft;
    const message = draft || placing ? 'Placement canceled.' : 'Spacecraft panel closed.';
    draft = null; placing = false; selected = null;
    placement.visible = false;
    rebuild(); renderTools(); request();
    const target = targets.get(wasSelected);
    if (target && !target.hidden) target.focus({ preventScroll: true });
    else focusTool(wasDraft ? 'Add spacecraft' : 'Place ground station');
    announce(message);
    return true;
  }
  function selectVehicle(id) {
    if (draft || placing || !state.vehicles.some(v => v.id === id)) return;
    clearGesture();
    selected = id;
    rebuild(); renderTools(); request();
    focusTool('Close spacecraft panel');
    announce('Spacecraft selected.');
  }

  function addTrack(orbit, highlighted, dimmed, container = scenario) {
    const preview = container === previewGroup;
    const points = Array.from({ length: 361 }, (_, j) => position(orbit, j * TAU / 360));
    const track = line(points, colors.orbit);
    track.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(points.length * 3), 3));
    track.material.vertexColors = true;
    track.material.color.set(0xffffff);
    track.userData = { kind: 'orbit', highlighted, dimmed, preview };
    container.add(track); trackObjects.push(track);
    const intervals = accessIntervals(orbit, state.stations);
    for (const [start, end] of intervals) {
      if (end - start < 1e-7) continue;
      const count = Math.max(3, Math.ceil((end - start) * 90));
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: count + 1 },
        (_, j) => vector(position(orbit, start + (end - start) * j / count))));
      const geometry = new THREE.TubeGeometry(curve, count, .007, 6, false);
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(
        new Float32Array(geometry.attributes.position.count * 3), 3));
      const arc = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
      arc.userData = { kind: 'access', highlighted, dimmed, preview, radius: .007 };
      container.add(arc); trackObjects.push(arc);
    }
    updateTrackWidths();
  }
  function updateTrackWidths() {
    for (const object of trackObjects) {
      if (object.userData.kind !== 'access') continue;
      const radius = Math.max(.007, (object.userData.highlighted ? 1.6 : 1.4) / Math.max(1, scale));
      const delta = radius - object.userData.radius;
      if (Math.abs(delta) < 1e-9) continue;
      const attribute = object.geometry.attributes.position;
      const normals = object.geometry.attributes.normal;
      for (let j = 0; j < attribute.count; j++) {
        attribute.setXYZ(j, attribute.getX(j) + normals.getX(j) * delta,
          attribute.getY(j) + normals.getY(j) * delta, attribute.getZ(j) + normals.getZ(j) * delta);
      }
      attribute.needsUpdate = true;
      object.userData.radius = radius;
      object.geometry.computeBoundingSphere();
    }
  }
  function shadeTracks() {
    const view = camera.position.clone().normalize();
    for (const object of trackObjects) {
      const positions = object.geometry.attributes.position;
      const attribute = object.geometry.attributes.color;
      const base = new THREE.Color(object.userData.kind === 'access' ? colors.amber :
        object.userData.highlighted ? colors.pale : colors.orbit);
      for (let j = 0; j < positions.count; j++) {
        const near = positions.getX(j) * view.x + positions.getY(j) * view.y + positions.getZ(j) * view.z;
        const factor = (near < 0 ? .28 : object.userData.highlighted || object.userData.kind === 'access' ? 1 : .8) *
          (object.userData.dimmed ? .26 : 1);
        attribute.setXYZ(j, base.r * factor, base.g * factor, base.b * factor);
      }
      attribute.needsUpdate = true;
    }
  }
  function rebuildTargets() {
    for (const [id, target] of targets) {
      if (!state.vehicles.some(vehicle => vehicle.id === id)) {
        target.remove(); targets.delete(id);
      }
    }
    state.vehicles.forEach(vehicle => {
      if (targets.has(vehicle.id)) return;
      const target = document.createElement('button');
      target.type = 'button';
      target.hidden = true;
      target.setAttribute('aria-label', `Manage spacecraft ${vehicle.id}`);
      target.title = `Manage spacecraft ${vehicle.id}`;
      target.onclick = () => selectVehicle(vehicle.id);
      target.onfocus = () => { focusedVehicle = vehicle.id; request(); };
      target.onblur = () => { focusedVehicle = null; request(); };
      targetLayer.append(target);
      targets.set(vehicle.id, target);
    });
    if (draft || placing) for (const target of targets.values()) target.hidden = true;
  }
  function rebuildPreview() {
    // Slider input changes only the draft track/access geometry. Existing
    // stations, vehicles, materials and their tracks retain their GPU resources.
    for (let j = trackObjects.length - 1; j >= 0; j--) {
      if (trackObjects[j].userData.preview) trackObjects.splice(j, 1);
    }
    for (const child of [...previewGroup.children]) {
      if (draft && child === previewObject) continue;
      disposeObject(child); previewGroup.remove(child);
    }
    if (!draft) { previewObject = null; return; }
    if (!previewObject) {
      previewObject = spacecraft();
      previewGroup.add(previewObject);
    }
    addTrack(draft, true, false, previewGroup);
  }
  function rebuild() {
    disposeObject(scenario);
    scenario.clear();
    for (let j = trackObjects.length - 1; j >= 0; j--) {
      if (!trackObjects[j].userData.preview) trackObjects.splice(j, 1);
    }
    craftObjects.clear();
    stationObjects.clear();
    for (const station of state.stations) {
      const marker = new THREE.Group();
      const point = vector(station.position);
      const outer = ring(.06);
      marker.add(outer);
      marker.add(new THREE.Mesh(new THREE.SphereGeometry(.021, 12, 8),
        new THREE.MeshBasicMaterial({ color: colors.amber })));
      marker.position.copy(point.multiplyScalar(1.008));
      stationObjects.set(station.id, marker);
      scenario.add(marker);
    }
    for (const vehicle of state.vehicles) {
      const highlighted = selected === vehicle.id;
      addTrack(vehicle, highlighted, !!draft || (selected !== null && !highlighted));
      const object = spacecraft();
      scenario.add(object); craftObjects.set(vehicle.id, object);
    }
    rebuildPreview();
    rebuildTargets();
    shadeTracks();
    dynamicDirty = true;
  }
  function project(point) {
    const projected = vector(point).project(camera);
    return [(projected.x + 1) * width / 2, (1 - projected.y) * height / 2];
  }
  function visible(point) {
    const p = vector(point), view = camera.position.clone().normalize();
    const depth = p.dot(view);
    // An orthographic sight line intersects the unit sphere before a far object.
    return depth >= 0 || p.lengthSq() - depth * depth > 1.0001;
  }
  function refreshDynamic(notify = true) {
    let linkCount = 0;
    const visualScale = Math.max(1, 90 / Math.max(1, scale));
    for (const marker of stationObjects.values()) {
      marker.quaternion.copy(camera.quaternion);
      marker.scale.setScalar(visualScale);
    }
    const pairs = new Set();
    const all = draft ? [...state.vehicles, { ...draft, id: 'preview' }] : state.vehicles;
    const rect = canvas.getBoundingClientRect();
    for (const vehicle of all) {
      const preview = vehicle.id === 'preview';
      const point = position(vehicle, preview ? draft.phase : phaseAt(vehicle, state.time));
      const object = preview ? previewObject : craftObjects.get(vehicle.id);
      if (!object) continue;
      object.position.copy(vector(point));
      object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vector(normalize(point)));
      object.scale.setScalar(visualScale);
      const target = targets.get(vehicle.id);
      if (target) {
        const hidden = !!draft || placing || !visible(point);
        if (hidden && document.activeElement === target) focusCanvas();
        target.hidden = hidden;
        target.setAttribute('aria-pressed', String(selected === vehicle.id));
        if (!hidden) {
          const [x, y] = project(point);
          target.style.left = `${rect.left + x}px`;
          target.style.top = `${rect.top + y}px`;
        }
      }
      for (const station of state.stations) {
        if (!hasAccess(station.position, point)) continue;
        const key = `${vehicle.id}:${station.id}`;
        pairs.add(key);
        const start = vector(station.position).multiplyScalar(1.008);
        const end = vector(point);
        const direction = end.clone().sub(start);
        const length = direction.length();
        linkRotation.setFromUnitVectors(north, direction.normalize());
        const radius = .9 / Math.max(1, scale);
        linkMatrix.compose(start.add(end).multiplyScalar(.5), linkRotation,
          new THREE.Vector3(radius, length, radius));
        links.setMatrixAt(linkCount++, linkMatrix);
      }
    }
    if (notify) {
      const acquired = [...pairs].some(key => !contactPairs.has(key) && !key.startsWith('preview'));
      const lost = [...contactPairs].some(key => !pairs.has(key) && !key.startsWith('preview'));
      if (acquired) announce('Contact acquired.');
      else if (lost) announce('Contact lost.');
    }
    contactPairs = pairs;
    links.instanceMatrix.needsUpdate = true;
    links.count = linkCount;
    const highlightId = selected ?? focusedVehicle;
    const selectedVehicle = state.vehicles.find(v => v.id === highlightId);
    const point = draft ? position(draft, draft.phase) : selectedVehicle
      ? position(selectedVehicle, phaseAt(selectedVehicle, state.time)) : null;
    highlight.visible = !!point;
    if (point) {
      highlight.position.copy(vector(point));
      highlight.quaternion.copy(camera.quaternion);
      highlight.scale.setScalar(visualScale);
    }
    if (placing) aimStation();
  }

  function localPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }
  function aimFromPointer(point) {
    reticle = [point[0] / width * 2 - 1, 1 - point[1] / height * 2];
    aimStation(); request();
  }
  function moveDraft(point, maximum = Infinity) {
    if (!draft) return;
    const result = nearestPhase(draft, project, ...point, visible);
    if (result.phase !== null && result.distance <= maximum) {
      draft.phase = result.phase;
      request();
    }
  }
  listen(canvas, 'pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    const point = localPoint(event);
    const draftPoint = draft && position(draft, draft.phase);
    const projected = draftPoint && project(draftPoint);
    const handle = draftPoint && visible(draftPoint) &&
      Math.hypot(point[0] - projected[0], point[1] - projected[1]) <= 28;
    gesture = { id: event.pointerId, origin: point, last: point, dragged: false, handle };
    canvas.setPointerCapture(event.pointerId);
    focusCanvas();
    event.preventDefault();
  });
  function clearGesture() {
    const id = gesture?.id;
    gesture = null;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvasLabel();
  }
  function pointerMove(event) {
    if (!gesture) { if (placing && event.pointerType !== 'touch') aimFromPointer(localPoint(event)); return; }
    if (event.pointerId !== gesture.id) return;
    const point = localPoint(event);
    if (!gesture.dragged && Math.hypot(point[0] - gesture.origin[0], point[1] - gesture.origin[1]) < 5) return;
    gesture.dragged = true;
    canvas.style.cursor = 'grabbing';
    if (gesture.handle && draft) moveDraft(point);
    else rotate(-(point[0] - gesture.last[0]) / scale, (point[1] - gesture.last[1]) / scale);
    gesture.last = point;
    event.preventDefault();
  }
  function endPointer(event) {
    if (!gesture || event.pointerId !== gesture.id) return;
    const current = gesture;
    if (event.type === 'pointerup') {
      pointerMove(event);
      // Release capture before mode transitions can clear the current gesture.
      clearGesture();
      const point = localPoint(event);
      if (!current.dragged && placing) { aimFromPointer(point); placeStation(); }
      else if (!current.dragged && draft) moveDraft(point, current.handle ? Infinity : 22);
      else if (!current.dragged && !draft && !placing) {
        const hit = state.vehicles.map(vehicle => {
          const point3 = position(vehicle, phaseAt(vehicle, state.time));
          const [x, y] = project(point3);
          return { id: vehicle.id, distance: visible(point3) ? Math.hypot(x - point[0], y - point[1]) : Infinity };
        }).sort((a, b) => a.distance - b.distance)[0];
        if (hit && hit.distance <= 24) selectVehicle(hit.id);
      }
    }
    clearGesture();
  }
  listen(canvas, 'pointermove', pointerMove);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(canvas, type, endPointer);
  listen(canvas, 'blur', clearGesture);
  listen(canvas, 'keydown', event => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (step) {
      event.preventDefault();
      if (event.shiftKey || (!draft && !placing)) rotate(step[0] * .08, step[1] * .08);
      else if (draft) {
        draft.phase = wrap(draft.phase + (step[0] || step[1]) * 3 * DEG);
        request();
      } else if (placing) {
        // A mouse hover/tap can miss the globe. Return to a valid center before
        // keyboard motion rather than trapping the reticle outside the sphere.
        if (!stationPoint) { reticle = [0, 0]; aimStation(); }
        const next = [reticle[0] + step[0] * scale / width * .08,
          reticle[1] + step[1] * scale / height * .08];
        const old = reticle;
        reticle = next; aimStation();
        if (!stationPoint) { reticle = old; aimStation(); }
        request();
      }
    } else if (event.key === 'Enter' && (draft || placing)) {
      event.preventDefault();
      if (draft) confirm(); else placeStation();
    }
    // Escape is deliberately owned by the shell via escape(): it must cancel
    // editing before navigation, regardless of which native control has focus.
  });
  function resize(w, h) {
    if (gesture) clearGesture();
    width = Math.max(1, w); height = Math.max(1, h);
    // Reserve the tallest editor from entry, not from its current DOM size.
    const bottom = typeof getComputedStyle === 'function'
      ? parseFloat(getComputedStyle(controls).bottom) || 22 : 22;
    const reserve = width <= 560 ? Math.max(148, bottom + 118)
      : Math.max(84, bottom + 62, Math.min(148, height * .19));
    const availableHeight = Math.max(90, height - 2 * reserve);
    scale = Math.min(Math.max(90, width - 48), availableHeight) / (2 * (RADIUS + .25));
    camera.left = -width / (2 * scale); camera.right = width / (2 * scale);
    camera.top = height / (2 * scale); camera.bottom = -height / (2 * scale);
    camera.updateProjectionMatrix();
    updateTrackWidths(); updateCamera(); request();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    listeners.abort();
    signal?.removeEventListener('abort', dispose);
    if (gesture && canvas.hasPointerCapture(gesture.id)) canvas.releasePointerCapture(gesture.id);
    gesture = null;
    disposeObject(scene);
    scene.clear();
    targetLayer.remove(); tools.remove(); style.remove();
    canvas.style.background = background;
    canvas.style.touchAction = oldTouchAction;
    canvas.style.cursor = oldCursor;
    if (oldLabel === null) canvas.removeAttribute('aria-label'); else canvas.setAttribute('aria-label', oldLabel);
    if (oldTabIndex === null) canvas.removeAttribute('tabindex'); else canvas.setAttribute('tabindex', oldTabIndex);
  }
  signal?.addEventListener('abort', dispose, { once: true });
  updateCamera(); rebuild(); renderTools();
  return {
    resize,
    update(dt) {
      if (disposed) return false;
      if (!paused && Number.isFinite(dt) && dt > 0) {
        state.time += dt;
        dynamicDirty = true;
        notifyContacts = true;
        needsDraw = true;
      }
      return needsDraw;
    },
    draw() {
      if (disposed) return;
      if (dynamicDirty) {
        refreshDynamic(notifyContacts);
        dynamicDirty = false;
        notifyContacts = false;
      }
      renderer.render(scene, camera);
      needsDraw = false;
    },
    snapshot() { return JSON.parse(JSON.stringify(state)); },
    setPaused(value) { paused = !!value; if (paused) clearGesture(); },
    escape: cancel,
    dispose,
  };
}
