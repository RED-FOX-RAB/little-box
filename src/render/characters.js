// Little Box character collection. Original, code-authored low-poly meshes.
// Rigid pivots match EntityView's animation contract; geometry/materials are shared
// and can be merged by the existing instanced-unit renderer. No texture downloads.
import * as THREE from 'three';

export const CHARACTER_KITS = {
  villager: { villager: 1 },
  spearman: { weapon: 'spear', shield: 1, helm: 'cap' },
  swordsman: { weapon: 'sword', shield: 1, helm: 'bronze' },
  archer: { weapon: 'bow', helm: 'hood' },
  heavyinf: { armor: 1, weapon: 'sword', shield: 1, helm: 'steel', plume: 1 },
  crossbow: { weapon: 'xbow', helm: 'steel' },
  longbow: { weapon: 'bow', helm: 'hood', legs: 0x3d5a2e },
  sharpshooter: { weapon: 'gun', helm: 'hood', legs: 0x4a5236 },
  bayonet: { weapon: 'spear', shield: 1, helm: 'kepi', legs: 0x22324f },
  guardsman: { armor: 1, weapon: 'sword', shield: 1, helm: 'steel', plume: 1, legs: 0x5a1f1f },
  musketeer: { weapon: 'gun', helm: 'hat' },
  rifleman: { weapon: 'gun', helm: 'kepi', legs: 0x2f3540 },
  lightcav: { cav: 1, weapon: 'spear', helm: 'cap', coat: 0x8a5a35 },
  knight: { cav: 1, armor: 1, weapon: 'spear', shield: 1, helm: 'steel', plume: 1, coat: 0x54453a, barding: 1 },
  cuirassier: { cav: 1, armor: 1, weapon: 'sword', helm: 'hat', coat: 0x2a2420 },
  healer: { healer: 1 },
};
for (const [type, kit] of Object.entries(CHARACTER_KITS)) kit.type = type;

// Four chamfered rectangular rings make broad planes and crisp beveled edges.
function bevelGeometry() {
  const outline = [[-.34,-.5],[.34,-.5],[.5,-.34],[.5,.34],[.34,.5],[-.34,.5],[-.5,.34],[-.5,-.34]];
  const rings = [[0,.8],[.09,1],[.91,1],[1,.8]], positions = [], indices = [];
  for (const [y,k] of rings) for (const [x,z] of outline) positions.push(x*k,y,z*k);
  for(let r=0;r<3;r++) for(let i=0;i<8;i++) {const a=r*8+i,b=r*8+(i+1)%8;indices.push(a,a+8,b,b,a+8,b+8);}
  for(let i=1;i<7;i++){indices.push(0,i,i+1);indices.push(24,24+i+1,24+i);}
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);
  const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
}
const GEO = {
  bevel: bevelGeometry(),
  box: new THREE.BoxGeometry(1,1,1).translate(0,.5,0),
  cylinder: new THREE.CylinderGeometry(.5,.5,1,8).translate(0,.5,0),
  taper: new THREE.CylinderGeometry(.38,.5,1,6).translate(0,.5,0),
  cone: new THREE.ConeGeometry(.5,1,6).translate(0,.5,0),
  gem: new THREE.OctahedronGeometry(.5),
  bow: new THREE.TorusGeometry(.26,.018,4,8,Math.PI).rotateY(Math.PI/2).rotateX(Math.PI),
  round: new THREE.IcosahedronGeometry(.5,0),
};
const materials=new Map();
function material(color,metal=0) {
  const key=color+'|'+metal;
  if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness:metal?.52:.92,metalness:metal,flatShading:true}));
  return materials.get(key);
}
const M={skin:material(0xdca781),skinShade:material(0xbd8567),linen:material(0xe0d6b5),leather:material(0x624b38),boot:material(0x352d2a),hair:material(0x46372c),eye:material(0x262a2c),steel:material(0x9baeb9,.45),edge:material(0xd8e1df,.35),iron:material(0x3a4a54,.35),bronze:material(0xaa8355,.3),straw:material(0xc5aa65),wood:material(0x997049),darkwood:material(0x5f4936),rope:material(0xbca77e),gem:material(0xa5dfce),ivory:material(0xeee3c6),green:material(0x566452)};
const group=(p,x=0,y=0,z=0)=>{const o=new THREE.Group();o.position.set(x,y,z);p.add(o);return o;};
function mesh(p,geo,m,w,h,d,x=0,y=0,z=0) {const o=new THREE.Mesh(geo,m);o.scale.set(w,h,d);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o;}
const box=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.box,m,w,h,d,x,y,z);
const bevel=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.bevel,m,w,h,d,x,y,z);
const cyl=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.cylinder,m,w,h,d,x,y,z);
const taper=(p,m,w,h,d,x=0,y=0,z=0)=>mesh(p,GEO.taper,m,w,h,d,x,y,z);
function strap(p,m,x,y,z,w,h,angle=0){const o=box(p,m,w,h,.018,x,y,z);o.rotation.z=angle;return o;}

function face(head,hood=false) {
  bevel(head,M.skin,.235,.245,.218,0,0,0);
  bevel(head,M.skinShade,.045,.085,.08,-.126,.07,0);bevel(head,M.skinShade,.045,.085,.08,.126,.07,0);
  for(const x of [-.058,.058]) {
    box(head,M.eye,.025,.026,.012,x,.118,.111);
    box(head,M.hair,.04,.014,.016,x,.16,.109);
  }
  bevel(head,M.skinShade,.035,.053,.044,0,.074,.119);
  box(head,M.skinShade,.045,.012,.012,0,.045,.111);
  if(!hood){bevel(head,M.hair,.245,.075,.231,0,.193,-.008);box(head,M.hair,.23,.13,.047,0,.065,-.103);}
}
function cap(head,cloth,kind,age) {
  if(kind==='farmer') {
    taper(head,M.straw,.49,.028,.45,0,.237,0);taper(head,M.straw,.28,.13,.27,0,.255,0);
    cyl(head,cloth,.285,.025,.275,0,.268,0);
  } else if(kind==='miner') {
    bevel(head,M.leather,.27,.13,.26,0,.198,0);box(head,M.iron,.26,.026,.29,0,.20,.015);
    bevel(head,age>=3?M.steel:M.bronze,.075,.065,.032,0,.24,.135);
    if(age>=3)mesh(head,GEO.gem,M.ivory,.048,.048,.032,0,.273,.16);
  } else if(kind==='builder') {
    taper(head,age>=2?M.iron:M.leather,.30,.12,.29,0,.21,0);cyl(head,M.edge,.34,.025,.31,0,.21,0);
    box(head,cloth,.06,.13,.295,0,.21,0);
  } else if(kind==='lumber') {
    bevel(head,cloth,.27,.105,.26,0,.21,-.006);box(head,M.linen,.275,.035,.265,0,.208,-.006);
    bevel(head,M.hair,.17,.07,.05,0,.005,.10);
  } else {
    const c=bevel(head,cloth,.28,.075,.25,0,.215,-.015);c.rotation.z=-.12;
    bevel(head,cloth,.19,.018,.11,0,.212,.13);
  }
}
function soldierHat(P,k,cloth,A) {
  const head=P.head,metal=A<2?M.bronze:M.steel;
  if(k.helm==='hood') {
    bevel(head,M.green,.29,.10,.27,0,.18,-.025);
    bevel(head,M.green,.28,.25,.07,0,-.02,-.12);
    for(const x of [-.128,.128])bevel(head,M.green,.045,.20,.21,x,.005,-.02);
    mesh(head,GEO.cone,M.green,.15,.14,.18,0,.25,-.065).rotation.x=-.55;
  } else if(k.helm==='hat') {
    cyl(head,M.iron,.43,.025,.34,0,.224,0);taper(head,M.iron,.27,.15,.25,0,.241,0);
    box(head,cloth,.275,.04,.257,0,.252,0);strap(head,M.ivory,.12,.31,0,.03,.17,-.3);
  } else if(k.helm==='kepi'||k.type==='guardsman') {
    const tall=k.type==='guardsman';taper(head,tall?M.iron:cloth,.28,tall?.23:.13,.27,0,.214,0);
    bevel(head,M.iron,.25,.023,.16,0,.215,.12);box(head,M.ivory,.27,.027,.275,0,.23,0);
    mesh(head,GEO.gem,M.bronze,.065,.08,.03,0,.30,.14);
  } else if(k.armor) {
    bevel(head,metal,.285,.285,.28,0,-.015,0);
    box(head,M.iron,.205,.027,.016,0,.135,.143);
    box(head,M.edge,.025,.23,.024,0,.01,.148);
    for(const x of [-.08,-.04,.04,.08])box(head,M.iron,.012,.037,.01,x,.045,.144);
    if(k.plume) {const plume=bevel(head,cloth,.07,.17,.25,0,.25,-.04);plume.rotation.x=-.25;}
  } else {
    taper(head,metal,.30,.16,.29,0,.16,0);cyl(head,metal,.36,.024,.33,0,.17,0);
    for(const x of [-.12,.12])bevel(head,metal,.045,.15,.17,x,.055,-.01);
    if(k.type==='swordsman'){box(head,cloth,.055,.14,.26,0,.30,-.02);}
    if(k.type==='spearman')box(head,M.edge,.035,.13,.025,0,.09,.15);
  }
}
function shield(arm,cloth,age,heavy) {
  const s=group(arm,.095,-.25,.015);s.rotation.z=-.12;
  const plate=mesh(s,heavy?GEO.bevel:GEO.cylinder,age<2?M.bronze:M.iron,.07,heavy?.42:.36,.34,0,-.16,0);
  if(!heavy) {plate.rotation.z=Math.PI/2;plate.position.set(-.035,0,0);}
  bevel(s,cloth,.077,.29,.25,.006,-.105,0);
  box(s,M.ivory,.084,.19,.035,.011,-.055,0);
  box(s,M.ivory,.084,.034,.18,.011,.022,0);
  mesh(s,GEO.gem,M.edge,.05,.065,.065,.06,.018,0);
}
function weapon(P,k,cloth,A) {
  const arm=P.armR,metal=A===0?M.iron:A===1?M.bronze:M.edge;
  if(k.weapon==='spear') {
    if(k.type==='bayonet') {
      bevel(arm,M.darkwood,.07,.48,.075,0,-.48,.035);
      cyl(arm,M.iron,.04,.56,.04,0,-.02,.035);
      mesh(arm,GEO.cone,M.edge,.04,.20,.045,0,.54,.035);
    } else {
      cyl(arm,M.wood,.035,1.12,.035,0,-.48,.035);
      mesh(arm,GEO.cone,metal,.095,.20,.055,0,.64,.035);
      box(arm,cloth,.022,.16,.21,0,.45,.14);
    }
    cyl(arm,M.leather,.045,.10,.045,0,-.4,.035);
    P.spear=true;
  } else if(k.weapon==='sword') {
    bevel(arm,metal,.045,.07,.52,0,-.37,.30);
    mesh(arm,GEO.cone,metal,.045,.12,.065,0,-.335,.56).rotation.x=Math.PI/2;
    bevel(arm,M.bronze,.19,.04,.055,0,-.355,.055);bevel(arm,M.leather,.05,.055,.14,0,-.36,-.02);
  } else if(k.weapon==='bow') {
    const scale=k.type==='longbow'?1.22:1;mesh(P.armL,GEO.bow,M.darkwood,scale,scale,scale,0,-.32,0);
    box(P.armL,M.rope,.012,.53*scale,.012,0,-.32-.265*scale,0);
    const quiver=group(P.torso,-.12,.08,-.18);quiver.rotation.z=-.22;
    taper(quiver,M.leather,.12,.32,.11);for(const x of [-.035,0,.035]){cyl(quiver,M.wood,.012,.14,.012,x,.27,0);box(quiver,M.ivory,.025,.07,.012,x,.34,0);}
    P.bow=true;
  } else if(k.weapon==='xbow'||k.weapon==='gun') {
    bevel(arm,M.darkwood,.07,.42,.085,0,-.63,.005);cyl(arm,M.iron,.035,.53,.035,0,-.99,.01);
    if(k.weapon==='xbow'){bevel(arm,M.steel,.43,.035,.04,0,-.76,.01);box(arm,M.rope,.39,.012,.012,0,-.69,.01);}
    else {cyl(arm,M.edge,.052,.055,.052,0,-.92,.01);box(arm,M.bronze,.02,.1,.07,.04,-.55,0);}
    if(k.type==='sharpshooter')cyl(arm,M.iron,.055,.23,.055,.055,-.70,.02);
    if(k.type==='rifleman')mesh(arm,GEO.cone,M.edge,.025,.19,.045,0,-1.0,.01).rotation.x=Math.PI;
    P.gun=true;
  }
}
function tools(P,A) {
  P.tools={}; const metal=A<2?M.bronze:M.iron;
  for(const name of ['axe','pick','hoe','hammer']) {
    const t=group(P.armR,0,-.34,.015);t.visible=false;P.tools[name]=t;
    bevel(t,M.wood,.04,.04,.49,0,-.02,.22);
    if(name==='axe'){bevel(t,metal,.065,.18,.13,0,-.11,.43);box(t,M.edge,.07,.17,.025,0,-.10,.50);}
    if(name==='pick'){const p=bevel(t,metal,.045,.34,.065,0,-.19,.45);p.rotation.z=.12;}
    if(name==='hoe'){bevel(t,metal,.20,.11,.035,0,-.11,.47);}
    if(name==='hammer'){bevel(t,metal,.17,.12,.15,0,-.06,.42);}
  }
  P.bundle=box(P.torso,M.wood,.25,.23,.18,0,.09,-.20);P.bundle.visible=false;P.bundle.userData.dyn=1;
}

export function makeLowPolyHuman(g,color,k,P,age=0) {
  const A=Math.max(0,Math.min(4,age|0)),civil=!!k.villager,healer=!!k.healer;
  const cloth=material(color),dark=material(new THREE.Color(color).multiplyScalar(.57).getHex());
  const armor=A<2?M.bronze:M.steel,shirt=civil?M.linen:healer?dark:k.armor?armor:cloth;
  const pants=civil?M.leather:material(k.legs||0x394449);
  g.userData.littleBoxModel=k.type||'villager';g.userData.modelVersion=1;
  for(const [key,x] of [['legL',.09],['legR',-.09]]) {
    const leg=P[key]=group(g,x,.38,0);
    taper(leg,pants,.13,.30,.14,0,-.30,0);
    bevel(leg,M.boot,.145,.16,.20,0,-.38,.028);
    box(leg,M.leather,.15,.028,.16,0,-.23,0);
    if(k.armor)bevel(leg,armor,.14,.17,.075,0,-.20,.07);
  }
  P.torso=group(g,0,.38,0);
  bevel(P.torso,shirt,civil?.35:.38,.35,.235,0,0,0);
  taper(P.torso,shirt,.36,.13,.26,0,-.09,0);
  box(P.torso,M.leather,.38,.055,.25,0,.035,0);
  bevel(P.torso,M.bronze,.065,.065,.026,0,.03,.14);
  // Broad owner-colour scarf/tabard remains visible from an RTS camera in every age.
  bevel(P.torso,cloth,.39,.07,.26,0,.275,0);
  if(civil){for(const x of [-.13,.13])strap(P.torso,M.leather,x,.09,.13,.055,.21,x<0?-.07:.07);}
  else {strap(P.torso,cloth,0,.09,.13,.16,.19);strap(P.torso,M.ivory,.08,.04,.145,.025,.24,-.35);}
  bevel(P.torso,M.leather,.10,.11,.10,.19,.00,-.01);
  P.head=group(P.torso,0,.37,0);cyl(P.torso,M.skin,.10,.06,.10,0,.32,0);face(P.head,k.helm==='hood'||healer);
  for(const [key,x] of [['armL',.24],['armR',-.24]]) {
    const arm=P[key]=group(P.torso,x,.30,0);
    taper(arm,shirt,.145,.17,.15,0,-.17,0);
    taper(arm,civil?M.skin:shirt,.115,.14,.12,0,-.30,0);
    bevel(arm,M.skin,.105,.09,.115,0,-.37,.012);
    if(k.armor){bevel(arm,armor,.20,.13,.22,0,-.08,0);bevel(arm,armor,.135,.12,.15,0,-.29,0);}
    else box(arm,civil?cloth:M.linen,.13,.035,.135,0,-.28,0);
  }
  if(civil) {
    P.workwear={};
    for(const role of ['idle','farmer','miner','lumber','builder']) {const hat=group(P.head);hat.visible=role==='idle';cap(hat,cloth,role,A);P.workwear[role]=hat;}
    P.farmApron=group(P.torso);P.farmApron.visible=false;
    bevel(P.farmApron,M.linen,.27,.26,.035,0,-.11,.142);strap(P.farmApron,M.rope,0,.14,.144,.12,.10);
    P.workRole='idle';tools(P,A);
  } else if(k.commander) {
    // Silver-trimmed officer coat, blue cape and a sheathed sidearm.
    cap(P.head,dark,'idle',A);
    for(const x of [-.22,.22])bevel(P.torso,M.edge,.14,.055,.25,x,.30,0);
    for(const y of [.11,.19,.26])box(P.torso,M.edge,.035,.025,.022,0,y,.14);
    strap(P.torso,M.ivory,-.05,.07,.15,.045,.26,-.48);
    P.cape=group(P.torso,0,.30,-.15);
    bevel(P.cape,dark,.43,.57,.055,0,-.57,-.035);
    box(P.cape,M.edge,.43,.025,.06,0,-.55,-.035);
    const scabbard=group(P.torso,.22,.07,0);scabbard.rotation.x=-.28;
    bevel(scabbard,M.iron,.06,.40,.07,0,-.40,0);
    bevel(scabbard,M.edge,.13,.03,.09,0,0,0);bevel(scabbard,M.leather,.045,.10,.05,0,.03,0);
    mesh(P.torso,GEO.gem,M.edge,.065,.08,.022,-.12,.20,.14);
  } else if(healer) {
    taper(g,dark,.46,.40,.35,0,0,0);cyl(g,M.ivory,.46,.035,.35,0,.02,0);
    soldierHat(P,{helm:'hood'},cloth,A);
    for(const x of [-.12,.12])strap(P.torso,M.ivory,x,-.06,.13,.035,.35);
    const mantle=bevel(P.torso,cloth,.43,.12,.30,0,.22,-.01);mantle.rotation.x=-.10;
    const staff=group(P.armR,0,-.33,.03);staff.rotation.x=.3;
    cyl(staff,M.darkwood,.04,1.05,.04,0,-.32,0);cyl(staff,M.bronze,.08,.05,.08,0,.64,0);
    mesh(staff,GEO.gem,M.gem,.15,.22,.15,0,.80,0);
    for(const x of [-.065,.065])box(staff,M.bronze,.025,.17,.025,x,.65,0);
    P.staff=true;
  } else {
    soldierHat(P,k,cloth,A);weapon(P,k,cloth,A);
    if(k.shield)shield(P.armL,cloth,A,!!k.armor);
    if(k.armor||k.helm==='hood') {const cape=bevel(P.torso,dark,k.armor?.37:.29,.38,.045,0,-.06,-.15);cape.rotation.x=-.15;}
    if(A>=3&&!k.armor){for(const y of [.12,.2])box(P.torso,M.bronze,.027,.027,.018,0,y,.14);}
  }
  if(P.gun)P.armR.rotation.x=-.75;
  if(P.staff)P.armR.rotation.x=-.3;
  return P;
}

// Keep the last profession while walking to a depot; clothing does not flicker
// between work cycles. This is view-only and never changes simulation data.
export function updateWorkerLook(P,anim) {
  if(!P.workwear)return;
  const role=({farm:'farmer',chop:'lumber',mine:'miner',build:'builder',forage:'idle'})[anim];
  if(!role||P.workRole===role)return;
  for(const [name,hat] of Object.entries(P.workwear))hat.visible=name===role;
  P.farmApron.visible=role==='farmer';P.workRole=role;
}

export function makeLowPolyHorse(g,coat,P,scale=1) {
  const m=material(coat),mane=M.hair;P.hbody=group(g);
  bevel(P.hbody,m,.39,.38,.82,0,.43,0);
  bevel(P.hbody,m,.35,.39,.32,0,.43,-.28);
  const neck=bevel(P.hbody,m,.24,.48,.29,0,.64,.34);neck.rotation.x=.40;
  P.hhead=group(P.hbody,0,1.00,.53);bevel(P.hhead,m,.22,.23,.38,0,-.06,.075);
  bevel(P.hhead,M.leather,.225,.13,.16,0,-.075,.25);
  for(const x of [-.079,.079]) {mesh(P.hhead,GEO.cone,m,.07,.16,.065,x,.16,-.035);box(P.hhead,M.eye,.014,.035,.025,x*1.35,.075,.12);}
  bevel(P.hbody,mane,.065,.37,.09,0,.77,.23).rotation.x=.40;
  const tail=bevel(P.hbody,mane,.095,.42,.10,0,.38,-.45);tail.rotation.x=-.28;
  for(const x of [-.12,.12]) {box(P.hhead,M.leather,.023,.22,.025,x,-.025,.12);}
  P.hl=[];
  for(let i=0;i<4;i++) {
    const leg=group(P.hbody,(i&1?1:-1)*.135,.46,(i&2?-1:1)*.29);
    taper(leg,m,.13,.30,.14,0,-.30,0);bevel(leg,m,.095,.16,.11,0,-.44,0);
    bevel(leg,M.boot,.135,.08,.17,0,-.46,.025);P.hl.push(leg);
  }
  P.hbody.scale.setScalar(scale);return P;
}
