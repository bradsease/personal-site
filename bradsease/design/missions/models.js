// Stylized spacecraft silhouettes, in local model units.
import { THREE as T } from '../../shared/three.js';

const white = 0xeeeef7, metal = 0x9ca8ca, dark = 0x20243a, gold = 0xe8a93f;
const vector = a => new T.Vector3(...a);

function part(parent, geometry, color, pos) {
  const material = color.isMaterial ? color : new T.MeshPhongMaterial({
    color, flatShading: true, shininess: 32, specular: 0x43435b, side: T.DoubleSide,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(...pos);
  parent.add(mesh);
  return mesh;
}
function box(parent, pos, dims, color) {
  return part(parent, new T.BoxGeometry(...dims), color, pos);
}
function cylinder(parent, pos, radius, height, color, sides = 32) {
  const mesh = part(parent, new T.CylinderGeometry(radius,radius,height,sides), color, pos);
  mesh.rotation.x = Math.PI/2;
  return mesh;
}
function rod(parent, a, b, radius = .025, color = white) {
  const delta = vector(b).sub(vector(a));
  const rod = part(parent, new T.CylinderGeometry(radius,radius,delta.length(),8), color,
    vector(a).lerp(vector(b),.5).toArray());
  rod.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
}
function wing(parent, anchor, side, length, width, count) {
  const group = new T.Group();
  parent.add(group);
  group.position.set(...anchor);
  group.scale.x = side;
  rod(group,[0,0,0],[length+.4,0,0],.045,metal);
  for (const sign of [-1,1]) rod(group,[.12,0,0],[.54,sign*width*.42,0],.022,gold);
  const step = length/count;
  for (let i = 0; i < count; i++) {
    const x = .45+(i+.5)*step;
    box(group,[x,0,0],[step-.035,width,.045],metal);
    for (let a = -1; a <= 1; a++) {
      for (let b = -2; b <= 2; b++) {
        box(group,[x+a*(step-.07)/3,b*(width-.04)/5,0],
          [(step-.07)/3-.013,(width-.04)/5-.014,.055], b%2 ? 0x233994 : 0x243586);
      }
    }
  }
}
function dish(parent, pos, radius, tilt) {
  const group = new T.Group();
  group.position.set(...pos);
  group.rotation.y = tilt;
  group.scale.setScalar(radius);
  parent.add(group);
  const section = Array.from({length: 13}, (_,i) => new T.Vector2(i/12,(i/12)**2*.37));
  const bowl = part(group,new T.LatheGeometry(section,40),white,[0,0,0]);
  bowl.rotation.x = Math.PI/2;
  part(group,new T.TorusGeometry(1,.024,6,48),gold,[0,0,.37]);
  for (let i=0; i<3; i++) {
    const a = Math.PI*2*i/3;
    rod(group,[.98*Math.sin(a),.98*Math.cos(a),.37],[0,0,.88],.013,dark);
  }
  cylinder(group,[0,0,.88],.085,.18,gold);
}
function bus(parent, w,h,d) {
  box(parent,[0,0,0],[w,h,d],gold);
  for (const sign of [-1,1]) {
    box(parent,[0,sign*h/2,0],[w+.05,.08,d+.05],metal);
    for (let i=-1; i<=1; i++) {
      box(parent,[i*w*.326,0,sign*d/2],[w*.298,h*.86,.08],i ? white : dark);
      for (let j=-2; j<=2; j++) {
        box(parent,[i*w*.326,j*h*.155,sign*(d/2+.05)],[w*.25,.024,.02],metal);
      }
    }
    for (let i=-1; i<=1; i++) box(parent,[sign*w/2,0,i*d*.32],[.06,h*.88,d*.28],i ? gold : metal);
  }
}
function optic(parent, x,y,z,r) {
  cylinder(parent,[x,y,z],r,.42,metal);
  cylinder(parent,[x,y,z+.22],r*.85,.05,dark);
  cylinder(parent,[x,y,z+.25],r*.54,.025,0x5077b2);
}

// Studio reflection bands move across each of Webb's slightly tilted mirrors.
function mirror(index) {
  return new T.ShaderMaterial({
    uniforms: { phase: { value: index * 2.4 } },
    vertexShader: `varying vec3 n,p;
      void main(){
        n=normalMatrix*normal;
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying vec3 n,p; uniform float phase;
      void main(){
        vec3 r=reflect(vec3(0.,0.,-1.),normalize(n));
        float g=.5+.5*sin(3.*r.x+6.*r.y+1.7*sin(phase)+2.4*p.x+1.2*p.z);
        vec3 gold=mix(vec3(.78,.36,.042),vec3(1.,.74,.21),g);
        gold+=vec3(.17,.17,.36)*pow(g,4.);
        gl_FragColor=vec4(gold,1.);
      }`,
  });
}

function webb(root) {
  // Five separated membranes, creased along the booms.
  const rim = [[0,.27,-4.3],[2.6,.28,-.84],[2.3,.28,1.15],[0,.18,4.25],[-2.3,.28,1.15],[-2.6,.28,-.84]];
  for (let layer=0; layer<5; layer++) {
    const scale = 1-layer*.012;
    const points = rim.map(([x,y,z]) => [x*scale, y+layer*.095, z*scale]);
    const middle = [0,layer*.07,0];
    for (let i=0; i<6; i++) {
      const a = points[i], b = points[(i+1)%6];
      const vertices = [];
      for (let j=0; j<16; j++) {
        const fold = t => {
          const v = vector(a).lerp(vector(b),t/16);
          v.y += .036*(t%2);
          return v.toArray();
        };
        vertices.push(...middle,...fold(j),...fold(j+1));
      }
      const face = new T.BufferGeometry();
      face.setAttribute('position', new T.Float32BufferAttribute(vertices,3));
      face.computeVertexNormals();
      part(root,face,[0x845f91,0x9395bd,0xa9aed4,0xccc9e8,0xc4c4db][layer],[0,0,0]);
      rod(root,a,b,.012,white);
      if (layer === 0) rod(root,[0,-.22,0],a,.045,dark);
    }
  }
  box(root,[0,-.15,0],[1.7,.58,1.45],dark);
  box(root,[0,-.45,0],[1.45,.22,1.22],gold);
  box(root,[0,.78,-.4],[.76,.96,.66],dark);
  const assembly = new T.Group();
  root.add(assembly);
  assembly.position.set(0,1.92,-.45);
  let index=0;
  for (let q=-2; q<=2; q++) {
    for (let r=-2; r<=2; r++) {
      if (Math.abs(q+r)>2 || (!q && !r)) continue;
      const x = .501*(q+r*.5), y = .434*r;
      cylinder(assembly,[x,y,0],.289,.18,dark,6);
      const tile = cylinder(assembly,[x,y,.1],.28,.048,mirror(index++),6);
      tile.rotation.y = -.06*x;
    }
  }
  cylinder(assembly,[0,0,.09],.29,.28,dark,6);
  box(assembly,[0,0,-.25],[1.4,1.4,.3],dark);
  const tip = [0,.04,2.64];
  for (const base of [[-.22,1,.12],[.22,1,.12],[-.91,-.72,.1],[.91,-.72,.1]]) {
    rod(assembly,base,tip,.022,dark);
  }
  cylinder(assembly,tip,.17,.16,dark);
  cylinder(assembly,[0,.04,2.73],.12,.04,metal);
}

function roman(root) {
  cylinder(root,[0,0,-1.4],1.14,1.6,gold,12);
  cylinder(root,[0,0,.53],1,2.4,white);
  for (let i=-1; i<=4; i++) cylinder(root,[0,0,i*.62-.64],1.035,.08,metal);
  cylinder(root,[0,0,1.79],.94,.06,dark);
  cylinder(root,[0,0,1.83],.65,.04,0x394765);
  cylinder(root,[0,0,1.86],.25,.13,dark);
  for (const side of [-1,1]) {
    wing(root,[side*.93,-.76,0],side,2.3,2.9,3);
    rod(root,[0,0,1.95],[side*.94,0,1.89]);
  }
  dish(root,[0,1,-1.44],.49,.66);
  const cover = cylinder(root,[0,1.25,2.69],1.01,.08,white);
  cover.rotation.x = .26;
}

function satellite(root,id) {
  if (id === 'tdrss') {
    bus(root,1.62,1.55,1.52);
    for (const sign of [-1,1]) {
      wing(root,[0,sign*.78,0],sign,3.4,1.45,4);
      root.children.at(-1).rotation.z = Math.PI/2;
      rod(root,[0,0,0],[sign*1.93,0,.25],.095);
      dish(root,[sign*1.93,0,.25],1.38,sign*.33);
    }
    dish(root,[0,.33,.8],.49,-.12);
  } else if (id === 'lro') {
    bus(root,1.64,1.42,1.28);
    wing(root,[-.82,0,0],-1,3.48,1.44,3);
    rod(root,[.6,.66,0],[1.52,1.22,.18],.07);
    dish(root,[1.52,1.22,.18],.91,.36);
    for (let i=-1;i<=1;i++) optic(root,i*.44,-.68,.63,.19);
  } else if (id === 'goes') {
    bus(root,1.9,1.98,1.75);
    wing(root,[.95,0,0],1,4.6,1.58,5);
    rod(root,[-.7,0,0],[-3.56,0,0],.044);
    box(root,[-3.56,0,0],[.18,.17,.16],white);
    box(root,[0,1.35,0],[1.56,.74,1.33],white);
    optic(root,-.16,1.35,.67,.47);
    dish(root,[-.64,-.9,.96],.56,-.62);
    dish(root,[.46,-.84,1],.44,.5);
  } else {
    const [w,h,length,span,count] = {
      jpss: [2.65,1.35,4.5,1.66,4], aqua: [3.1,1.37,4.45,2.3,3],
      terra: [2.97,1.9,4.7,1.56,4], ice: [1.96,1.67,3.45,1.41,3],
    }[id];
    bus(root,w,h,1.44);
    wing(root,[w/2,0,0],1,length,span,count);
    if (id === 'aqua') {
      dish(root,[-1.52,.9,0],.96,-.44);
      box(root,[.6,.95,0],[1.4,.5,1.34],white);
      optic(root,.64,.96,.78,.29);
    } else if (id === 'terra') {
      for (let i=0; i<4; i++) optic(root,-1.02+i*.66,.85,.86,.29);
      dish(root,[-1.65,-.66,.14],.63,-.85);
    } else if (id === 'ice') {
      optic(root,0,.27,.92,.77);
      for (let i=-1; i<=1; i++) cylinder(root,[i*.35,-.59,.84],.094,.22,0x72f8b3);
    } else {
      for (let i=-1; i<=1; i++) {
        box(root,[i*.82,.89,0],[.75,.4,1.36],i ? white : gold);
        optic(root,i*.82,.84,.77,.27);
      }
      dish(root,[-1.4,-.49,0],.45,-.25);
    }
  }
}

export function spacecraft(id) {
  const model = new T.Group();
  if (id === 'webb') webb(model);
  else if (id === 'roman') roman(model);
  else satellite(model,id);
  const bounds = new T.Box3().setFromObject(model);
  const center = bounds.getCenter(new T.Vector3());
  const scale = 2 / Math.max(...bounds.getSize(new T.Vector3()).toArray());
  model.scale.setScalar(scale);
  model.position.copy(center).multiplyScalar(-scale);
  return model;
}
