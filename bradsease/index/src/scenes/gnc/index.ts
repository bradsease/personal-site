import type { Scene, SceneContext } from '../../shared/scene.js';
import type { MotionState, Model } from './dynamics.js';
import { svg, button, updateRangeFill } from '../../shared/controls.js';
import { bindCanvas } from '../../shared/canvas.js';
import { THREE, disposeTree, setRenderArea } from '../../shared/three.js';
import {
  TARGETS,
  createModel,
  selectTarget,
  advance,
  snapshot as modelSnapshot,
  rotate,
} from './dynamics.js';

type Vec3 = [number, number, number];
interface State extends MotionState {
  view: { yaw: number; pitch: number };
}
interface Tap {
  time: number;
  x: number;
  y: number;
}
interface Drag extends Tap {
  id: number;
  type: string;
  startX: number;
  startY: number;
  moved: boolean;
}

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

const turn = Math.PI * 2;
const hardwareScale = 1.16;
const beamStart = 1.085 * hardwareScale;
const beamLength = 3.5;
const beamRadius = 0.065;
const earthDistanceScale = 16;
const material = (
  color: number,
  extra: THREE.MeshPhongMaterialParameters = {},
) =>
  new THREE.MeshPhongMaterial({
    color,
    flatShading: true,
    shininess: 20,
    ...extra,
  });
const lineMaterial = (color: number, opacity = 1) =>
  new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
const vector = (values: number[]) => new THREE.Vector3(...values);
const line = (
  parent: THREE.Object3D,
  mat: THREE.LineBasicMaterial,
  points: number[][],
) => {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map(vector));
  const object = new THREE.Line(geometry, mat);
  parent.add(object);
  return object;
};
function createSpacecraft(scene: THREE.Scene) {
  function part(
    geometry: THREE.BufferGeometry,
    mat: THREE.Material,
    position: Vec3,
    edgeAngle: number | false = 1,
  ) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    vehicle.add(mesh);
    if (edgeAngle)
      mesh.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(geometry, edgeAngle),
          paleEdges,
        ),
      );
    return mesh;
  }
  const box = (
    size: Vec3,
    position: Vec3,
    mat: THREE.Material,
    edges?: number | false,
  ) => part(new THREE.BoxGeometry(...size), mat, position, edges);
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
  const busGeometry = new THREE.ExtrudeGeometry(busShape, {
    depth: 0.86,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 1,
    steps: 1,
  });
  busGeometry.translate(0, 0, -0.43);
  part(busGeometry, busMaterial, [0, 0, 0], 25);
  box([1.15, 0.17, 1.01], [0, -0.18, 0], goldMaterial);
  box([0.4, 0.3, 0.45], [-0.22, 0.75, -0.05], metalMaterial);
  box([0.43, 0.49, 0.035], [-0.24, 0.25, 0.49], metalMaterial);
  // Identical fittings share geometry and a draw call. The body scale below
  // applies to the instance translations as well as the surfaces.
  function fittings(
    geometry: THREE.BufferGeometry,
    mat: THREE.Material,
    positions: Vec3[],
  ) {
    const mesh = new THREE.InstancedMesh(geometry, mat, positions.length);
    const transform = new THREE.Matrix4();
    positions.forEach((position, i) =>
      mesh.setMatrixAt(i, transform.makeTranslation(...position)),
    );
    vehicle.add(mesh);
  }
  fittings(
    new THREE.BoxGeometry(0.31, 0.018, 0.02),
    darkMaterial,
    Array.from({ length: 7 }, (_, i) => [-0.24, 0.43 - i * 0.055, 0.517]),
  );
  fittings(
    new THREE.BoxGeometry(0.018, 0.15, 0.014),
    material(0xf0cda0),
    Array.from({ length: 10 }, (_, i) => [-0.53 + i * 0.118, -0.18, 0.515]),
  );
  const ribs: Vec3[] = [],
    bolts: Vec3[] = [];
  for (const side of [-1, 1]) {
    box([0.018, 0.71, 0.6], [side * 0.584, 0.15, 0], metalMaterial, false);
    for (let i = 0; i < 9; i++) ribs.push([side * 0.598, -0.09 + i * 0.065, 0]);
    for (const y of [-0.47, 0.46]) bolts.push([side * 0.43, y, 0.483]);
  }
  fittings(new THREE.BoxGeometry(0.02, 0.025, 0.52), darkMaterial, ribs);
  fittings(new THREE.SphereGeometry(0.026, 8, 6), darkMaterial, bolts);
  const bodyHardware = [...vehicle.children];
  const wingGridPoints = [];
  for (const side of [-1, 1]) {
    box([0.5, 0.13, 0.13], [side * 0.79, 0, 0], metalMaterial);
    for (const x of [0.65, 0.81, 0.96])
      box([0.035, 0.22, 0.21], [side * x, 0, 0], darkMaterial);
    line(vehicle, paleEdges, [
      [side * 0.6, -0.4, 0],
      [side * 1.01, -0.08, 0],
    ]);
    for (let segment = 0; segment < 3; segment++) {
      const x = side * (1.36 + segment * 0.75);
      box([0.72, 1.48, 0.055], [x, 0, 0], panelMaterial);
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
      new THREE.BufferGeometry().setFromPoints(wingGridPoints.map(vector)),
      panelGrid,
    ),
  );
  function cylinder(
    radius: number,
    length: number,
    position: Vec3,
    mat: THREE.Material,
  ) {
    const mesh = part(
      new THREE.CylinderGeometry(radius, radius, length, 24),
      mat,
      position,
      20,
    );
    mesh.rotation.x = Math.PI / 2;
    bodyHardware.push(mesh);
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
  const tip: Vec3 = [0.27, 1.25, -0.1];
  bodyHardware.push(
    line(vehicle, paleEdges, [[0.27, 0.6, -0.1], tip]),
    part(new THREE.SphereGeometry(0.035, 8, 6), busMaterial, tip, false),
  );
  for (const object of bodyHardware) {
    object.position.multiplyScalar(hardwareScale);
    object.scale.multiplyScalar(hardwareScale);
  }

  return vehicle;
}

// Exclude primitives beyond the horizon for the entire camera orbit. Only
// resize changes the orbit radius. Keep vertex buffers and index storage
// stable, including during dragging and when the toolbar reflows.
function horizonFilter(geometry: THREE.BufferGeometry, stride: number) {
  const positions = geometry.attributes.position;
  const source =
    geometry.index?.array ??
    Uint32Array.from({ length: positions.count }, (_, i) => i);
  const index = new THREE.BufferAttribute(source.slice(), 1);
  geometry.setIndex(index);
  const point = new THREE.Vector3();
  return (eye: THREE.Vector3, threshold: number) => {
    let count = 0;
    for (let i = 0; i < source.length; i += stride) {
      for (let j = 0; j < stride; j++) {
        point.fromBufferAttribute(positions, source[i + j]);
        if (point.dot(eye) < threshold) continue;
        for (let k = 0; k < stride; k++) index.array[count++] = source[i + k];
        break;
      }
    }
    geometry.setDrawRange(0, count);
    index.needsUpdate = true;
  };
}

function createEarth(scene: THREE.Scene) {
  const earth = new THREE.Group();
  earth.name = 'gnc-earth';
  const earthRadius = 63.5;
  earth.scale.setScalar(earthDistanceScale);
  earth.position.set(14 * earthDistanceScale, -65 * earthDistanceScale, 0);
  earth.rotation.set(-0.8, 0, -0.18);
  scene.add(earth);
  const earthGeometry = new THREE.SphereGeometry(earthRadius, 256, 128);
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
  const gridPoints: THREE.Vector3[] = [],
    gridRadius = earthRadius + 0.012;
  function addGrid(point: (t: number) => THREE.Vector3) {
    let previous = point(0);
    for (let i = 1; i <= 384; i++) {
      const next = point((i / 384) * turn);
      gridPoints.push(previous, next);
      previous = next;
    }
  }
  for (let latitude = -84; latitude <= 84; latitude += 4) {
    const phi = (latitude * Math.PI) / 180;
    const r = gridRadius * Math.cos(phi);
    addGrid(
      (t) =>
        new THREE.Vector3(
          r * Math.cos(t),
          gridRadius * Math.sin(phi),
          r * Math.sin(t),
        ),
    );
  }
  for (let longitude = 0; longitude < 180; longitude += 4) {
    const lambda = (longitude * Math.PI) / 180;
    addGrid(
      (t) =>
        new THREE.Vector3(
          gridRadius * Math.cos(t) * Math.cos(lambda),
          gridRadius * Math.sin(t),
          gridRadius * Math.cos(t) * Math.sin(lambda),
        ),
    );
  }
  const gridGeometry = new THREE.BufferGeometry().setFromPoints(gridPoints);
  earth.add(new THREE.LineSegments(gridGeometry, earthGrid));
  const atmosphere = new THREE.ShaderMaterial({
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
  });
  const halo = new THREE.Mesh(earthGeometry, atmosphere);
  halo.name = 'gnc-atmosphere';
  halo.scale.setScalar(1.022);
  earth.add(halo);

  const surface = horizonFilter(earthGeometry, 3);
  const grid = horizonFilter(gridGeometry, 2);
  let lastDistance: number | undefined;
  function placeEarth(distance: number) {
    if (distance === lastDistance) return;
    lastDistance = distance;
    // Homothety about the original camera preserves the limb exactly.
    earth.position.z = distance * (1 - earthDistanceScale);
    const eye = earth.position
      .clone()
      .multiplyScalar(-1 / earthDistanceScale)
      .applyQuaternion(earth.quaternion.clone().invert());
    // At tangency eye · normal = radius. Expand by the camera's full
    // travel from the origin, plus 0.06 radians for the elevated grid
    // and the angular span of a surface triangle. The halo shares the
    // surface index and its larger radius has a smaller visible cap.
    const threshold =
      earthRadius *
      (earthRadius - distance / earthDistanceScale - 0.06 * eye.length());
    surface(eye, threshold);
    grid(eye, threshold);
  }
  return { earth, placeEarth };
}

function addStars(scene: THREE.Scene) {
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
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(stars, 3),
  );
  const starField = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      color: C.pale,
      size: 2.4,
      transparent: true,
      opacity: 0.6,
      sizeAttenuation: true,
    }),
  );
  starField.name = 'gnc-stars';
  scene.add(starField);
  return starField;
}

function createGuides(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  model: Model,
  indicatorDistance: () => number,
) {
  const commandMaterial = new THREE.LineDashedMaterial({
    color: C.amber,
    dashSize: 0.065,
    gapSize: 0.09,
    transparent: true,
    opacity: 0.75,
  });
  const forward = [0, 0, 1];
  const command = line(scene, commandMaterial, [[0, 0, 0], forward]);
  command.name = 'gnc-command';
  command.computeLineDistances();
  const beam = line(scene, lineMaterial(C.focus, 0.9), [forward, [0, 0, 4.6]]);
  beam.name = 'gnc-beam';
  const beamGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(beamRadius, 0.015, 1, 12, 1, true),
    new THREE.ShaderMaterial({
      vertexShader:
        'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader:
        'varying vec2 v; void main(){ float a=pow(sin(v.x*3.14159265),2.)*.085*sin(v.y*3.14159265); gl_FragColor=vec4(.65,.69,1.,a); }',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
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
  function circle(
    parent: THREE.Object3D,
    mat: THREE.LineBasicMaterial,
    radius: number,
    segments: number,
  ) {
    const points = Array.from({ length: segments + 1 }, (_, i) => {
      const angle = (i / segments) * turn;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
    });
    return line(parent, mat, points);
  }
  const cue = (a: Vec3, b: Vec3) => line(reticle, reticleMaterial, [a, b]);
  circle(reticle, reticleMaterial, 0.19, 64);
  for (const sign of [-1, 1]) {
    cue([sign * 0.13, 0, 0], [sign * 0.29, 0, 0]);
    cue([0, sign * 0.13, 0], [0, sign * 0.29, 0]);
  }
  const lockMark = line(reticle, reticleMaterial, [
    [-0.09, 0, 0],
    [-0.02, -0.07, 0],
    [0.11, 0.09, 0],
  ]);
  const targetSymbol = new THREE.Group();
  reticle.add(targetSymbol);
  const sunSymbol = circle(targetSymbol, reticleMaterial, 0.07, 32);
  const starSymbol = line(targetSymbol, reticleMaterial, [
    [0, 0.1, 0],
    [0.025, 0.025, 0],
    [0.1, 0, 0],
    [0.025, -0.025, 0],
    [0, -0.1, 0],
    [-0.025, -0.025, 0],
    [-0.1, 0, 0],
    [-0.025, 0.025, 0],
    [0, 0.1, 0],
  ]);
  const dial = new THREE.Group();
  dial.name = 'gnc-dial';
  scene.add(dial);
  const dialMaterial = lineMaterial(C.focus, 0.18);
  circle(dial, dialMaterial, 1.85, 96);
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
      new THREE.BufferGeometry().setFromPoints(tickPoints),
      dialMaterial,
    ),
  );

  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  beamGlow.scale.set(1, beamLength, 1);
  const { position, lineDistance } = command.geometry.attributes;
  let renderedTarget = -1,
    renderedDistance = NaN;
  function aim(distance: number) {
    if (
      renderedTarget === model.target &&
      Math.abs(distance - renderedDistance) <= 1e-9
    )
      return;
    reticle.position
      .fromArray(TARGETS[model.target].direction)
      .multiplyScalar(distance);
    const { x, y, z } = reticle.position;
    position.setXYZ(1, x, y, z);
    position.needsUpdate = true;
    lineDistance.setX(1, distance);
    lineDistance.needsUpdate = true;
    command.geometry.computeBoundingSphere();
    renderedTarget = model.target;
    renderedDistance = distance;
  }
  return function update(viewChanged: boolean) {
    if (viewChanged || renderedTarget !== model.target)
      aim(indicatorDistance());
    // The physical boresight and command are both world-space geometry and
    // pass through exactly the same PerspectiveCamera and depth buffer.
    direction.fromArray(rotate(model.attitude, forward));
    const points = beam.geometry.attributes.position;
    beamGlow.position
      .copy(direction)
      .multiplyScalar(beamStart + beamLength / 2);
    beamGlow.quaternion.setFromUnitVectors(up, direction);
    const { x, y, z } = direction;
    const end = beamStart + beamLength;
    points.setXYZ(0, x * beamStart, y * beamStart, z * beamStart);
    points.setXYZ(1, x * end, y * end, z * end);
    points.needsUpdate = true;
    beam.geometry.computeBoundingSphere();
    reticle.quaternion.copy(camera.quaternion);
    dial.quaternion.copy(camera.quaternion);
    dial.position.copy(camera.position).normalize().multiplyScalar(-1);
    reticleMaterial.color.setHex(model.locked ? C.focus : C.amber);
    lockMark.visible = model.locked;
    targetSymbol.visible = !model.locked;
    sunSymbol.visible = model.target !== 2;
    starSymbol.visible = model.target === 2;
  };
}

function createToolbar(
  controls: HTMLElement,
  model: Model,
  binding: ReturnType<typeof bindCanvas>,
  announce: (message: string) => void,
  invalidate: () => void,
) {
  const { listen, signal } = binding;
  const style = document.createElement('style');
  style.textContent = `
    .gnc-setting{padding:0 8px}
    .gnc-setting input{min-height:44px}
    #scene-controls .gnc-fault[data-fault="true"] .gnc-fault-triangle{fill:#ff8b91;stroke:#ff8b91}
    #scene-controls .gnc-fault[data-fault="true"] .gnc-fault-bang{stroke:#12172b}
    @media(max-width:600px){
      .gnc-settings{flex-basis:100%;justify-content:center}
      .gnc-setting{padding:0 5px}
      #scene-controls .gnc-fault{padding:0 4px;margin:0 4px;gap:8px}
      #scene-controls .gnc-fault input{width:80px}
    }
    @media(max-width:540px){#scene-controls.gnc{width:294px}}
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
  const buttons = TARGETS.map(({ name, id }, index) => {
    const label = name + ' pointing';
    const target = button(
      label,
      svg(icons[id]),
      () => {
        selectTarget(model, index);
        syncControls();
        announce(label);
        invalidate();
      },
      signal,
    );
    target.style.minWidth = target.style.minHeight = '44px';
    targetControls.append(target);
    return target;
  });
  function setting(
    parent: HTMLElement,
    key: 'gain' | 'damping' | 'yEffectiveness',
    name: string,
  ) {
    const glyph = key === 'yEffectiveness' ? 'fault' : key;
    const label = document.createElement('label');
    label.className = 'gnc-setting';
    label.title = name;
    label.innerHTML = svg(icons[glyph]);
    const input = document.createElement('input');
    Object.assign(input, {
      type: 'range',
      min: '0',
      max: '100',
      step: '1',
      value: String(model[key]),
    });
    input.setAttribute('aria-label', name);
    function sync() {
      const value = model[key];
      let text = Math.round(value) + ' percent';
      if (glyph === 'fault') {
        const condition =
          value === 100
            ? 'normal'
            : value === 0
              ? 'total loss'
              : 'partial failure';
        text = `${value}% remaining control — ${condition}`;
        label.setAttribute('data-fault', String(value < 100));
        input.title = label.title = `${name}: ${text}`;
      }
      input.setAttribute('aria-valuetext', text);
      updateRangeFill(input);
    }
    sync();
    listen(input, 'input', () => {
      model[key] = Number(input.value);
      sync();
      invalidate();
    });
    label.append(input);
    parent.append(label);
    return { label, input };
  }
  // Match the keyboard order in both the wide and the wrapped toolbar.
  const fault = setting(
    controls,
    'yEffectiveness',
    'Y-axis actuator fault — remaining control',
  );
  fault.label.className += ' gnc-fault';
  listen(fault.input, 'change', () =>
    announce(`Y-axis actuator: ${fault.input.getAttribute('aria-valuetext')}`),
  );
  const settings = document.createElement('div');
  settings.className = 'gnc-settings control-group';
  controls.append(settings);
  setting(settings, 'gain', 'Response strength');
  setting(settings, 'damping', 'Damping');
  function syncControls() {
    buttons.forEach((button, index) =>
      button.setAttribute('aria-pressed', String(model.target === index)),
    );
  }
  syncControls();
  return syncControls;
}

export function mount({
  canvas,
  renderer,
  controls,
  signal,
  state,
  invalidate = () => {},
  announce = () => {},
  paused = false,
}: SceneContext<THREE.WebGLRenderer, State>): Scene<State> {
  const model = createModel(state);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 5000);
  let isPaused = Boolean(paused),
    width = 1,
    height = 1,
    cameraDistance = 11.1;
  const pitchLimit = (80 * Math.PI) / 180;
  const wrap = (angle: number) =>
    angle >= 0 && angle < turn ? angle : ((angle % turn) + turn) % turn;
  const clampPitch = (angle: number) =>
    Math.max(-pitchLimit, Math.min(pitchLimit, angle));
  const view = {
    yaw:
      state?.view && Number.isFinite(state.view.yaw) ? wrap(state.view.yaw) : 0,
    pitch:
      state?.view && Number.isFinite(state.view.pitch)
        ? clampPitch(state.view.pitch)
        : 0,
  };
  let viewChanged = true;
  let indicatorBottom = 1;
  let drag: Drag | null = null,
    lastTap: Tap | null = null;
  const vehicle = createSpacecraft(scene);
  const { earth, placeEarth } = createEarth(scene);
  const stars = addStars(scene);
  // Keep a single full-resolution copy of the distant scenery while the
  // camera is still. During orbit render everything directly in one pass.
  const background = document.createElement('canvas');
  const context = background.getContext('2d');
  if (context && canvas.parentNode) {
    background.setAttribute('aria-hidden', 'true');
    background.style.cssText = 'pointer-events:none;z-index:-1';
    background.hidden = true;
    canvas.parentNode.append(background);
    earth.traverse((object) => object.layers.set(1));
    stars.layers.set(1);
    scene.children.forEach((object) => {
      if (object instanceof THREE.Light) object.layers.enable(1);
    });
    camera.layers.enable(1);
  }
  const updateGuides = createGuides(scene, camera, model, indicatorDistance);
  const binding = bindCanvas(
    canvas,
    'Three-dimensional spacecraft pointing. Drag or use arrow keys to orbit the camera. Home, double-click or double-tap restores the original view. Use the Earth, Sun and star buttons to command a maneuver; adjust response strength, damping and remaining Y-axis control.',
  );
  const { listen } = binding;
  const syncControls = createToolbar(
    controls,
    model,
    binding,
    announce,
    invalidate,
  );
  canvas.style.cursor = 'grab';

  function applyCamera() {
    const horizontal = cameraDistance * Math.cos(view.pitch);
    camera.position.set(
      horizontal * Math.sin(view.yaw),
      cameraDistance * Math.sin(view.pitch),
      horizontal * Math.cos(view.yaw),
    );
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    viewChanged = true;
    invalidate();
  }
  function orbit(dx: number, dy: number) {
    view.yaw = wrap(view.yaw + dx);
    view.pitch = clampPitch(view.pitch + dy);
    applyCamera();
  }
  function resetView() {
    cancelGesture();
    view.yaw = 0;
    view.pitch = 0;
    applyCamera();
    announce('Camera view restored');
  }
  function releasePointer(id: number) {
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
    if (id !== null && id !== undefined) releasePointer(id);
  }
  function finishPointer(event: PointerEvent, cancelled = false) {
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
    if (drag || event.isPrimary === false || (event.button ?? 0) !== 0) return;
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
  function movePointer(event: PointerEvent, final = false) {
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
    if ((event.button ?? 0) !== 0) return;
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
    const arrows: Record<string, [number, number]> = {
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

  function resize(w: number, h: number) {
    if (binding.signal.aborted) return;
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
    placeEarth(cameraDistance);
    camera.setViewOffset(width, height, 0, height * offset, width, height);
    camera.updateProjectionMatrix();
    applyCamera();
  }
  function indicatorDistance() {
    const direction = vector(TARGETS[model.target].direction).applyQuaternion(
      camera.quaternion.clone().invert(),
    );
    const projection = camera.projectionMatrix.elements;
    const fx = projection[0],
      fy = projection[5];
    const xCenter = -projection[8],
      yCenter = -projection[9];
    const top = Math.min(86, height * 0.22);
    const limits = [
      [fx * direction.x, 1 - 28 / width - xCenter, fx],
      [-fx * direction.x, xCenter + 1 - 28 / width, fx],
      [fy * direction.y, 1 - (2 * top) / height - yCenter, fy],
      [-fy * direction.y, yCenter - 1 + (2 * indicatorBottom) / height, fy],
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
  function updateBackground() {
    if (!context || !background.parentNode) return;
    if (viewChanged && !background.hidden) {
      background.hidden = true;
      canvas.style.padding = '';
      renderer.setSize(width, height, false);
      camera.layers.enable(1);
    } else if (!viewChanged && !drag && background.hidden) {
      camera.layers.set(1);
      renderer.render(scene, camera);
      background.width = canvas.width;
      background.height = canvas.height;
      context.drawImage(canvas, 0, 0);
      background.hidden = false;
      camera.layers.set(0);
      // Enclose the entire 3D beam, even when it swings toward the camera.
      const radius = beamStart + beamLength + beamRadius;
      const projection = camera.projectionMatrix.elements;
      const extent =
        (height * projection[5] * radius) /
        (2 * Math.sqrt(cameraDistance ** 2 - radius ** 2));
      setRenderArea(
        renderer,
        width,
        height,
        width / 2,
        (height * (1 + projection[9])) / 2,
        extent + 2,
      );
    }
  }
  function draw() {
    if (binding.signal.aborted) return;
    vehicle.quaternion.fromArray(model.attitude);
    updateGuides(viewChanged);
    updateBackground();
    viewChanged = false;
    renderer.render(scene, camera);
  }
  function dispose() {
    if (binding.signal.aborted) return;
    controlsObserver?.disconnect();
    cancelGesture();
    background.remove();
    canvas.style.padding = '';
    binding.restore();
    disposeTree(scene);
    controls.replaceChildren();
  }
  // Entry can precede the shell revealing controls. Re-measure when they
  // become visible or reflow, rather than polling layout on animation frames.
  const controlsObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => resize(width, height))
      : null;
  controlsObserver?.observe(controls);
  signal?.addEventListener('abort', dispose, {
    once: true,
    signal: binding.signal,
  });
  if (signal?.aborted) dispose();
  return {
    resize,
    update(dt) {
      if (binding.signal.aborted || isPaused) return false;
      return advance(model, dt, syncControls, (index) =>
        announce(`${TARGETS[index].name} lock`),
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
