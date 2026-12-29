import type { Scene, SceneContext } from '../../shared/scene.js';
import type { MissionId } from './data.js';
import { THREE as T, disposeTree, setRenderArea } from '../../shared/three.js';
import { button } from '../../shared/controls.js';
import { drag, element, tool } from './common.js';
import { missions } from './data.js';
import {
  atDay,
  days,
  earth,
  epoch,
  isForecast,
  moon,
  orbits,
  position,
  rad,
  tau,
  trajectory,
} from './orbits.js';

type Place = keyof typeof views;
interface View extends Pose {
  name: string;
  title: string;
  unit: number;
  rate: number;
  text: string;
  labels: Partial<Record<MissionId, number>>;
}
interface Pose {
  yaw: number;
  pitch: number;
}
interface State {
  place: Place;
  selected: MissionId | null;
  clocks: Record<Place, number>;
  poses: Partial<Record<Place, Pose>>;
}
interface Label {
  key: MissionId;
  node: HTMLButtonElement;
  leader: HTMLDivElement;
  points: T.Vector3[];
  line: T.Line<T.BufferGeometry, T.LineBasicMaterial>;
  marker: T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>;
  angle: number;
  x: number;
  y: number;
}

// Each view has a single linear scale, an initial camera pose and a clock rate.
// Label angles are screen layout preferences only, never orbital elements.
const views = {
  earth: {
    name: 'LEO',
    title: 'LEO',
    unit: earth.radius,
    rate: 110,
    yaw: 13,
    pitch: 16,
    text: 'Five missions trace near-polar paths. Aqua and Aura fly in close formation, while Terra crosses the equator in the morning.',
    labels: { ice: -146, terra: 142, aqua: -57, aura: -9, jpss: 58 },
  },
  geo: {
    name: 'GEO',
    title: 'GEO',
    unit: orbits.goes16.radius,
    rate: 1600,
    yaw: -1,
    pitch: 32,
    text: 'One orbit takes one turn of Earth. In this Earth-fixed view, GOES East and West hold their longitudes while TDRS-13 moves north and south.',
    labels: { goes17: 136, goes16: 76, tdrs13: -26 },
  },
  moon: {
    name: 'Moon',
    title: 'Moon',
    unit: moon.radius,
    rate: 130,
    yaw: -90,
    pitch: 11,
    text: 'LRO’s original mapping orbit passed over both poles only 50 km above the Moon. As the Moon rotated, each pass revealed a new strip of terrain.',
    labels: { lro: -56 },
  },
  l2: {
    name: 'L2',
    title: 'Sun–Earth L2',
    unit: 1000000,
    rate: 6,
    yaw: -49,
    pitch: 15,
    text: 'Webb and Roman trace different paths around L2, about 1.5 million km beyond Earth. Drag to explore the rotating Sun–Earth frame.',
    labels: { webb: -42, roman: 42 },
  },
} satisfies Record<string, View>;
function isPlace(id: string): id is Place {
  return Object.hasOwn(views, id);
}
function isMission(id: string): id is MissionId {
  return Object.hasOwn(missions, id);
}

const l2Offset = 0.42;
const colors: Record<MissionId, string> = {
  ice: '#76efff',
  terra: '#c0adff',
  aqua: '#84beff',
  aura: '#ff9fb9',
  jpss: '#8ef6c7',
  goes16: '#b0c9ff',
  goes17: '#b0c9ff',
  tdrs13: '#8ef6c7',
  lro: '#8ddfff',
  webb: '#b6acff',
  roman: '#77e9e5',
};

// Convert right-handed coordinates to Three's Y-up convention.
const point = ([x, y, z]: number[], unit: number, out = new T.Vector3()) =>
  out.set(x / unit, z / unit, -y / unit);

function planet(isMoon: boolean, invalidate: () => void) {
  const loader = new T.TextureLoader();
  const texture = (file: string) =>
    loader.load(
      new URL('./textures/' + file + '.jpg', import.meta.url).href,
      invalidate,
    );
  const day = texture(isMoon ? 'moon' : 'earth_daymap');
  const material = new T.ShaderMaterial({
    uniforms: {
      day: { value: day },
      night: { value: isMoon ? day : texture('earth_nightmap') },
      clouds: { value: isMoon ? day : texture('earth_clouds') },
      moon: { value: isMoon },
    },
    vertexShader: `varying vec3 n; varying vec2 coord;
      void main() {
        coord = uv; n = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 n; varying vec2 coord;
      uniform sampler2D day, night, clouds;
      uniform bool moon;
      void main() {
        vec3 normal = normalize(n);
        float light = dot(normal,normalize(vec3(-.94,.62,.26)));
        float rim = 1. - max(0.,normal.z);
        vec3 surface = texture2D(day,coord).rgb;
        if (moon) {
          surface *= vec3(1.2,1.22,1.36) * (.12 + 1.1 * sqrt(max(0.,light)));
          surface += vec3(.02,.024,.06);
        } else {
          float cloud = texture2D(clouds,coord).r;
          vec3 city = texture2D(night,coord).rgb;
          vec3 dark = city * vec3(1.35,1.18,.94) + vec3(.012,.025,.08);
          vec3 bright = mix(surface*vec3(.75,.96,1.26), vec3(1.), cloud*.91);
          bright = bright * (.46+.64*max(0.,light)) + vec3(.04,.12,.26);
          surface = mix(dark,bright,smoothstep(-.25,.38,light));
          float rim2 = rim*rim, rim4 = rim2*rim2;
          surface += vec3(.17,.48,1.)*rim2 + vec3(.54,.7,1.)*(rim4*rim4);
        }
        gl_FragColor = vec4(surface,1.);
      }`,
  });
  return new T.Mesh(new T.SphereGeometry(1, 96, 64), material);
}

export function mount(ctx: SceneContext<T.WebGLRenderer, State>): Scene<State> {
  const { controls, canvas, state, invalidate, renderer, announce, signal } =
    ctx;
  if (!canvas.parentNode) throw new Error('Missing mission viewport');
  const root = element(canvas.parentNode, 'atlas');
  signal.addEventListener('abort', () => root.remove(), { once: true });
  const credits = element(root, 'credits', 'a');
  credits.textContent = 'Textures · Solar System Scope';
  credits.href = new URL('./textures/credits.txt', import.meta.url).href;
  credits.target = '_blank';
  credits.rel = 'noopener';
  const sky = element(root, 'sky');
  const stars = element(root, 'stars');
  stars.style.cssText = 'position:absolute;z-index:-1;width:1px;height:1px';
  stars.style.boxShadow = Array.from(
    { length: 880 },
    (_, i) =>
      `${Math.random() * 100}vw ${Math.random() * 100}vh ${i % 3}px ${i % 19 ? 0 : 0.6}px #d4e5ff${i % 4 ? '88' : 'ee'}`,
  ).join(',');
  const dots = element(root, 'callouts');
  const caption = element(root, 'caption');
  const content = element(caption, 'copy');
  const back = tool(
    'All missions here',
    'left',
    () => select(null),
    '<span>Overview</span>',
  );
  caption.append(back);
  const forecastLabel = element(caption, 'forecast');
  forecastLabel.textContent = 'JPL forecast · ';
  const date = element(forecastLabel, 'forecast-date', 'span');
  const earthTag = element(root, 'earth-tag');
  earthTag.textContent = 'Earth';
  const l2Tag = element(root, 'l2-tag');
  l2Tag.textContent = 'L2';

  const world = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  camera.position.z = 10;
  const frame = new T.Group();
  const globe = planet(false, invalidate),
    lunar = planet(true, invalidate);
  const tracks = new T.Group();
  frame.add(globe, lunar, tracks);
  world.add(frame);
  const choices: Record<string, HTMLButtonElement> = {};
  const clocks = state?.clocks ?? { earth: 0, geo: 0, moon: 0, l2: 0 };
  const poses = state?.poses ?? {};
  let place: Place,
    view: View,
    pose: Pose,
    selected: MissionId | null,
    labels: Label[],
    axis: T.Line;
  let width: number,
    height: number,
    cx: number,
    cy: number,
    scale: number,
    extent: number;
  let lastDay = -1,
    linksDirty = true;

  function emphasize(id: MissionId | null) {
    for (const item of labels) {
      const { key, line, marker, node } = item;
      const active = key === id;
      line.material.color.set(active ? '#ffce87' : colors[key]);
      line.material.opacity = active ? 1 : id ? 0.25 : 0.84;
      line.renderOrder = active ? 2 : 1;
      marker.material.color.copy(line.material.color);
      item.leader.style.color = active ? '#ffce87' : colors[key];
      marker.scale.setScalar((active ? 5.5 : 3.5) / (scale || 1));
      node.setAttribute('aria-pressed', String(key === selected));
    }
    invalidate();
  }

  function select(key: MissionId | null) {
    selected = key;
    const mission = key && missions[key];
    if (key && mission) {
      const orbit = isForecast(key) ? null : orbits[key];
      const metrics = orbit
        ? `<div class="metrics">${Math.round(orbit.altitude).toLocaleString('en-US')} km ${orbit.samples ? 'mean altitude' : 'altitude'} <i></i> ${orbit.inclination}° inclination</div>`
        : '<div class="metrics distance"></div>';
      content.innerHTML = `<div class="eyebrow">${mission.orbit} <i></i> ${mission.year}</div>
        <h1>${mission.name}</h1><h2>${mission.title}</h2><p>${mission.text}</p>${metrics}`;
    } else {
      content.innerHTML = `<div class="eyebrow">Mission atlas <i></i> ${labels.length} ${labels.length === 1 ? 'mission' : 'missions'}</div>
        <h1>${view.title}</h1><p>${view.text}</p>
        <div class="hint">Nominal orbits · Select a mission</div>`;
    }
    back.hidden = !key;
    announce(mission?.title ?? view.title);
    emphasize(key);
  }

  function go(next: Place, key: MissionId | null = null) {
    place = next;
    view = views[next];
    pose = poses[next] ??= { yaw: view.yaw * rad, pitch: view.pitch * rad };
    root.dataset.place = place;
    for (const id in choices)
      choices[id].setAttribute('aria-pressed', String(id === place));
    forecastLabel.hidden = earthTag.hidden = l2Tag.hidden = place !== 'l2';
    globe.visible = place !== 'moon';
    lunar.visible = !globe.visible;
    globe.scale.setScalar(earth.radius / view.unit);
    globe.position.set(0, 0, 0);
    disposeTree(tracks);
    tracks.clear();
    dots.replaceChildren();
    // Rotation preserves distance to the frame origin. Include the offset
    // Earth and its full forecast in the L2 view.
    const center = new T.Vector3(place === 'l2' ? -l2Offset : 0, 0, 0);
    extent = 0;
    if (place === 'l2') {
      for (const v of trajectory('earth'))
        extent = Math.max(
          extent,
          point(v, view.unit).distanceTo(center) + globe.scale.x,
        );
    }
    labels = Object.entries(view.labels).map(([id, angle]) => {
      if (!isMission(id)) throw new Error('Unknown mission ' + id);
      const node = button(
        missions[id].name,
        `<b></b><span>${missions[id].name}</span>`,
        () => select(id === selected ? null : id),
      );
      node.style.setProperty('--tint', colors[id]);
      node.onpointerenter = () => emphasize(id);
      node.onpointerleave = () => emphasize(selected);
      dots.append(node);
      const leader = element(dots, 'leader');
      const points = trajectory(id).map((v) => point(v, view.unit));
      for (const p of points) extent = Math.max(extent, p.distanceTo(center));
      const line = new T.Line(
        new T.BufferGeometry().setFromPoints(points),
        new T.LineBasicMaterial({ transparent: true, depthWrite: false }),
      );
      const marker = new T.Mesh(
        new T.SphereGeometry(1, 16, 12),
        new T.MeshBasicMaterial(),
      );
      line.add(marker);
      tracks.add(line);
      return {
        key: id,
        node,
        leader,
        points,
        line,
        marker,
        angle: angle * rad,
        x: 0,
        y: 0,
      };
    });
    if (place === 'earth' || place === 'moon') {
      // The equator gives the inclination readout a visible reference plane.
      const ring = Array.from({ length: 241 }, (_, i) => {
        const a = (tau * i) / 240;
        return new T.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(1.001);
      });
      const equator = new T.Line(
        new T.BufferGeometry().setFromPoints(ring),
        new T.LineDashedMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.45,
          dashSize: 0.032,
          gapSize: 0.022,
          depthWrite: false,
        }),
      );
      equator.computeLineDistances();
      tracks.add(equator);
    }
    if (place === 'l2') {
      axis = new T.Line(
        new T.BufferGeometry().setFromPoints([
          new T.Vector3(-1.6, 0, 0),
          new T.Vector3(),
        ]),
        new T.LineDashedMaterial({
          color: 0x889cca,
          dashSize: 0.027,
          gapSize: 0.024,
        }),
      );
      axis.computeLineDistances();
      tracks.add(axis);
    }
    select(key);
    if (width) resize(width, height);
  }
  for (const [id, dest] of Object.entries(views)) {
    if (!isPlace(id)) throw new Error('Unknown view ' + id);
    choices[id] = tool(dest.title, id, () => go(id), dest.name);
    controls.append(choices[id]);
  }
  go(state?.place ?? 'earth', state?.selected);

  function rotate(x: number, y: number) {
    linksDirty = true;
    pose.yaw += x * 0.009;
    pose.pitch = T.MathUtils.clamp(
      pose.pitch + y * 0.009,
      -Math.PI / 2,
      Math.PI / 2,
    );
    invalidate();
  }
  drag(ctx, rotate);
  canvas.addEventListener(
    'keydown',
    (e) => {
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        rotate(e.key === 'ArrowRight' ? 18 : -18, 0);
      else rotate(0, e.key === 'ArrowDown' ? 18 : -18);
    },
    { signal },
  );

  function resize(w: number, h: number) {
    width = w;
    height = h;
    linksDirty = true;
    const stacked = (w <= 760 && h > w) || h > w * 1.04;
    root.classList.toggle('stacked', stacked);
    cx = w * (stacked ? 0.5 : 0.655);
    const reserve = (h <= 670 ? 178 : 246) + (place === 'l2' ? 24 : 0);
    cy = stacked ? (h - reserve) / 2 : h * 0.48;
    const halfWidth = (stacked ? w / 2 : w * 0.31) - 10;
    const halfHeight = Math.min(cy - 75, h - cy - 94);
    scale = Math.max(
      44,
      Math.min(
        (halfWidth - (stacked ? 18 : 60)) / 1.23,
        (halfHeight - 19) / 1.24,
      ),
    );
    if (place === 'l2')
      scale = Math.max(
        50,
        Math.min(halfWidth / 1.23, (halfHeight - 15) / 1.13),
      );
    Object.assign(camera, {
      left: -cx / scale,
      right: (w - cx) / scale,
      top: cy / scale,
      bottom: (cy - h) / scale,
    });
    camera.updateProjectionMatrix();
    // Leave space for the 5.5 px selected marker and antialiasing.
    setRenderArea(renderer, w, h, cx, cy, scale * extent + 8);
    sky.style.cssText = `left:${cx}px;top:${cy}px;width:${scale * 2 * (place === 'geo' ? globe.scale.x : 1)}px`;
    sky.hidden = place === 'l2';
    emphasize(selected);
    for (const item of labels) {
      const { node, angle } = item;
      const side = Math.sign(Math.cos(angle));
      node.className = side < 0 ? 'west' : 'east';
      const reach = place === 'l2' ? 0.95 : 1.28;
      const dx = Math.min(
        halfWidth - node.offsetWidth + 20,
        scale * reach * Math.abs(Math.cos(angle)),
      );
      const dy = Math.min(
        halfHeight - 9,
        scale * reach * Math.abs(Math.sin(angle)),
      );
      item.x = side * dx;
      item.y = Math.sign(Math.sin(angle)) * dy;
      node.style.left = item.leader.style.left = cx + item.x + 'px';
      node.style.top = item.leader.style.top = cy + item.y + 'px';
    }
  }

  // Callouts identify paths. Keep names stable while the vehicles move.
  // Geosynchronous slots share a ring, so attach those leaders to vehicles.
  const projected = new T.Vector3();
  function link(item: Label) {
    let dx: number | undefined,
      dy: number | undefined,
      nearest = Infinity;
    const radius = place === 'l2' ? 0 : lunar.visible ? 1 : globe.scale.x;
    for (const p of place === 'geo' ? [item.marker.position] : item.points) {
      projected
        .copy(p)
        .applyQuaternion(tracks.quaternion)
        .applyQuaternion(frame.quaternion)
        .add(frame.position);
      const { x, y, z } = projected;
      if (place !== 'geo' && z < 0 && x * x + y * y < radius * radius) continue;
      const a = x * scale - item.x,
        b = -y * scale - item.y;
      if (a * a + b * b < nearest) {
        nearest = a * a + b * b;
        dx = a;
        dy = b;
      }
    }
    if (dx === undefined || dy === undefined) return;
    const { style } = item.leader;
    style.width = Math.sqrt(nearest) + 'px';
    style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
  }

  function forecast(day: number) {
    point(atDay('earth', day), view.unit, globe.position);
    const path = axis.geometry.attributes.position;
    path.setXYZ(0, globe.position.x, globe.position.y, globe.position.z);
    path.needsUpdate = true;
    const lengths = axis.geometry.attributes.lineDistance;
    lengths.setX(1, globe.position.length());
    lengths.needsUpdate = true;
    const earthCenter = projected
      .copy(globe.position)
      .applyQuaternion(frame.quaternion)
      .add(frame.position);
    earthTag.style.left = cx + scale * earthCenter.x + 'px';
    earthTag.style.top = cy - scale * earthCenter.y + 'px';
    if (linksDirty) {
      l2Tag.style.left = cx + scale * frame.position.x + 'px';
      l2Tag.style.top = cy - scale * frame.position.y + 'px';
    }
    const index = Math.floor(day);
    if (index !== lastDay) {
      lastDay = index;
      date.textContent = new Date(epoch + index * 86400000).toLocaleDateString(
        'en-GB',
        { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' },
      );
    }
    if (selected && isForecast(selected)) {
      const distance =
        Math.round(Math.hypot(...atDay(selected, day)) / 1000) * 1000;
      const output = content.querySelector('.distance');
      if (!output) throw new Error('Missing forecast distance');
      const text = distance.toLocaleString('en-US') + ' km from L2';
      if (output.textContent !== text) output.textContent = text;
    }
  }

  return {
    resize,
    update(dt) {
      clocks[place] += dt * view.rate;
      if (place === 'l2' && clocks.l2 > days) clocks.l2 = 0;
      return true;
    },
    draw() {
      const t = clocks[place];
      const l2 = place === 'l2';
      if (linksDirty) {
        frame.rotation.set(pose.pitch, pose.yaw, l2 ? 0 : 0.14, 'ZXY');
        // Rotate around a point between Earth and L2 to keep both in frame.
        frame.position
          .set(l2 ? l2Offset : 0, 0, 0)
          .applyQuaternion(frame.quaternion);
      }
      // GEO follows Earth. Rotate the inertial planes and spacecraft together
      // to keep the two GOES satellites fixed above their operating longitudes.
      tracks.rotation.y = place === 'geo' ? (-tau * t) / earth.rotation : 0;
      globe.rotation.y = place === 'earth' ? (tau * t) / earth.rotation : 0;
      if (lunar.visible) lunar.rotation.y = (tau * t) / moon.rotation;
      if (l2) forecast(t);
      for (const item of labels) {
        const v = isForecast(item.key)
          ? atDay(item.key, t)
          : position(orbits[item.key], t);
        point(v, view.unit, item.marker.position);
        // The two GOES slots are stationary in the Earth-fixed view.
        if (linksDirty || item.key === 'tdrs13') link(item);
      }
      linksDirty = false;
      renderer.render(world, camera);
    },
    escape() {
      if (!selected) return false;
      select(null);
      return true;
    },
    snapshot: () => ({ place, selected, clocks, poses }),
    dispose() {
      canvas.style.padding = '';
      disposeTree(world);
    },
  };
}
