// Little Box vegetation: texture-free, flat-shaded geometry with broad readable faces.
// Tree parts are instanced by the world renderer; bushes share four deterministic variants.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function colored(geometry,tone=0xffffff,variation=.12) {
  let g=geometry.index?geometry.toNonIndexed():geometry;
  if(g!==geometry)geometry.dispose();
  g.deleteAttribute('uv');g.computeVertexNormals();
  // ConeGeometry includes zero-area triangles at the tip. Remove them before
  // sharing geometry so every exported face has a valid lighting normal.
  const source=g.attributes.position,norm=g.attributes.normal,valid=[];
  for(let i=0;i<source.count;i+=3)if(Math.hypot(norm.getX(i),norm.getY(i),norm.getZ(i))>.5)
    for(let j=0;j<3;j++)valid.push(source.getX(i+j),source.getY(i+j),source.getZ(i+j));
  if(valid.length!==source.array.length){g.dispose();g=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(valid,3));g.computeVertexNormals();}
  const p=g.attributes.position,n=g.attributes.normal,c=new Float32Array(p.count*3),base=new THREE.Color(tone);
  for(let i=0;i<p.count;i+=3){
    const shade=.9+n.getY(i)*.10+Math.sin(i*12.9898+tone)*variation;
    for(let k=0;k<3;k++){c[(i+k)*3]=base.r*shade;c[(i+k)*3+1]=base.g*shade;c[(i+k)*3+2]=base.b*shade;}
  }
  g.setAttribute('color',new THREE.BufferAttribute(c,3));return g;
}
function merged(parts){const g=mergeGeometries(parts,false);for(const p of parts)p.dispose();g.computeBoundingBox();g.computeBoundingSphere();return g;}
function branch(from,to,r1,r2,tone=0x79563d) {
  const a=new THREE.Vector3(...from),b=new THREE.Vector3(...to),d=b.clone().sub(a);
  const g=new THREE.CylinderGeometry(r2,r1,d.length(),5,1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));
  g.translate(...a.add(b).multiplyScalar(.5).toArray());return colored(g,tone,.08);
}
function crown(x,y,z,sx,sy,sz,turn=0,tone=0xffffff) {
  const g=new THREE.IcosahedronGeometry(1,0);
  g.rotateY(turn).rotateZ(.13*Math.sin(turn+1)).scale(sx,sy,sz).translate(x,y,z);
  return colored(g,tone,.10);
}

export function makeTreeGeometry(kind=0) {
  const trunk=[],leaf=[];
  if(kind===0) {
    trunk.push(branch([0,0,0],[.07,1.7,-.04],.16,.055));
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+.4,x=Math.cos(a),z=Math.sin(a);
      trunk.push(branch([x*.30,.015,z*.30],[0,.42,0],.06,.10,0x684c35));
      trunk.push(branch([.03,.75,0],[x*.45,1.45+(i%2)*.2,z*.40],.075,.03));
      leaf.push(crown(x*.38,1.46+(i%2)*.15,z*.34,.53,.47,.49,a));
    }
    leaf.push(crown(.06,1.98,-.04,.56,.52,.50,.7));
    leaf.push(crown(-.22,1.83,.10,.43,.43,.40,2.1));
  } else {
    trunk.push(branch([0,0,0],[0,2.3,0],.12,.025,0x69513d));
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      trunk.push(branch([Math.cos(a)*.24,.01,Math.sin(a)*.24],[0,.30,0],.04,.08));
    }
    // Offset six-sided skirts make a layered fir silhouette rather than smooth cones.
    for(let level=0;level<4;level++){
      const radius=.66-level*.13,height=.90-level*.10,y=.55+level*.45;
      const g=new THREE.ConeGeometry(radius,height,6,1).rotateY(level*.41).scale(1,1,.91).translate(.025*Math.sin(level),y+height/2,0);
      leaf.push(colored(g,0xffffff,.09));
    }
  }
  return {trunk:merged(trunk),leaf:merged(leaf)};
}

export function makeBushGeometry(variant=0,berries=true) {
  const parts=[],turn=variant*.73;
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2+turn,x=Math.cos(a)*.22,z=Math.sin(a)*.20,y=.30+(i%2)*.07;
    parts.push(branch([0,.02,0],[x,y,z],.035,.014,0x71583b));
    parts.push(crown(x,y,z,.30,.27+(i%2)*.04,.28,a,[0x527c3f,0x739b4c,0x638e43,0x86a453][(i+variant)%4]));
  }
  parts.push(crown(-.025,.51,.01,.27,.25,.26,turn,0x8eae56));
  if(berries)for(let i=0;i<9;i++){
    const a=i*2.39996+turn,r=.30+(i%2)*.04,y=.36+(i%3)*.09;
    parts.push(colored(new THREE.OctahedronGeometry(.055,0).translate(Math.cos(a)*r,y,Math.sin(a)*r),i%3?0xa84158:0xdb6570,.08));
  }
  return merged(parts);
}

const bushes=new Map();
const bushMaterial=new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true});
export function makeLowPolyBush(parent,variant=0) {
  const v=(variant>>>0)%4;
  if(!bushes.has(v))bushes.set(v,makeBushGeometry(v));
  const mesh=new THREE.Mesh(bushes.get(v),bushMaterial);
  mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
