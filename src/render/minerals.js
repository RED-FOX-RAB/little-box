import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function makeMineralGeometry(type,variant=0) {
  const gold=type==='gold',rock=[],ore=[];
  let seed=(variant+1)*8191;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const shard=(parts,x,y,z,w,h,d,angle,tone)=>{
    const g=new THREE.CylinderGeometry(.35,.5,1,5,1).toNonIndexed();
    g.scale(w,h,d).rotateY(angle).translate(x,y+h*.5,z);g.deleteAttribute('uv');g.computeVertexNormals();
    if(tone!==null){const base=new THREE.Color(tone),n=g.attributes.normal,c=new Float32Array(n.count*3);for(let i=0;i<n.count;i+=3){const k=.82+Math.max(0,n.getY(i))*.27+rnd()*.10;for(let j=0;j<3;j++){c[(i+j)*3]=base.r*k;c[(i+j)*3+1]=base.g*k;c[(i+j)*3+2]=base.b*k;}}g.setAttribute('color',new THREE.BufferAttribute(c,3));}
    parts.push(g);
  };
  const tones=gold?[0x4b585c,0x65706e,0x78817c]:[0x899ba9,0xa8b7bf,0x718593];
  shard(rock,0,-.03,0,.95,.67+rnd()*.12,.83,rnd()*6.28,tones[0]);
  for(let i=0;i<4;i++){const a=i*1.57+variant*.7,r=.32+rnd()*.1;shard(rock,Math.cos(a)*r,-.02,Math.sin(a)*r,.38+rnd()*.16,.23+rnd()*.24,.40,a,tones[1+i%2]);}
  for(let i=0;i<4;i++){const a=i*2.4+variant;shard(rock,Math.cos(a)*.58,-.02,Math.sin(a)*.48,.16,.10+rnd()*.08,.19,a,tones[2]);}
  if(gold)for(let i=0;i<7;i++){
    const a=i*2.39996+variant,x=Math.cos(a)*.26,z=Math.sin(a)*.24;
    shard(ore,x,.48+(i%2)*.10,z,.12+rnd()*.08,.20+rnd()*.15,.13,a,null);
  }
  const merge=parts=>{if(!parts.length)return null;const g=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());g.computeBoundingBox();g.computeBoundingSphere();return g;};
  return {rock:merge(rock),ore:merge(ore)};
}
