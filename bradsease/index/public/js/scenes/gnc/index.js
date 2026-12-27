import { THREE } from '../../shared/three.js';
import {
  TARGETS,
  createModel,
  selectTarget,
  advance,
  snapshot as modelSnapshot,
  rotate,
} from './dynamics.js';

const C = {
  focus: 0xa6afff,
  pale: 0xd9deff,
  amber: 0xffcf8e,
  panel: 0x35467c,
  dark: 0x11172c,
};
const icons = {
  earth:
    '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="3.5" ry="8"/><path d="M4 12h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  star: '<path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z"/>',
  gain: '<path d="M3 20h3c1-8 3-15 7-15h5m-4-3 4 3-4 3"/>',
  damping: '<path d="M2 13c2-15 4-15 6 0s3-10 5 0 3-5 5 0 3 0 4 0"/>',
  fault:
    '<path class="gnc-fault-triangle" d="M12 3 22 21H2Z"/><path class="gnc-fault-bang" stroke-width="2.2" d="M12 9v5m0 3v.1"/>',
};
const svg = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;

export function mount({
  canvas,
  renderer,
  controls,
  signal,
  state,
  invalidate = () => {},
  announce = () => {},
  paused = false,
}) {
  const model = createModel(state);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 5000);
  const resources = new Set();
  const disposers = [];
  let disposed = false,
    isPaused = Boolean(paused),
    width = 1,
    height = 1,
    cameraDistance = 11.1;
  const turn = Math.PI * 2,
    pitchLimit = (80 * Math.PI) / 180;
  const wrap = (angle) =>
    angle >= 0 && angle < turn ? angle : ((angle % turn) + turn) % turn;
  const clampPitch = (angle) =>
    Math.max(-pitchLimit, Math.min(pitchLimit, angle));
  const view = {
    yaw: Number.isFinite(state?.view?.yaw) ? wrap(state.view.yaw) : 0,
    pitch: Number.isFinite(state?.view?.pitch)
      ? clampPitch(state.view.pitch)
      : 0,
  };
  let viewRevision = 0,
    renderedView = -1,
    renderedDistance = NaN;
  let indicatorBottom = 1;
  let drag = null,
    lastTap = null;
  const canvasState = {
    label: canvas.getAttribute('aria-label'),
    tabindex: canvas.getAttribute('tabindex'),
    cursor: canvas.style.cursor,
    touchAction: canvas.style.touchAction,
  };
  const own = (value) => {
    resources.add(value);
    return value;
  };
  const material = (color, extra = {}) =>
    own(
      new THREE.MeshPhongMaterial({
        color,
        flatShading: true,
        shininess: 20,
        ...extra,
      }),
    );
  const lineMaterial = (color, opacity = 1) =>
    own(
      new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }),
    );
  const vector = (values) => new THREE.Vector3(...values);
  const line = (points, mat, parent = scene) => {
    const geometry = own(
      new THREE.BufferGeometry().setFromPoints(points.map(vector)),
    );
    const object = new THREE.Line(geometry, mat);
    parent.add(object);
    return object;
  };
  const box = (size, position, mat, parent, edges = true) => {
    const geometry = own(new THREE.BoxGeometry(...size));
    const object = new THREE.Mesh(geometry, mat);
    object.position.set(...position);
    parent.add(object);
    if (edges)
      object.add(
        new THREE.LineSegments(
          own(new THREE.EdgesGeometry(geometry)),
          paleEdges,
        ),
      );
    return object;
  };
  const paleEdges = lineMaterial(C.pale, 0.55);
  const panelGrid = lineMaterial(0xadb9e9, 0.4);
  const busMaterial = material(0xb7c2df);
  const darkMaterial = material(C.dark);
  const metalMaterial = material(0x7181aa);
  const goldMaterial = material(0xc5a475);
  const panelMaterial = material(C.panel);
  scene.add(new THREE.HemisphereLight(0xc1caff, 0x17152c, 0.95));
  const key = new THREE.DirectionalLight(0xe4e9ff, 2.9);
  key.position.set(-4, 7, 9);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9da8ff, 2);
  rim.position.set(2, -3, -5);
  scene.add(rim);

  // The entire vehicle, including cell grids and the optical barrel, rotates
  // under one body transform. Opaque meshes retain normal depth testing.
  const vehicle = new THREE.Group();
  vehicle.name = 'gnc-spacecraft';
  scene.add(vehicle);
  const busShape = new THREE.Shape();
  busShape.moveTo(-0.43, -0.61);
  for (const [x, y] of [
    [0.43, -0.61],
    [0.54, -0.5],
    [0.54, 0.5],
    [0.43, 0.61],
    [-0.43, 0.61],
    [-0.54, 0.5],
    [-0.54, -0.5],
  ])
    busShape.lineTo(x, y);
  busShape.closePath();
  const busGeometry = own(
    new THREE.ExtrudeGeometry(busShape, {
      depth: 0.86,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 1,
      steps: 1,
    }),
  );
  busGeometry.translate(0, 0, -0.43);
  const bus = new THREE.Mesh(busGeometry, busMaterial);
  bus.add(
    new THREE.LineSegments(
      own(new THREE.EdgesGeometry(busGeometry, 25)),
      paleEdges,
    ),
  );
  vehicle.add(bus);
  box([1.15, 0.17, 1.01], [0, -0.18, 0], goldMaterial, vehicle);
  box([0.4, 0.3, 0.45], [-0.22, 0.75, -0.05], metalMaterial, vehicle);
  box([0.43, 0.49, 0.035], [-0.24, 0.25, 0.49], metalMaterial, vehicle);
  for (let i = 0; i < 7; i++)
    box(
      [0.31, 0.018, 0.02],
      [-0.24, 0.43 - i * 0.055, 0.517],
      darkMaterial,
      vehicle,
      false,
    );
  const foilMaterial = material(0xf0cda0);
  for (let i = 0; i < 10; i++)
    box(
      [0.018, 0.15, 0.014],
      [-0.53 + i * 0.118, -0.18, 0.515],
      foilMaterial,
      vehicle,
      false,
    );
  for (const side of [-1, 1]) {
    box(
      [0.018, 0.71, 0.6],
      [side * 0.584, 0.15, 0],
      metalMaterial,
      vehicle,
      false,
    );
    for (let i = 0; i < 9; i++)
      box(
        [0.02, 0.025, 0.52],
        [side * 0.598, -0.09 + i * 0.065, 0],
        darkMaterial,
        vehicle,
        false,
      );
  }
  const boltGeometry = own(new THREE.SphereGeometry(0.026, 8, 6));
  for (const x of [-0.43, 0.43])
    for (const y of [-0.47, 0.46]) {
      const bolt = new THREE.Mesh(boltGeometry, darkMaterial);
      bolt.position.set(x, y, 0.483);
      vehicle.add(bolt);
    }
  const hardwareScale = 1.16;
  const bodyHardware = [...vehicle.children];
  const wingGridPoints = [];
  for (const side of [-1, 1]) {
    box([0.5, 0.13, 0.13], [side * 0.79, 0, 0], metalMaterial, vehicle);
    for (const x of [0.65, 0.81, 0.96])
      box([0.035, 0.22, 0.21], [side * x, 0, 0], darkMaterial, vehicle);
    line(
      [
        [side * 0.6, -0.4, 0],
        [side * 1.01, -0.08, 0],
      ],
      paleEdges,
      vehicle,
    );
    for (let segment = 0; segment < 3; segment++) {
      const x = side * (1.36 + segment * 0.75);
      box([0.72, 1.48, 0.055], [x, 0, 0], panelMaterial, vehicle);
      // Grid on both faces: the far wing can be hidden by the bus.
      for (const z of [-0.03, 0.03]) {
        for (let i = 1; i < 7; i++)
          wingGridPoints.push(
            [x - 0.36 + (i * 0.72) / 7, -0.74, z],
            [x - 0.36 + (i * 0.72) / 7, 0.74, z],
          );
        for (let i = 1; i < 13; i++)
          wingGridPoints.push(
            [x - 0.36, -0.74 + (i * 1.48) / 13, z],
            [x + 0.36, -0.74 + (i * 1.48) / 13, z],
          );
      }
    }
  }
  // One cached draw call for all fine cell lines rather than hundreds on phones.
  vehicle.add(
    new THREE.LineSegments(
      own(new THREE.BufferGeometry().setFromPoints(wingGridPoints.map(vector))),
      panelGrid,
    ),
  );
  function cylinder(radius, length, position, mat) {
    const geometry = own(
      new THREE.CylinderGeometry(radius, radius, length, 24),
    );
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(...position);
    vehicle.add(mesh);
    bodyHardware.push(mesh);
    mesh.add(
      new THREE.LineSegments(
        own(new THREE.EdgesGeometry(geometry, 20)),
        paleEdges,
      ),
    );
    return mesh;
  }
  cylinder(0.37, 0.6, [0, 0, 0.68], metalMaterial);
  for (const z of [0.49, 0.64, 0.79, 0.94])
    cylinder(0.385, 0.035, [0, 0, z], busMaterial);
  cylinder(0.4, 0.075, [0, 0, 1], busMaterial);
  cylinder(0.32, 0.012, [0, 0, 1.045], darkMaterial);
  cylinder(0.267, 0.015, [0, 0, 1.057], material(0x53669c, { shininess: 70 }));
  cylinder(
    0.214,
    0.016,
    [0, 0, 1.069],
    material(0x1f2c59, { shininess: 100, specular: 0xb5c9ff }),
  );
  cylinder(0.1, 0.09, [0.28, 0.31, 0.49], busMaterial);
  cylinder(0.065, 0.012, [0.28, 0.31, 0.544], darkMaterial);
  bodyHardware.push(
    line(
      [
        [0.27, 0.6, -0.1],
        [0.27, 1.25, -0.1],
      ],
      paleEdges,
      vehicle,
    ),
  );
  const antenna = new THREE.Mesh(
    own(new THREE.SphereGeometry(0.035, 8, 6)),
    busMaterial,
  );
  antenna.position.set(0.27, 1.25, -0.1);
  vehicle.add(antenna);
  bodyHardware.push(antenna);
  for (const object of bodyHardware) {
    object.position.multiplyScalar(hardwareScale);
    object.scale.multiplyScalar(hardwareScale);
  }

  const earth = new THREE.Group();
  earth.name = 'gnc-earth';
  const earthRadius = 63.5;
  const earthDistanceScale = 16;
  earth.scale.setScalar(earthDistanceScale);
  earth.position.set(14 * earthDistanceScale, -65 * earthDistanceScale, 0);
  earth.rotation.set(-0.8, 0, -0.18);
  scene.add(earth);
  const earthGeometry = own(new THREE.SphereGeometry(earthRadius, 256, 128));
  earth.add(
    new THREE.Mesh(
      earthGeometry,
      material(0x10182f, {
        emissive: 0x060917,
        shininess: 1,
        flatShading: false,
      }),
    ),
  );
  const earthGrid = lineMaterial(0x8290cf, 0.16);
  const gridPoints = [],
    gridRadius = earthRadius + 0.012;
  const addGrid = (points) => {
    for (let i = 1; i < points.length; i++)
      gridPoints.push(vector(points[i - 1]), vector(points[i]));
  };
  for (let latitude = -84; latitude <= 84; latitude += 4) {
    const phi = (latitude * Math.PI) / 180,
      points = [];
    for (let i = 0; i <= 384; i++) {
      const t = (i / 384) * Math.PI * 2;
      points.push([
        gridRadius * Math.cos(phi) * Math.cos(t),
        gridRadius * Math.sin(phi),
        gridRadius * Math.cos(phi) * Math.sin(t),
      ]);
    }
    addGrid(points);
  }
  for (let longitude = 0; longitude < 180; longitude += 4) {
    const lambda = (longitude * Math.PI) / 180,
      points = [];
    for (let i = 0; i <= 384; i++) {
      const t = (i / 384) * Math.PI * 2;
      points.push([
        gridRadius * Math.cos(t) * Math.cos(lambda),
        gridRadius * Math.sin(t),
        gridRadius * Math.cos(t) * Math.sin(lambda),
      ]);
    }
    addGrid(points);
  }
  earth.add(
    new THREE.LineSegments(
      own(new THREE.BufferGeometry().setFromPoints(gridPoints)),
      earthGrid,
    ),
  );
  const atmosphere = own(
    new THREE.ShaderMaterial({
      uniforms: {
        color: { value: new THREE.Color(C.focus) },
        radius: { value: earthRadius * earthDistanceScale },
        distanceScale: { value: earthDistanceScale },
      },
      vertexShader:
        'varying vec3 p; varying vec3 center; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); p=v.xyz; center=(modelViewMatrix*vec4(0.,0.,0.,1.)).xyz; gl_Position=projectionMatrix*v; }',
      fragmentShader: `uniform vec3 color; uniform float radius; uniform float distanceScale; varying vec3 p; varying vec3 center;
      void main(){ float edge=length(cross(normalize(p),center))-radius;
        edge/=distanceScale;
        float a=.8*exp(-pow(edge/.075,2.))+.34*exp(-pow(edge/.38,2.));
        gl_FragColor=vec4(color,min(.95,a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  const halo = new THREE.Mesh(earthGeometry, atmosphere);
  halo.name = 'gnc-atmosphere';
  halo.scale.setScalar(1.022);
  earth.add(halo);

  // Deterministic, local star geometry; no texture or remote data.
  let seed = 7349;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const stars = [];
  for (let i = 0; i < 1800; i++) {
    const y = random() * 2 - 1,
      longitude = random() * turn,
      radius = Math.sqrt(1 - y * y);
    stars.push(
      3500 * radius * Math.cos(longitude),
      3500 * y,
      3500 * radius * Math.sin(longitude),
    );
  }
  const starGeometry = own(new THREE.BufferGeometry());
  starGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(stars, 3),
  );
  const starField = new THREE.Points(
    starGeometry,
    own(
      new THREE.PointsMaterial({
        color: C.pale,
        size: 2.4,
        transparent: true,
        opacity: 0.6,
        sizeAttenuation: true,
      }),
    ),
  );
  starField.name = 'gnc-stars';
  scene.add(starField);

  const commandMaterial = own(
    new THREE.LineDashedMaterial({
      color: C.amber,
      dashSize: 0.065,
      gapSize: 0.09,
      transparent: true,
      opacity: 0.75,
    }),
  );
  const command = line(
    [
      [0, 0, 0],
      [0, 0, 1],
    ],
    commandMaterial,
  );
  command.name = 'gnc-command';
  const commandDistances = new THREE.Float32BufferAttribute([0, 1], 1);
  command.geometry.setAttribute('lineDistance', commandDistances);
  let renderedTarget = -1;
  const beam = line(
    [
      [0, 0, 1],
      [0, 0, 4.6],
    ],
    lineMaterial(C.focus, 0.9),
  );
  beam.name = 'gnc-beam';
  const beamGlow = new THREE.Mesh(
    own(new THREE.CylinderGeometry(0.065, 0.015, 1, 12, 1, true)),
    own(
      new THREE.ShaderMaterial({
        vertexShader:
          'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 v; void main(){ float a=pow(sin(v.x*3.14159265),2.)*.085*sin(v.y*3.14159265); gl_FragColor=vec4(.65,.69,1.,a); }',
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    ),
  );
  scene.add(beamGlow);
  const reticle = new THREE.Group();
  reticle.name = 'gnc-reticle';
  scene.add(reticle);
  const reticleMaterial = lineMaterial(C.amber);
  // A target cue is projected through the real camera but remains legible
  // over the surface it designates; spacecraft and rays retain normal depth.
  reticleMaterial.transparent = true;
  reticleMaterial.depthTest = false;
  reticleMaterial.depthWrite = false;
  const circlePoints = [];
  for (let i = 0; i <= 64; i++)
    circlePoints.push([
      Math.cos((i / 64) * Math.PI * 2) * 0.19,
      Math.sin((i / 64) * Math.PI * 2) * 0.19,
      0,
    ]);
  line(circlePoints, reticleMaterial, reticle);
  for (const sign of [-1, 1]) {
    line(
      [
        [sign * 0.13, 0, 0],
        [sign * 0.29, 0, 0],
      ],
      reticleMaterial,
      reticle,
    );
    line(
      [
        [0, sign * 0.13, 0],
        [0, sign * 0.29, 0],
      ],
      reticleMaterial,
      reticle,
    );
  }
  const lockMark = line(
    [
      [-0.09, 0, 0],
      [-0.02, -0.07, 0],
      [0.11, 0.09, 0],
    ],
    reticleMaterial,
    reticle,
  );
  const targetSymbol = new THREE.Group();
  reticle.add(targetSymbol);
  const sunSymbol = line(
    Array.from({ length: 33 }, (_, i) => [
      Math.cos((i / 32) * Math.PI * 2) * 0.07,
      Math.sin((i / 32) * Math.PI * 2) * 0.07,
      0,
    ]),
    reticleMaterial,
    targetSymbol,
  );
  const starSymbol = line(
    [
      [0, 0.1, 0],
      [0.025, 0.025, 0],
      [0.1, 0, 0],
      [0.025, -0.025, 0],
      [0, -0.1, 0],
      [-0.025, -0.025, 0],
      [-0.1, 0, 0],
      [-0.025, 0.025, 0],
      [0, 0.1, 0],
    ],
    reticleMaterial,
    targetSymbol,
  );
  const dial = new THREE.Group();
  dial.name = 'gnc-dial';
  scene.add(dial);
  const dialMaterial = lineMaterial(C.focus, 0.18);
  line(
    Array.from({ length: 97 }, (_, i) => [
      Math.cos((i / 96) * Math.PI * 2) * 1.85,
      Math.sin((i / 96) * Math.PI * 2) * 1.85,
      0,
    ]),
    dialMaterial,
    dial,
  );
  const tickPoints = [];
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    for (const radius of [1.9, i % 6 ? 1.94 : 2.01])
      tickPoints.push(
        new THREE.Vector3(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          0,
        ),
      );
  }
  dial.add(
    new THREE.LineSegments(
      own(new THREE.BufferGeometry().setFromPoints(tickPoints)),
      dialMaterial,
    ),
  );

  const style = document.createElement('style');
  style.textContent = `
    .gnc-targets{display:inline-flex;gap:2px}
    .gnc-setting{display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:0 8px}
    .gnc-setting input{width:96px;min-height:44px;accent-color:#a6afff;touch-action:pan-x}
    .gnc-setting svg{flex-shrink:0}
    #scene-controls .gnc-fault[data-fault="true"] .gnc-fault-triangle{fill:#ff8b91;stroke:#ff8b91}
    #scene-controls .gnc-fault[data-fault="true"] .gnc-fault-bang{stroke:#12172b}
    @media(max-width:600px){
      .gnc-settings{flex-basis:100%;justify-content:center}
      .gnc-setting{padding:0 5px;gap:6px}
      .gnc-setting input{width:86px}
      #scene-controls .gnc-fault{padding:0 4px;margin:0 4px;gap:8px}
      #scene-controls .gnc-fault input{width:80px}
    }
    @media(min-width:540px) and (max-width:680px) and (orientation:landscape){
      #scene-controls.gnc{width:max-content;flex-wrap:nowrap;gap:4px}
      #scene-controls.gnc .control-group{flex-wrap:nowrap;gap:2px}
      #scene-controls.gnc .gnc-settings{flex-basis:auto}
      #scene-controls.gnc .gnc-setting{padding:0 1px;margin:0;gap:5px}
      #scene-controls.gnc .gnc-setting input{width:72px;flex:0 0 72px}
    }`;
  controls.append(style);
  const targetControls = document.createElement('div');
  targetControls.className = 'gnc-targets control-group';
  targetControls.setAttribute('role', 'group');
  targetControls.setAttribute('aria-label', 'Pointing target');
  controls.append(targetControls);
  const listen = (element, event, handler) => {
    element.addEventListener(event, handler);
    disposers.push(() => element.removeEventListener(event, handler));
  };
  const buttons = TARGETS.map((target, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', `${target.name} pointing`);
    button.title = `${target.name} pointing`;
    button.style.minWidth = '44px';
    button.style.minHeight = '44px';
    button.innerHTML = svg(target.id);
    targetControls.append(button);
    listen(button, 'click', () => {
      selectTarget(model, index);
      syncControls();
      announce(`${target.name} pointing`);
      invalidate();
    });
    return button;
  });
  // DOM/focus order matches both layouts: targets, fault, gain, damping.
  // The compact first row holds targets + fault; the other two ranges wrap.
  const faultLabel = document.createElement('label');
  faultLabel.className = 'gnc-setting gnc-fault';
  faultLabel.innerHTML = svg('fault');
  const faultInput = document.createElement('input');
  faultInput.type = 'range';
  faultInput.min = '0';
  faultInput.max = '100';
  faultInput.step = '1';
  faultInput.value = String(model.yEffectiveness);
  const faultName = 'Y-axis actuator fault — remaining control';
  faultInput.setAttribute('aria-label', faultName);
  function syncFault() {
    const remaining = model.yEffectiveness;
    const condition =
      remaining === 100
        ? 'normal'
        : remaining === 0
          ? 'total loss'
          : 'partial failure';
    const description = `${remaining}% remaining control — ${condition}`;
    faultLabel.setAttribute('data-fault', String(remaining < 100));
    faultLabel.title = `${faultName}: ${description}`;
    faultInput.title = faultLabel.title;
    faultInput.setAttribute('aria-valuetext', description);
    faultInput.style.setProperty('--v', `${remaining}%`);
  }
  syncFault();
  listen(faultInput, 'input', () => {
    model.yEffectiveness = Number(faultInput.value);
    syncFault();
    invalidate();
  });
  listen(faultInput, 'change', () =>
    announce(`Y-axis actuator: ${faultInput.getAttribute('aria-valuetext')}`),
  );
  faultLabel.append(faultInput);
  controls.append(faultLabel);
  const settings = document.createElement('div');
  settings.className = 'gnc-settings control-group';
  controls.append(settings);
  for (const [key, name] of [
    ['gain', 'Response strength'],
    ['damping', 'Damping'],
  ]) {
    const label = document.createElement('label');
    label.className = 'gnc-setting';
    label.title = name;
    label.innerHTML = svg(key);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.value = String(model[key]);
    input.setAttribute('aria-label', name);
    const valueText = () => {
      input.setAttribute('aria-valuetext', `${Math.round(model[key])} percent`);
      input.style.setProperty('--v', `${model[key]}%`);
    };
    valueText();
    listen(input, 'input', () => {
      model[key] = Number(input.value);
      valueText();
      invalidate();
    });
    label.append(input);
    settings.append(label);
  }
  function syncControls() {
    buttons.forEach((button, index) =>
      button.setAttribute('aria-pressed', String(model.target === index)),
    );
  }
  syncControls();
  canvas.setAttribute(
    'aria-label',
    'Three-dimensional spacecraft pointing. Drag or use arrow keys to orbit the camera. Home, double-click or double-tap restores the original view. Use the Earth, Sun and star buttons to command a maneuver; adjust response strength, damping and remaining Y-axis control.',
  );
  canvas.setAttribute('tabindex', '0');
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';

  function applyCamera() {
    const horizontal = cameraDistance * Math.cos(view.pitch);
    camera.position.set(
      horizontal * Math.sin(view.yaw),
      cameraDistance * Math.sin(view.pitch),
      horizontal * Math.cos(view.yaw),
    );
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    viewRevision++;
    invalidate();
  }
  function orbit(dx, dy) {
    view.yaw = wrap(view.yaw + dx);
    view.pitch = clampPitch(view.pitch + dy);
    applyCamera();
  }
  function resetView() {
    cancelGesture();
    view.yaw = 0;
    view.pitch = 0;
    lastTap = null;
    applyCamera();
    announce('Camera view restored');
  }
  function releasePointer(id) {
    try {
      if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    } catch {
      /* The browser may already have released an aborted pointer. */
    }
  }
  function cancelGesture() {
    const id = drag?.id;
    drag = null;
    lastTap = null;
    canvas.style.cursor = 'grab';
    if (id != null) releasePointer(id);
  }
  function finishPointer(event, cancelled = false) {
    if (!drag || event.pointerId !== drag.id) return;
    if (!cancelled) movePointer(event, true);
    const ended = drag;
    drag = null;
    canvas.style.cursor = 'grab';
    if (
      !cancelled &&
      !ended.moved &&
      ended.type === 'touch' &&
      event.timeStamp - ended.time <= 320
    ) {
      if (
        lastTap &&
        event.timeStamp - lastTap.time < 350 &&
        Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 24
      )
        resetView();
      else
        lastTap = { time: event.timeStamp, x: event.clientX, y: event.clientY };
    } else lastTap = null;
    releasePointer(ended.id);
  }
  listen(canvas, 'pointerdown', (event) => {
    if (
      disposed ||
      drag ||
      event.isPrimary === false ||
      (event.button != null && event.button !== 0)
    )
      return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    drag = {
      id: event.pointerId,
      type: event.pointerType,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      time: event.timeStamp,
    };
    canvas.style.cursor = 'grabbing';
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      cancelGesture();
    }
  });
  function movePointer(event, final = false) {
    if (!drag || event.pointerId !== drag.id) return;
    if (!final && drag.type === 'mouse' && event.buttons === 0) {
      finishPointer(event, true);
      return;
    }
    event.preventDefault();
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4
    )
      return;
    drag.moved = true;
    lastTap = null;
    if (event.clientX === drag.x && event.clientY === drag.y) return;
    const scale = turn / Math.max(360, Math.min(width, height));
    orbit(-(event.clientX - drag.x) * scale, (event.clientY - drag.y) * scale);
    drag.x = event.clientX;
    drag.y = event.clientY;
  }
  listen(canvas, 'pointermove', movePointer);
  listen(canvas, 'pointerup', (event) => finishPointer(event));
  listen(canvas, 'pointercancel', (event) => finishPointer(event, true));
  listen(canvas, 'lostpointercapture', (event) => finishPointer(event, true));
  listen(canvas, 'blur', cancelGesture);
  listen(canvas, 'dblclick', (event) => {
    if (event.button != null && event.button !== 0) return;
    event.preventDefault();
    resetView();
  });
  listen(canvas, 'keydown', (event) => {
    if (
      event.target !== canvas ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const step = (Math.PI / 24) * (event.shiftKey ? 2 : 1);
    const arrows = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (event.key !== 'Home' && !arrows[event.key]) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Home') resetView();
    else orbit(...arrows[event.key]);
  });

  function resize(w, h) {
    if (disposed) return;
    cancelGesture();
    width = Math.max(1, w);
    height = Math.max(1, h);
    camera.aspect = width / height;
    // Fit a rotation-independent enclosing sphere, not the opening silhouette.
    // This keeps the camera fixed throughout arbitrary three-axis maneuvers.
    const radius = 3.4,
      tangent = Math.tan((43 * Math.PI) / 360);
    const compact = height < 500;
    cameraDistance = Math.max(
      compact ? 12.4 : 11.1,
      Math.hypot(radius, radius / (tangent * camera.aspect * 0.89)),
    );
    let offset = compact ? 0.1 : 0.065;
    indicatorBottom = height - (width < 600 ? 124 : 82);
    // One layout read per element on resize, never from draw/orbit/update.
    // This includes the real toolbar height, CSS wrapping and safe-area inset.
    const canvasRect = canvas.getBoundingClientRect?.();
    const controlsRect = controls.getBoundingClientRect?.();
    if (
      canvasRect?.height > 0 &&
      controlsRect?.height > 0 &&
      Number.isFinite(controlsRect.top)
    ) {
      indicatorBottom = Math.max(
        20,
        Math.min(
          height - 12,
          ((controlsRect.top - canvasRect.top) * height) / canvasRect.height -
            12,
        ),
      );
      let center = height * (0.5 - offset);
      if (center >= indicatorBottom - 12) {
        center = (12 + indicatorBottom) / 2;
        offset = 0.5 - center / height;
      }
      const verticalRoom =
        (2 * Math.min(center - 12, indicatorBottom - center)) / height;
      // 3.31 encloses all wing corners (maximum radius 3.304) and hardware.
      // Keep original framing whenever that bound already clears the toolbar.
      if (verticalRoom > 0)
        cameraDistance = Math.max(
          cameraDistance,
          Math.hypot(3.31, 3.31 / (tangent * verticalRoom)),
        );
    }
    // Homothety about the original camera preserves the original limb exactly,
    // but moves the entire Earth beyond every camera/spacecraft sight line.
    // It stays world-fixed while orbiting, giving the distant globe real parallax.
    earth.position.set(
      14 * earthDistanceScale,
      -65 * earthDistanceScale,
      cameraDistance * (1 - earthDistanceScale),
    );
    camera.setViewOffset(width, height, 0, height * offset, width, height);
    camera.updateProjectionMatrix();
    applyCamera();
  }
  function indicatorDistance() {
    const direction = vector(TARGETS[model.target].direction).applyQuaternion(
      camera.quaternion.clone().invert(),
    );
    const projection = camera.projectionMatrix.elements;
    const xCenter = -projection[8],
      yCenter = -projection[9];
    const top = Math.min(86, height * 0.22);
    const bottom = indicatorBottom;
    const limits = [
      [projection[0] * direction.x, 1 - 28 / width - xCenter, projection[0]],
      [-projection[0] * direction.x, xCenter + 1 - 28 / width, projection[0]],
      [
        projection[5] * direction.y,
        1 - (2 * top) / height - yCenter,
        projection[5],
      ],
      [
        -projection[5] * direction.y,
        yCenter - 1 + (2 * bottom) / height,
        projection[5],
      ],
    ];
    let distance = model.target === 0 ? 3.8 : 4.4;
    for (const [component, margin, focal] of limits) {
      const coefficient = component + margin * direction.z;
      if (coefficient > 0)
        distance = Math.min(
          distance,
          (margin * cameraDistance - focal * 0.29) / coefficient,
        );
    }
    return Math.max(0, distance);
  }
  function draw() {
    if (disposed) return;
    vehicle.quaternion.fromArray(model.attitude);
    if (renderedTarget !== model.target || renderedView !== viewRevision) {
      const distance = indicatorDistance();
      if (
        renderedTarget !== model.target ||
        Math.abs(distance - renderedDistance) > 1e-9
      ) {
        const end = TARGETS[model.target].direction.map(
          (value) => value * distance,
        );
        command.geometry.attributes.position.setXYZ(1, ...end);
        command.geometry.attributes.position.needsUpdate = true;
        commandDistances.setX(1, distance);
        commandDistances.needsUpdate = true;
        command.geometry.computeBoundingSphere();
        reticle.position.set(...end);
        renderedTarget = model.target;
        renderedDistance = distance;
      }
      renderedView = viewRevision;
    }
    // The physical boresight and command are both world-space geometry and
    // pass through exactly the same PerspectiveCamera and depth buffer.
    const origin = rotate(model.attitude, [0, 0, 1.085 * hardwareScale]);
    const boresight = rotate(model.attitude, [0, 0, 1]);
    beam.geometry.attributes.position.setXYZ(0, ...origin);
    beam.geometry.attributes.position.setXYZ(
      1,
      ...origin.map((value, i) => value + boresight[i] * 3.5),
    );
    beam.geometry.attributes.position.needsUpdate = true;
    beam.geometry.computeBoundingSphere();
    beamGlow.position.set(
      ...origin.map((value, i) => value + boresight[i] * 1.75),
    );
    beamGlow.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      vector(boresight),
    );
    beamGlow.scale.set(1, 3.5, 1);
    reticle.quaternion.copy(camera.quaternion);
    dial.quaternion.copy(camera.quaternion);
    dial.position.copy(camera.position).normalize().multiplyScalar(-1);
    reticleMaterial.color.setHex(model.locked ? C.focus : C.amber);
    lockMark.visible = model.locked;
    targetSymbol.visible = !model.locked;
    sunSymbol.visible = model.target !== 2;
    starSymbol.visible = model.target === 2;
    renderer.render(scene, camera);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const remove of disposers) remove();
    if (drag) {
      const id = drag.id;
      drag = null;
      releasePointer(id);
    }
    lastTap = null;
    for (const [attribute, value] of [
      ['aria-label', canvasState.label],
      ['tabindex', canvasState.tabindex],
    ]) {
      if (value == null) canvas.removeAttribute(attribute);
      else canvas.setAttribute(attribute, value);
    }
    canvas.style.cursor = canvasState.cursor;
    canvas.style.touchAction = canvasState.touchAction;
    for (const resource of resources) resource.dispose();
    style.remove();
    targetControls.remove();
    faultLabel.remove();
    settings.remove();
    signal?.removeEventListener('abort', dispose);
  }
  signal?.addEventListener('abort', dispose, { once: true });
  // Entry can precede the shell revealing controls. Re-measure when they
  // become visible or reflow, rather than polling layout on animation frames.
  const controlsObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (!disposed) resize(width, height);
        })
      : null;
  controlsObserver?.observe(controls);
  disposers.push(() => controlsObserver?.disconnect());
  if (signal?.aborted) dispose();
  return {
    resize,
    update(dt) {
      if (disposed || isPaused) return false;
      return advance(
        model,
        dt,
        () => syncControls(),
        (index) => announce(`${TARGETS[index].name} lock`),
      );
    },
    draw,
    snapshot: () => ({ ...modelSnapshot(model), view: { ...view } }),
    setPaused(value) {
      isPaused = Boolean(value);
    },
    escape: () => false,
    dispose,
  };
}
