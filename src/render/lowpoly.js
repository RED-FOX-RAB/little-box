import * as THREE from 'three';

function bevelGeometry(){
  const outline=[[-.34,-.5],[.34,-.5],[.5,-.34],[.5,.34],[.34,.5],[-.34,.5],[-.5,.34],[-.5,-.34]],p=[],ix=[];
  for(const [y,k] of [[0,.82],[.08,1],[.92,1],[1,.82]])for(const [x,z] of outline)p.push(x*k,y,z*k);
  for(let r=0;r<3;r++)for(let i=0;i<8;i++){const a=r*8+i,b=r*8+(i+1)%8;ix.push(a,a+8,b,b,a+8,b+8);}
  for(let i=1;i<7;i++){ix.push(0,i,i+1,24,24+i+1,24+i);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);
  const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();flat.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count*2),2));return flat;
}
function roofGeometry(){
  const g=new THREE.BufferGeometry(),p=[-.5,0,-.5,.5,0,-.5,0,1,-.5,-.5,0,.5,.5,0,.5,0,1,.5];
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex([0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3]);
  const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();flat.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count*2),2));return flat;
}
export const GEO={bevel:bevelGeometry(),box:new THREE.BoxGeometry(1,1,1).translate(0,.5,0),cylinder:new THREE.CylinderGeometry(.5,.5,1,6).translate(0,.5,0),cone:new THREE.ConeGeometry(.5,1,6).translate(0,.5,0),gem:new THREE.OctahedronGeometry(.5),roof:roofGeometry()};
const materials=new Map();
export function material(color,metalness=0){const key=color+'|'+metalness;if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,metalness,roughness:metalness?.58:.94,flatShading:true}));return materials.get(key);}
export function group(p,x=0,y=0,z=0){const g=new THREE.Group();g.position.set(x,y,z);p.add(g);return g;}
export function mesh(p,geo,m,w,h,d,x=0,y=0,z=0){const o=new THREE.Mesh(geo,m);o.scale.set(w,h,d);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o;}
export const box=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.box,m,w,h,d,x,y,z);
export const bevel=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.bevel,m,w,h,d,x,y,z);
export const cyl=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.cylinder,m,w,h,d,x,y,z);
