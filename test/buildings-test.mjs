import assert from 'node:assert/strict';
import * as THREE from 'three';
import {BUILDINGS} from '../src/data.js';
import {makeLowPolyAnimal} from '../src/render/animals.js';
import {seaAnimBuilding} from '../src/render/models-sea.js';
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>k in o?o[k]:()=>{}})})};
const {makeBuildingModel,makeBakedUnitModel,EntityView}=await import('../src/render/entities.js');
const diagnostics=[];const warn=console.warn,err=console.error;console.warn=console.error=(...args)=>diagnostics.push(args.join(' '));
let buildings=0,maxTri=0;
function verify(root,label){
  root.updateMatrixWorld(true);let triangles=0;
  root.traverse(o=>{if(!o.isMesh)return;for(const key of ['position','normal']){assert.ok(o.geometry.attributes[key],label+' '+key);for(const n of o.geometry.attributes[key].array)assert.ok(Number.isFinite(n),label+' finite '+key);}triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});
  const box=new THREE.Box3().setFromObject(root);assert.ok(!box.isEmpty()&&Number.isFinite(box.max.y),label+' bounds');return triangles;
}
for(const [type,def] of Object.entries(BUILDINGS))for(let age=0;age<5;age++)for(const color of [0x2e7bff,0xe23b3b]){
  const root=makeBuildingModel(type,def.baseSize,age,color,10,417,true),u=root.userData;
  const triangles=verify(root,type);maxTri=Math.max(maxTri,triangles);assert.ok(triangles<22000,type+' triangle budget '+triangles);
  assert.ok(u.body&&u.roof&&u.scaf&&u.slab,type+' construction groups');
  if((type==='mill'||type==='farm')&&age>=1)assert.ok(u.spin,type+' animated machinery');
  if(type==='farm'){assert.equal(u.furs.length,8);assert.ok(u.crops.isInstancedMesh);assert.ok(u.crops.geometry.attributes.position.count>0);}
  if(type==='pasture'){
    assert.equal(u.live.userData.sheep.length,8);
    const first=u.live.userData.sheep[0];first.userData.tx=first.position.x+.3;
    const oldX=first.position.x;seaAnimBuilding(null,{k:3},{done:true,pasture:{sheep:5}},.1,2,u);
    assert.equal(u.live.userData.sheep.filter(x=>x.visible).length,5);assert.ok(first.position.x>oldX);assert.ok(first.userData.legs.some(l=>l.rotation.x!==0));
    seaAnimBuilding(null,{k:3},{done:false},.1,2,u);assert.equal(u.live.visible,false);
  }
  root.traverse(o=>{if(o.isMesh&&o.userData.own)o.geometry.dispose();});buildings++;
}
for(const type of ['wall','gate','rail','dock'])for(let mask=0;mask<16;mask++){const root=makeBuildingModel(type,BUILDINGS[type].baseSize,2,0x2e7bff,mask,9,true);verify(root,type+' mask '+mask);root.traverse(o=>{if(o.isMesh&&o.userData.own)o.geometry.dispose();});}
for(const type of ['deer','wolf','bear','sheep']){
  const root=new THREE.Group(),P={};makeLowPolyAnimal(root,type,P);
  assert.equal(P.hl.length,4);assert.equal(P.hhead.parent,P.hbody);assert.equal(P.hbody.userData.littleBoxAnimal,type);assert.ok(verify(root,type)<2200);
  const bounds=new THREE.Box3().setFromObject(root);assert.ok(bounds.min.y>-.05&&bounds.max.y<1.8,type+' silhouette');
  if(type!=='sheep'){const u=makeBakedUnitModel(type,0x2e7bff,2);assert.ok(u.ukey,type+' baked rig');assert.ok(u.P.tail.children.length,type+' tail survives batching');assert.equal(u.P.hl.length,4);verify(u.root,'baked '+type);}
}
// The original crop instances grow,
// turn gold and shrink back to stubble. This exercises the actual view updater.
const farm=makeBuildingModel('farm',12,2,0x2e7bff,0,0,true),view={root:farm},ev=Object.create(EntityView.prototype);
const plots=Array.from({length:8},()=>({s:0,g:0})),entity={farm:{plots}};
for(let stage=0;stage<=5;stage++){
  plots.forEach(p=>{p.s=stage;p.g=stage===5?.8:.5;});ev._farmPlots(view,entity);
  assert.equal(farm.userData.crops.count>0,stage>=2,'crop visibility follows stage');assert.ok(ev._farmSame(view,entity),'stable farm does not rebuild');
  if(stage>=2)for(const n of farm.userData.crops.instanceMatrix.array)assert.ok(Number.isFinite(n),'finite crop transforms');
}
for(const mask of [10|64,10|256,10|64|256,5|32,5|128,5|32|128])verify(makeBuildingModel('gate',1,2,0x2e7bff,mask,0,true),'linked gate');
console.warn=warn;console.error=err;assert.deepEqual(diagnostics,[],'no merge failures or fallback models');
console.log(`PASS: ${buildings} original building/era/team variants; 70 connection masks; mill/farm rigs and 6 crop stages; pasture population and walk animation; 4 animal species, 3 baked wildlife rigs. Max ${maxTri} building triangles.`);
