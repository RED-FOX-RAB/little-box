import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Commander, commanderCanStand, moveCommander } from '../src/commander.js';
import { makeLowPolyHuman } from '../src/render/characters.js';
import { Game, MAP_TYPES } from '../src/sim/game.js';

const N=24,tiles=new Uint8Array(N*N),blocked=new Uint8Array(N*N),fog=new Uint8Array(N*N).fill(2);
const map={size:N,tiles,blocked,isWalkable:(x,z)=>x>=0&&z>=0&&x<N&&z<N&&!blocked[z*N+x]};
const game={map,fog};
assert.equal(commanderCanStand(game,.1,3),false);
assert.equal(commanderCanStand(game,3,3),true);
for(const type of [3,4,5]){tiles[3*N+3]=type;assert.equal(commanderCanStand(game,3.5,3.5),false);}
tiles.fill(0);fog[3*N+3]=1;assert.equal(commanderCanStand(game,3.5,3.5),false);fog.fill(2);
for(let z=0;z<N;z++)blocked[z*N+8]=1;
const pos={x:5,z:5};moveCommander(game,pos,10,3);
assert.ok(pos.x<7.8,'a large movement step cannot tunnel through a wall');
assert.ok(pos.z>7.9,'movement slides along obstacles');
assert.ok(commanderCanStand(game,pos.x,pos.z));
assert.equal(blocked[5*N+8],1,'visitor does not mutate obstacles');

// The actual model and controller can run headlessly, including the camera solve.
const c=Object.create(Commander.prototype),root=new THREE.Group(),P={};
makeLowPolyHuman(root,0x426a9c,{type:'commander',commander:1},P,2);
assert.ok(P.cape);assert.ok(new THREE.Box3().setFromObject(root).max.y<1.5);
const renderer={camera:new THREE.PerspectiveCamera(58,1,.08,1300),groundY:()=>0};
Object.assign(c,{active:true,root,app:{renderer},game,follow:new THREE.Vector3(7.6,.94,5),target:new THREE.Vector3(),eye:new THREE.Vector3(),point:new THREE.Vector3(),yaw:Math.PI/2,pitch:.30,distance:3.5});
root.position.set(7.6,0,5);c.updateCamera(1/60);
assert.ok(renderer.camera.position.distanceTo(c.follow)>=1.4,'wall cannot push the camera inside the character');
assert.ok(renderer.camera.position.y>.18,'camera above terrain');
assert.ok([...renderer.camera.position].every(Number.isFinite));

// Save/restore uses the full strategy camera, and releases held movement keys.
globalThis.document={documentElement:{classList:{remove(){}}}};
c.app.input={keys:new Set(['KeyW'])};c.keys=new Set(['KeyW']);c.panel={};
c.saved={cam:{tx:12,tz:13,dist:34,yaw:.6,pitch:.87},fov:40,near:1};renderer.cam={};renderer._c={};
c.exit();assert.equal(c.active,false);assert.deepEqual(renderer.cam,c.saved.cam);assert.equal(renderer.camera.fov,40);assert.equal(c.keys.size,0);

// Initial spawns work across all shipped terrain families with real fog and blocks.
for(const mapType of MAP_TYPES) {
  const g=new Game({mapSize:96,seed:42,mapType,enemies:1,startRes:'normal'});
  const p=g.players[0];let found=false;
  for(let radius=5;radius<14&&!found;radius+=.65)for(let i=0;i<24;i++){const a=i*Math.PI/12;if(commanderCanStand(g,p.startX+Math.sin(a)*radius,p.startZ+Math.cos(a)*radius)){found=true;break;}}
  assert.ok(found,`${mapType}: commander has a valid spawn`);
}
console.log(`PASS: commander movement, wall sliding, water/fog/bounds, close-camera collision, RTS restore, ${MAP_TYPES.length} map spawns.`);
