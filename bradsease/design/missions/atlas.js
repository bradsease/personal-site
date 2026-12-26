import { THREE as T, disposeTree } from '../../shared/three.js';
import { button } from '../../shared/controls.js';
import { drag, element, info, overlay, tool } from './common.js';
import { missions } from './data.js';

// Orthographic diagram in planet radii. Keep callouts on the near side of
// their paths. The two geostationary callouts share the same equatorial ring.
const destinations = {
  earth: {
    name: 'Earth', text: 'Four missions sweep across the poles. Farther out, weather satellites and communications relays follow Earth’s rotation.',
    tracks: {
      aqua: [1.32, .52, 64, 157], terra: [1.23, .38, 117, 175],
      goes: [1.66, .42, -9, 171], tdrss: [1.66, .42, -9, 9],
      ice: [1.28, .24, 108, 8], jpss: [1.39, .76, 67, 9],
    },
  },
  moon: {
    name: 'Moon', text: 'A path over both poles brings the entire lunar surface into view as the Moon turns beneath the spacecraft.',
    tracks: { lro: [1.23, .59, 70, 168] },
  },
  l2: {
    name: 'Sun–Earth L2', text: 'About 1.5 million kilometers beyond Earth, two infrared observatories circle the second Lagrange point with the Sun and Earth in the same direction.',
    tracks: { webb: [1.27, .71, 108, 211], roman: [.99, .52, 67, 29] },
  },
};

function planet(isMoon, invalidate) {
  const loader = new T.TextureLoader();
  const texture = file => loader.load(new URL('./textures/' + file + '.jpg', import.meta.url).href, invalidate);
  const day = texture(isMoon ? 'moon' : 'earth_daymap');
  const material = new T.ShaderMaterial({
    uniforms: {
      day: { value: day }, night: { value: isMoon ? day : texture('earth_nightmap') },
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
          surface += vec3(.17,.48,1.)*pow(rim,2.) + vec3(.54,.7,1.)*pow(rim,8.);
        }
        gl_FragColor = vec4(surface,1.);
      }`,
  });
  return new T.Mesh(new T.SphereGeometry(1, 96, 64), material);
}

function pathPoint([major, minor, tilt], degrees) {
  const a = T.MathUtils.degToRad(degrees), r = T.MathUtils.degToRad(tilt);
  const x = major * Math.cos(a), y = minor * Math.sin(a);
  return new T.Vector3(x*Math.cos(r) - y*Math.sin(r), -x*Math.sin(r) - y*Math.cos(r),
    Math.sqrt(major*major - minor*minor) * Math.sin(a));
}

function orbit(params) {
  const points = Array.from({ length: 241 }, (_, i) => pathPoint(params, i * 1.5));
  const line = new T.Line(new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({ color: 0xb4cfff, transparent: true, depthWrite: false }));
  const mover = new T.Mesh(new T.SphereGeometry(.012, 12, 8), new T.MeshBasicMaterial());
  line.add(mover);
  return line;
}

export function mount(ctx) {
  const { controls, canvas, state, invalidate, renderer, announce, signal } = ctx;
  const root = overlay(ctx, 'atlas');
  const credits = element(root, 'credits', 'a');
  credits.textContent = 'Textures · Solar System Scope';
  credits.href = new URL('./textures/credits.txt',import.meta.url);
  credits.target = '_blank';
  credits.rel = 'noopener';
  const sky = element(root, 'sky');
  const stars = element(root, "stars");
  stars.style.cssText = "position:absolute;z-index:-1;width:1px;height:1px";
  stars.style.boxShadow = Array.from({ length: 880 }, (_, i) =>
    `${Math.random()*100}vw ${Math.random()*100}vh ${i%3}px ${i%19 ? 0 : .6}px #d4e5ff${i%4 ? "88" : "ee"}`).join(",");
  const dots = element(root, 'callouts');
  const caption = element(root, 'caption');
  const content = element(caption, 'copy');
  const back = tool('All missions here', 'left', () => select(null), '<span>Overview</span>');
  caption.append(back);
  const world = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 30);
  camera.position.z = 10;
  const earth = planet(false, invalidate), moon = planet(true, invalidate);
  world.add(earth, moon);
  const tracks = new T.Group();
  world.add(tracks);
  const choices = {};
  let place = state?.place ?? 'earth', selected = state?.selected ?? null;
  let spin = state?.spin ?? -0.42, pitch = state?.pitch ?? .22, elapsed = state?.elapsed ?? 0;
  let width, height, labels = [];

  function emphasize(id) {
    for (const { key, node, line } of labels) {
      const hot = key === id || (['goes', 'tdrss'].includes(key) && ['goes', 'tdrss'].includes(id));
      line.material.color.set(hot ? 0xffca7e : 0xb4cfff);
      line.material.opacity = hot ? 1 : id ? .23 : .62;
      line.children[0].material.color.copy(line.material.color);
      node.setAttribute('aria-pressed', key === selected);
    }
    invalidate();
  }
  function select(key) {
    selected = key;
    const dest = destinations[place];
    if (key) info(content, key);
    else content.innerHTML = `<div class="eyebrow">Mission atlas <i></i> 0${labels.length} ${labels.length === 1 ? 'mission' : 'missions'}</div>
      <h1>${dest.name}</h1><p>${dest.text}</p><div class="hint">Select a mission on the map</div>`;
    back.hidden = !key;
    announce(key ? missions[key].title : dest.name);
    emphasize(key);
  }
  function go(next, key = null) {
    place = next;
    root.dataset.place = place;
    for (const id in choices) choices[id].setAttribute('aria-pressed', id === place);
    earth.visible = place !== 'moon';
    moon.visible = place === 'moon';
    earth.scale.setScalar(place === 'l2' ? .23 : 1);
    earth.position.x = place === 'l2' ? -1.29 : 0;
    disposeTree(tracks);
    tracks.clear();
    dots.replaceChildren();
    labels = Object.entries(destinations[place].tracks).map(([id, params]) => {
      const node = button(missions[id].name, `<b></b><span>${missions[id].name}</span>`,
        () => select(id === selected ? null : id));
      const point = pathPoint(params, params[3]);
      node.className = point.x < 0 ? 'west' : 'east';
      node.dataset.id = id;
      node.onpointerenter = () => emphasize(id);
      node.onpointerleave = () => emphasize(selected);
      dots.append(node);
      const line = orbit(params);
      tracks.add(line);
      return { key: id, node, point, line, params };
    });
    select(key);
    if (width) resize(width, height);
  }
  for (const [id, dest] of Object.entries(destinations)) {
    choices[id] = tool(dest.name, id, () => go(id), id === 'l2' ? 'L2' : dest.name);
    controls.append(choices[id]);
  }
  go(place, selected);
  drag(ctx, (x, y) => {
    spin += x * .009;
    pitch = T.MathUtils.clamp(pitch + y * .009, -1.45, 1.45);
  });
  canvas.addEventListener('keydown', e => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') spin += e.key === 'ArrowRight' ? .2 : -.2;
    else pitch = T.MathUtils.clamp(pitch + (e.key === 'ArrowDown' ? .2 : -.2), -1.45, 1.45);
    invalidate();
  }, { signal });
  function resize(w,h) {
    width = w; height = h;
    const narrow = (w <= 760 && h > w) || h > w * 1.04;
    root.classList.toggle('stacked', narrow);
    const x = w * (narrow ? .5 : .636);
    const y = narrow ? (h - 210) * .5 : h * .48;
    const r = Math.min(narrow ? (w - x - 14) / 1.84 : (w * .286 - 20) / 1.66, (y - 66) / 1.46);
    const radius = Math.max(38, r);
    Object.assign(camera, { left: -x/radius, right: (w-x)/radius, top: y/radius, bottom: (y-h)/radius });
    camera.updateProjectionMatrix();
    sky.style.cssText = `left:${x}px;top:${y}px;width:${radius*2}px`;
    for (const { node, point } of labels) {
      const px = x + radius*point.x, py = y - radius*point.y;
      node.style.left = px + 'px';
      node.style.top = py + 'px';
      node.classList.remove('inset');
      const available = point.x < 0 ? px - (narrow ? 4 : w * .34) : w - px;
      node.classList.toggle('inset', available < node.offsetWidth - 12);
    }
  }
  return {
    resize, update(dt) { elapsed += dt; spin += .033*dt; return true; },
    draw() {
      earth.rotation.set(pitch, spin, .16, 'ZXY');
      moon.rotation.set(pitch, spin - 1.3, 0);
      labels.forEach(({ line, params }, i) => {
        line.children[0].position.copy(pathPoint(params, params[3]+42+elapsed*(6+i)));
      });
      renderer.render(world, camera);
    },
    escape() { if (!selected) return false; select(null); return true; },
    snapshot: () => ({ place, selected, spin, pitch, elapsed }),
    dispose() {
      for (const globe of [earth, moon]) {
        for (const uniform of Object.values(globe.material.uniforms)) uniform.value.dispose?.();
      }
      disposeTree(world);
    },
  };
}
