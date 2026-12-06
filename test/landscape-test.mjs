import assert from 'node:assert/strict';
import {makeMineralGeometry} from '../src/render/minerals.js';
import {LANDSCAPES,makeGrassGeometry,landscapeClimate} from '../src/render/landscape.js';
import {Game,MAP_TYPES} from '../src/sim/game.js';
import {MAP_TYPES as NET_TYPES} from '../src/net/session.js';
import {MAP_TYPES as PROFILE_TYPES} from '../src/profile.js';

for(const type of ['stone','gold'])for(let v=0;v<4;v++){
  const model=makeMineralGeometry(type,v);
  assert.equal(!!model.ore,type==='gold');
  for(const geo of Object.values(model).filter(Boolean)){
    for(const attr of Object.values(geo.attributes))assert.ok([...attr.array].every(Number.isFinite));
    assert.ok(geo.attributes.position.count/3<250,'mineral polygon budget');
    assert.ok(geo.boundingBox.max.y<1.1&&geo.boundingBox.min.y>=-.04,'fits resource envelope');
    geo.dispose();
  }
}
const grass=makeGrassGeometry();assert.equal(grass.attributes.position.count/3,15);
for(const attr of Object.values(grass.attributes))assert.ok([...attr.array].every(Number.isFinite));
grass.dispose();
const season={grass:0xe6edf1,grass2:0xf5f9fc,grass3:0xd2dde2,forest:0xc9d5d8,sand:0xd8dcd6,blade:[0xb9c6c2],snowy:true};
const snapshot=JSON.stringify(season);
for(const type of MAP_TYPES){assert.ok(LANDSCAPES[type]);assert.ok(NET_TYPES.includes(type));assert.ok(PROFILE_TYPES.includes(type));const c=landscapeClimate(season,type,'winter');assert.ok(c.snowy);assert.ok((c.grass>>16)>180,'winter remains snowy');}
assert.equal(JSON.stringify(season),snapshot,'shared seasonal palette remains immutable');
for(const mapType of ['delta','crater','canyon']){
  const g=new Game({mapSize:192,seed:7,mapType,enemies:1});
  for(let i=0;i<90;i++)g.update(1/30);
  const loaded=Game.deserialize(g.serialize());assert.equal(loaded.cfg.mapType,mapType);assert.equal(loaded.hash(),g.hash(),'new map save round-trip');
}
console.log('PASS: 8 mineral variants, grass geometry, 9 landscape palettes, lobby/profile types, all new map save round-trips.');
