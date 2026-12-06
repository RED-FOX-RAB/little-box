import assert from 'node:assert/strict';
import * as THREE from 'three';
import {makeTreeGeometry,makeBushGeometry,makeLowPolyBush} from '../src/render/vegetation.js';

function check(g,label,budget) {
  const p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color;
  assert.ok(p&&n&&c,`${label}: normals and face colors survive merging`);
  assert.equal(p.count,c.count);assert.equal(p.count,n.count);
  assert.ok(p.count/3<=budget,`${label}: triangle budget (${p.count/3})`);
  for(const attr of [p,n,c])assert.ok([...attr.array].every(Number.isFinite),`${label}: finite attributes`);
  for(let i=0;i<n.count;i+=3){assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);assert.equal(n.getX(i),n.getX(i+1),'flat face normals');}
  assert.ok(g.boundingSphere.radius>0);assert.ok(g.boundingBox.min.y>-.08);
  return p.count/3;
}
for(const kind of [0,1]){
  const tree=makeTreeGeometry(kind),again=makeTreeGeometry(kind);
  const triangles=check(tree.trunk,'trunk',200)+check(tree.leaf,'crown',150);
  assert.ok(tree.leaf.boundingBox.max.y<2.7,'compatible with tree culling envelope');
  assert.deepEqual(tree.leaf.attributes.position.array,again.leaf.attributes.position.array,'stable geometry across reloads');
  console.log(`tree ${kind}: ${triangles} triangles`);
  for(const g of [...Object.values(tree),...Object.values(again)])g.dispose();
}
for(let v=0;v<4;v++){
  const g=makeBushGeometry(v);check(g,'berry bush',260);
  assert.ok(g.boundingBox.max.y<.85,'resource pick envelope');g.dispose();
}
const g=makeBushGeometry(0,false);check(g,'decor shrub',200);g.dispose();
const a=makeLowPolyBush(new THREE.Group(),1),b=makeLowPolyBush(new THREE.Group(),5);
assert.equal(a.geometry,b.geometry,'bush variants reuse geometry');assert.equal(a.material,b.material);
assert.equal(a.material.map,null,'no external textures');
console.log('PASS: both tree species, four berry bushes, decor shrubs, shared geometry and triangle budgets.');
