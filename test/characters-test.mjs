// Geometry, animation-pivot and batching regression checks for all character rigs.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHARACTER_KITS, makeLowPolyHuman, makeLowPolyHorse, updateWorkerLook } from '../src/render/characters.js';

let count=0,maxTriangles=0;
for(const [type,kit] of Object.entries(CHARACTER_KITS)) for(let age=0;age<5;age++) for(const color of [0x2e7bff,0xe23b3b]) {
  const root=new THREE.Group(),P={};makeLowPolyHuman(root,color,kit,P,age);
  for(const key of ['torso','head','armL','armR','legL','legR'])assert.ok(P[key]?.isObject3D,`${type}: ${key} pivot`);
  assert.equal(P.head.parent,P.torso);
  root.updateMatrixWorld(true);
  let triangles=0,teamColor=false;
  root.traverse(o=>{if(!o.isMesh)return;
    const p=o.geometry.attributes.position;for(const x of p.array)assert.ok(Number.isFinite(x),`${type}: finite vertices`);
    assert.ok(o.geometry.attributes.normal,`${type}: lit surface`);
    assert.ok(o.material.isMeshStandardMaterial&&!o.material.transparent&&!o.material.map,`${type}: mergeable material`);
    if(o.material.color.getHex()===color)teamColor=true;
    triangles+=(o.geometry.index?.count||p.count)/3;
  });
  assert.ok(teamColor,`${type}: visible ownership material`);
  assert.ok(triangles<5000,`${type}: polygon budget (${triangles})`);
  const bounds=new THREE.Box3().setFromObject(root);
  assert.ok(bounds.max.y<1.7&&bounds.min.y>-.5,`${type}: fits animation and picking envelope`);
  if(kit.villager) {
    for(const [anim,role] of [['farm','farmer'],['mine','miner'],['chop','lumber'],['build','builder'],['forage','idle']]) {
      updateWorkerLook(P,anim);assert.equal(P.workRole,role);
      assert.deepEqual(Object.entries(P.workwear).filter(([,v])=>v.visible).map(([k])=>k),[role]);
      assert.equal(P.farmApron.visible,role==='farmer');
      updateWorkerLook(P,'walk');assert.equal(P.workRole,role,'retain clothing on delivery trips');
    }
    assert.deepEqual(Object.keys(P.tools).sort(),['axe','hammer','hoe','pick']);
    assert.ok(P.bundle.userData.dyn);
  }
  count++;maxTriangles=Math.max(maxTriangles,triangles);
}
const horseRoot=new THREE.Group(),horse={};makeLowPolyHorse(horseRoot,0x8a5a35,horse);
assert.equal(horse.hl.length,4);assert.equal(horse.hhead.parent,horse.hbody);
assert.ok(new THREE.Box3().setFromObject(horseRoot).max.y<1.5);

// EntityView bakes rigid segments independently; changing a profession must leave
// the hat groups alive and switchable after that optimization.
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>k in o?o[k]:()=>{}})})};
const {makeBakedUnitModel}=await import('../src/render/entities.js');
for(const type of Object.keys(CHARACTER_KITS)) {
  const u=makeBakedUnitModel(type,0x2e7bff,2);
  assert.ok(u.ukey,`${type}: baked successfully (no silent legacy fallback)`);
  assert.equal(u.inner.userData.littleBoxModel||u.P.torso.parent.userData.littleBoxModel,type);
  if(type==='villager') {
    updateWorkerLook(u.P,'farm');
    let meshes=0;u.P.workwear.farmer.traverse(o=>{if(o.isMesh)meshes++;});
    assert.ok(meshes>0,'farmer hat survives baking');
    assert.equal(u.P.workwear.idle.visible,false);
  }
}
console.log(`PASS: ${count} character/color/age combinations, 16 baked rigs, 5 worker outfits, cavalry mount. Maximum ${maxTriangles} triangles (all hidden outfits included).`);
