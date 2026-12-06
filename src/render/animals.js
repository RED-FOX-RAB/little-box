import {GEO,material,group,mesh,box,bevel,cyl} from './lowpoly.js';

const M={eye:material(0x20272b),nose:material(0x322c2a),ivory:material(0xe6dcc2),hoof:material(0x40372f),antler:material(0xb99e77),wool:material(0xeee7d3)};
export function makeLowPolyAnimal(parent,type,P={},scale=1){
  const deer=type==='deer',wolf=type==='wolf',bear=type==='bear',sheep=type==='sheep';
  const coat=material(deer?0xa67b51:wolf?0x7d8990:bear?0x725340:0xe8e0cb);
  const light=material(deer?0xd4b68e:wolf?0xbac5c6:bear?0xb29471:0xc8c1aa);
  const dark=material(deer?0x715436:wolf?0x485962:bear?0x4a382d:0x5c605b);
  const body=P.hbody=group(parent);body.scale.setScalar(scale);body.userData.littleBoxAnimal=type;
  const legH=deer?.47:bear?.33:.32,width=bear?.58:sheep?.48:deer?.34:.37,length=bear?.85:sheep?.65:.80;
  bevel(body,coat,width,bear?.45:sheep?.44:.34,length,0,legH-.04,0);
  bevel(body,light,width*.8,.12,length*.75,0,legH-.035,.01);
  if(bear)bevel(body,dark,.53,.23,.36,0,.65,.22);
  if(wolf){bevel(body,dark,.31,.11,.66,0,.60,-.05);mesh(body,GEO.cone,light,.40,.32,.30,0,.46,.28).rotation.x=-.2;}
  if(sheep){for(const [x,z] of [[-.16,-.19],[.16,-.19],[-.16,.15],[.16,.15]])bevel(body,M.wool,.25,.23,.30,x,.56,z);}
  if(deer){const neck=bevel(body,coat,.20,.42,.23,0,.60,.29);neck.rotation.x=.3;}
  const hy=deer?.99:bear?.68:sheep?.57:.65,hz=deer?.47:bear?.44:sheep?.34:.43;
  const head=P.hhead=group(body,0,hy,hz);
  bevel(head,sheep?dark:coat,bear?.34:.24,bear?.28:.23,bear?.30:.26,0,-.06,.015);
  bevel(head,sheep?dark:light,bear?.22:deer?.15:.17,.13,bear?.19:.22,0,-.08,.18);
  bevel(head,M.nose,bear?.12:.075,.065,.04,0,-.04,.30);
  for(const s of [-1,1]){
    box(head,M.eye,.034,.034,.024,s*(bear?.135:.095),.055,.153);
    if(wolf){const ear=mesh(head,GEO.cone,dark,.13,.23,.10,s*.105,.14,-.01);ear.rotation.z=-s*.15;mesh(head,GEO.cone,light,.07,.13,.02,s*.105,.155,.035);}
    else if(bear){bevel(head,dark,.12,.13,.075,s*.13,.17,-.015);bevel(head,light,.065,.065,.02,s*.13,.19,.03);}
    else {const ear=bevel(head,sheep?dark:coat,deer?.10:.16,.09,.17,s*.15,.10,-.02);ear.rotation.z=s*.38;}
    if(deer){
      const ant=group(head,s*.075,.16,-.065);ant.rotation.z=-s*.3;
      cyl(ant,M.antler,.032,.34,.032);cyl(ant,M.antler,.025,.18,.025,s*.055,.14,0).rotation.z=-s*.6;
      cyl(ant,M.antler,.024,.13,.024,-s*.045,.07,0).rotation.x=.5;
    }
  }
  const tail=group(body,0,legH+.18,-length*.52);
  bevel(tail,wolf?dark:deer?M.ivory:coat,wolf?.14:.11,wolf?.43:.15,.12,0,-(wolf?.37:.05),0);tail.rotation.x=wolf?-.7:-.4;
  if(wolf)bevel(tail,light,.12,.12,.13,0,-.40,0);
  P.hl=[];
  for(let i=0;i<4;i++){
    const leg=group(body,(i&1?1:-1)*width*.32,legH,(i&2?-1:1)*length*.31);
    const w=bear?.17:sheep?.10:.085;
    bevel(leg,sheep?dark:coat,w,legH,w*1.15,0,-legH,0);
    bevel(leg,deer?M.hoof:dark,w*1.2,.085,w*1.6,0,-legH,.025);
    if(bear)for(const x of [-.045,0,.045])box(leg,M.ivory,.018,.028,.035,x,-legH+.02,.13);
    P.hl.push(leg);
  }
  P.tail=tail;return P;
}
