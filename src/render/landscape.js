import * as THREE from 'three';

// Map identity is independent of season; winter still covers these landscapes in snow.
export const LANDSCAPES={
  river:{grass:0x719559,grass2:0x92ae6b,grass3:0x526f45,forest:0x405f39,sand:0xb7b18c,rock:0x8f9994,deep:0x173e4a,shallow:0x608e86},
  continent:{grass:0x7b9b5a,grass2:0x9db475,grass3:0x5a784b,forest:0x44683d,sand:0xd9cba8,rock:0x9ca49b,deep:0x123d56,shallow:0x5caaa1},
  highlands:{grass:0x718875,grass2:0x93a48a,grass3:0x506857,forest:0x395548,sand:0xb6b9a5,rock:0x858f99,deep:0x243d4b,shallow:0x779c9f},
  plains:{grass:0x8b9e5d,grass2:0xb2bc7c,grass3:0x697d4c,forest:0x50683a,sand:0xc8b98c,rock:0xa4a795,deep:0x254b4c,shallow:0x7da99b},
  inlandsea:{grass:0x869763,grass2:0xa9b27c,grass3:0x637951,forest:0x48643d,sand:0xd2c49e,rock:0x9a9e98,deep:0x183c5a,shallow:0x639fa8},
  islands:{grass:0x659962,grass2:0x89b77a,grass3:0x47774e,forest:0x356944,sand:0xe0d5b5,rock:0x9baba4,deep:0x10465b,shallow:0x62baac},
  delta:{grass:0x648b59,grass2:0x92ab70,grass3:0x426b48,forest:0x365d40,sand:0xafa98a,rock:0x8b9786,deep:0x254e51,shallow:0x7ca79b},
  crater:{grass:0x798e6e,grass2:0xa0b08b,grass3:0x52694e,forest:0x3d5940,sand:0xb3bbb1,rock:0x737e89,deep:0x1e3855,shallow:0x719eac},
  canyon:{grass:0x999460,grass2:0xbcb17c,grass3:0x77794e,forest:0x606a42,sand:0xc7ac86,rock:0xa58d77,deep:0x294c53,shallow:0x8ba99b},
};
export function landscapeClimate(climate,mapType,key='temperate') {
  const palette=LANDSCAPES[mapType]||LANDSCAPES.river,out={...climate};
  const weight=key==='winter'?.08:key==='temperate'?.85:.40;
  for(const name of ['grass','grass2','grass3','forest','sand'])out[name]=new THREE.Color(climate[name]).lerp(new THREE.Color(palette[name]),weight).getHex();
  out.rock=palette.rock;out.deep=palette.deep;out.shallow=palette.shallow;
  out.blade=climate.blade.map((c,i)=>new THREE.Color(c).lerp(new THREE.Color([palette.grass3,palette.grass,palette.grass2][i%3]),weight).getHex());
  out.hill=[out.grass,out.grass2,out.grass3];
  return out;
}

export function makeGrassGeometry() {
  const p=[],c=[];
  for(let i=0;i<5;i++) {
    const a=i*2.39996,dx=Math.cos(a),dz=Math.sin(a),px=-dz*.035,pz=dx*.035,h=.26+(i%3)*.07;
    const vertices=[[dx*.055-px,0,dz*.055-pz],[dx*.055+px,0,dz*.055+pz],[dx*.09-px*.55,h*.58,dz*.09-pz*.55],[dx*.09+px*.55,h*.58,dz*.09+pz*.55],[dx*.18,h,dz*.18]];
    for(const k of [0,1,2,1,3,2,2,3,4]) {p.push(...vertices[k]);const tone=k<2?.62:k<4?.92:1.15;c.push(tone,tone,tone);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));g.computeVertexNormals();g.computeBoundingSphere();return g;
}
