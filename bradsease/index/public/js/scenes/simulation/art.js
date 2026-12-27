import { THREE } from '../../shared/three.js';

export const colors = { orbit: 0xa6afff, amber: 0xffcf8e, pale: 0xd9deff };
export const vector = point => new THREE.Vector3(...point);
export function line(points, color, opacity = 1) {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points.map(vector)),
    new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false }),
  );
}
export function disposeObject(object) {
  object.traverse(child => {
    if (child.isInstancedMesh) child.dispose();
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach(material => material?.dispose());
  });
}
export function spacecraft() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(.063, .074, .058),
    new THREE.MeshPhongMaterial({ color: 0xd9deff, flatShading: true, shininess: 30 }));
  group.add(body);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry),
    new THREE.LineBasicMaterial({ color: 0xf5f5ff }));
  body.add(edges);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(.095, .052, .006),
      new THREE.MeshPhongMaterial({ color: 0x59699f, flatShading: true, shininess: 15 }));
    wing.position.x = side * .092;
    group.add(wing);
    wing.add(new THREE.LineSegments(new THREE.EdgesGeometry(wing.geometry),
      new THREE.LineBasicMaterial({ color: 0xa6afff })));
    for (let j = -1; j <= 1; j++) {
      const grid = line([[j * .025, -.026, .004], [j * .025, .026, .004]], 0xa6afff, .55);
      wing.add(grid);
    }
  }
  return group;
}
export function ring(radius = .12, color = colors.amber) {
  return new THREE.Mesh(new THREE.TorusGeometry(radius, .006, 6, 56),
    new THREE.MeshBasicMaterial({ color, depthWrite: false }));
}

// Deliberately simplified, synthetic coastline silhouettes; no map service.
const land = [
  [[-168,70],[-135,72],[-112,58],[-85,53],[-55,48],[-64,28],[-80,25],[-90,14],[-107,23],[-122,42],[-150,58]],
  [[-81,12],[-59,8],[-36,-7],[-43,-26],[-65,-56],[-75,-38],[-78,-8]],
  [[-52,60],[-42,60],[-20,77],[-43,84],[-62,76]],
  [[-17,36],[-6,36],[1,37],[11,37],[20,33],[25,32],[32,31],[33,27],[36,22],[39,17],
    [43,12],[51,12],[48,5],[42,-1],[40,-9],[36,-18],[35,-25],[29,-31],[22,-35],
    [18,-34],[14,-23],[12,-17],[9,-2],[5,4],[-1,5],[-7,5],[-12,8],[-17,15],[-16,22],[-13,28]],
  [[-10,36],[-9,43],[-1,44],[-5,49],[-6,55],[4,58],[8,63],[18,71],[30,70],
    [32,61],[43,68],[58,54],[89,75],[155,66],[179,52],[144,35],[122,22],[106,2],
    [98,6],[102,16],[91,22],[79,8],[72,20],[68,26],[55,25],[45,30],[37,36],
    [31,42],[24,40],[21,37],[17,40],[13,43],[8,44],[3,42],[-1,37]],
  [[112,-12],[136,-10],[154,-25],[144,-40],[116,-34]],
  [[47,-13],[51,-16],[49,-26],[44,-24]],
  [[168,-35],[179,-39],[173,-47],[166,-45]],
];
const inside = (x, y, polygon) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
};
export const geo = (longitude, latitude, radius = 1.006) => {
  const lon = longitude * Math.PI / 180, lat = latitude * Math.PI / 180;
  return [radius * Math.cos(lat) * Math.cos(lon), radius * Math.sin(lat),
    -radius * Math.cos(lat) * Math.sin(lon)];
};
export function earth() {
  const group = new THREE.Group();
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40),
    new THREE.MeshPhongMaterial({ color: 0x27375e, emissive: 0x0d1029,
      specular: 0x414b80, shininess: 12 }));
  group.add(globe);
  for (let latitude = -60; latitude <= 60; latitude += 30) {
    const points = Array.from({ length: 145 }, (_, j) => geo(j * 2.5, latitude, 1.003));
    group.add(line(points, 0x6878ac, .22));
  }
  for (let longitude = 0; longitude < 180; longitude += 30) {
    const points = Array.from({ length: 145 }, (_, j) => {
      const angle = j * Math.PI / 72;
      return [1.003 * Math.cos(angle) * Math.cos(longitude * Math.PI / 180),
        1.003 * Math.sin(angle), -1.003 * Math.cos(angle) * Math.sin(longitude * Math.PI / 180)];
    });
    group.add(line(points, 0x6878ac, .22));
  }
  const points = [];
  let row = 0;
  for (let latitude = -56; latitude < 80; latitude += 1.8) {
    const step = 1.8 / Math.max(.25, Math.cos(latitude * Math.PI / 180));
    for (let longitude = -180 + (row % 2) * step / 2; longitude < 180; longitude += step) {
      if (land.some(polygon => inside(longitude, latitude, polygon))) points.push(...geo(longitude, latitude));
    }
    row++;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  group.add(new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xc0c8f4, size: 1.15, sizeAttenuation: false, transparent: true, opacity: .72,
  })));
  for (const polygon of land) {
    const coast = [];
    for (let j = 0; j < polygon.length; j++) {
      const a = polygon[j], b = polygon[(j + 1) % polygon.length];
      const segments = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = 0; k < segments; k++) {
        coast.push(geo(a[0] + (b[0] - a[0]) * k / segments,
          a[1] + (b[1] - a[1]) * k / segments, 1.007));
      }
    }
    coast.push(coast[0]);
    group.add(line(coast, 0xa6afff, .22));
  }
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.003, 64, 40),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 n;
        void main(){n=normalize(normalMatrix*normal);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 n;
        void main(){float rim=pow(1.-abs(normalize(n).z),3.);
        gl_FragColor=vec4(.52,.59,1.,rim*.55);}`,
    }));
  group.add(atmosphere);
  // Camera-facing, Gaussian falloff outside the opaque globe; no hard shell edge.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 p;void main(){p=position.xy;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;void main(){float r=length(p);
      float a=.48*exp(-pow((r-1.)/.075,2.));
      float light=.72+.28*clamp((p.y-p.x)*.7,0.,1.);
      gl_FragColor=vec4(.48,.52,1.,a*light);}`,
  }));
  group.add(halo);
  const placementSurface = new THREE.Mesh(new THREE.SphereGeometry(1.009, 48, 32),
    new THREE.MeshBasicMaterial({ color: colors.orbit, transparent: true, opacity: .15,
      depthWrite: false, blending: THREE.AdditiveBlending }));
  placementSurface.visible = false;
  group.add(placementSurface);
  return { group, globe, halo, placementSurface };
}

export function stars() {
  let seed = 1729;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const points = [];
  for (let j = 0; j < 900; j++) {
    const longitude = random() * Math.PI * 2, y = random() * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    // Outside the camera's radius: any star projected over Earth is behind it.
    points.push(18 * r * Math.cos(longitude), 18 * y, 18 * r * Math.sin(longitude));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xa6afff, size: 1.05, sizeAttenuation: false, transparent: true, opacity: .42, depthWrite: false,
  }));
}

export const icons = {
  station: '<path d="m6 6 9 9a6.4 6.4 0 0 1-9-9Z"/><path d="m10 11 5-5m-2 0h3v3M9 15l-2 5m-3 0h10M19 2v6m-3-3h6"/>',
  satellite: '<g transform="rotate(-32 10 14)"><rect x="7" y="10" width="6" height="8" rx="1"/><path d="M1 11h4v6H1zM15 11h4v6h-4zM5 14h2m6 0h2M3 11v6m14-6v6M9 18v3h3"/></g><path d="M19 1v6m-3-3h6"/>',
  undo: '<path d="M8 5 3 10l5 5M3 10h10a6 6 0 0 1 0 12"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  raan: '<ellipse cx="12" cy="14" rx="9" ry="5"/><path d="M12 2v12m-3-9 3-3 3 3M5 10l-2 4 4 2"/>',
  inclination: '<circle cx="12" cy="12" r="9"/><path d="M2 12h20M5 19 19 5"/>',
};
export const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[name]}</svg>`;
