import * as THREE from 'three';
import { makeLowPolyHuman } from './render/characters.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const MOVE_KEYS=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);

// A local visitor, outside the deterministic combat simulation. It cannot reveal fog,
// attack, consume population or interfere with pathfinding for army units.
export function commanderCanStand(game,x,z,radius=.22) {
  const m=game.map,N=m.size;
  for(const [dx,dz] of [[0,0],[-radius,-radius],[-radius,radius],[radius,-radius],[radius,radius]]) {
    const tx=Math.floor(x+dx),tz=Math.floor(z+dz),i=tz*N+tx;
    if(tx<1||tz<1||tx>=N-1||tz>=N-1||!m.isWalkable(tx,tz))return false;
    if(m.tiles[i]===3||m.tiles[i]===4||m.tiles[i]===5)return false;
    if(game.fog&&game.fog[i]!==2)return false;
  }
  return true;
}

// Small substeps prevent tunnelling through walls; independent axes slide along them.
export function moveCommander(game,pos,dx,dz) {
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.12));
  for(let i=0;i<steps;i++) {
    if(commanderCanStand(game,pos.x+dx/steps,pos.z))pos.x+=dx/steps;
    if(commanderCanStand(game,pos.x,pos.z+dz/steps))pos.z+=dz/steps;
  }
}

export class Commander {
  constructor(app) {
    this.app=app;this.active=false;this.keys=new Set();this.phase=0;this.time=0;
    this.ray=new THREE.Raycaster();this.ndc=new THREE.Vector2();this.point=new THREE.Vector3();
    this.target=new THREE.Vector3();this.eye=new THREE.Vector3();this.follow=new THREE.Vector3();
    this.label=document.createElement('button');this.label.className='commander-label';
    this.label.innerHTML='<span class="commander-diamond">◇</span> KOMUTAN <small>Tıkla ve gez</small>';
    this.label.setAttribute('aria-label','Komutanı kontrol et');this.label.onclick=()=>this.enter();
    this.launch=document.createElement('button');this.launch.className='commander-launch';
    this.launch.innerHTML='<span>◇</span> Komutan <kbd>C</kbd>';this.launch.title='Komutan ile yakından gez';this.launch.onclick=()=>this.enter();
    this.panel=document.createElement('div');this.panel.className='commander-panel';
    this.panel.innerHTML='<div><small>LITTLE BOX · YAKINDAN KEŞFET</small><strong>Komutan</strong><span class="commander-status">Gezinti</span></div><p><kbd>W A S D</kbd> Yürü <kbd>Shift</kbd> Koş <span>Sağ fareyi basılı tut · Kamerayı çevir</span> <span>Tekerlek · Yakınlaş</span></p><button type="button">Stratejiye dön <kbd>Esc</kbd></button>';
    this.panel.querySelector('button').onclick=()=>this.exit();
    this.status=this.panel.querySelector('.commander-status');
    for(const el of [this.label,this.launch,this.panel]){el.hidden=true;document.body.append(el);}
    app.renderer.commander=this;
    window.addEventListener('blur',()=>this.clearInput());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.clearInput();});
  }
  clearInput(){this.keys.clear();this.drag=null;}
  attach(game,demo) {
    this.exit();if(this.root)this.app.renderer.scene.remove(this.root);
    this.root=null;this.game=game;this.label.hidden=this.launch.hidden=true;
    const p=game.players[this.app.me];
    if(demo||!p||p.spectator)return;
    this.home={x:p.startX,z:p.startZ};this.pos=null;
    for(let radius=5;radius<14&&!this.pos;radius+=.65)for(let i=0;i<24;i++) {
      const a=i*Math.PI/12,x=p.startX+Math.sin(a)*radius,z=p.startZ+Math.cos(a)*radius;
      if(commanderCanStand(game,x,z)){this.pos={x,z};break;}
    }
    if(!this.pos)return;
    this.root=new THREE.Group();this.P={};
    makeLowPolyHuman(this.root,p.color??0x608bb5,{type:'commander',commander:1},this.P,2);
    this.root.scale.setScalar(1.22);this.root.name='Little Box Commander';
    this.app.renderer.scene.add(this.root);this.heading=Math.atan2(this.home.x-this.pos.x,this.home.z-this.pos.z);this.speed=0;this.wait=1;this.goal=null;
    this.root.position.set(this.pos.x,this.app.renderer.groundY(this.pos.x,this.pos.z),this.pos.z);
  }
  get available(){return !!this.root&&!this.app.demo&&this.app.ui.mode==='hud'&&!this.game.over;}
  get blocked(){const u=this.app.ui;return this.app.paused||this.app.net?.paused||u.gameMenuVisible?.()||!u.modalEl.classList.contains('hidden')||u.askOpen?.();}
  enter() {
    if(this.active||!this.available||this.blocked)return;
    const r=this.app.renderer;
    this.saved={cam:{...r.cam},fov:r.camera.fov,near:r.camera.near};
    this.app.input.cancelPlacement();this.app.input.cancelTargeting();this.app.input.reset();this.app.select([]);
    this.clearInput();this.active=true;this.yaw=this.heading+Math.PI;this.pitch=.30;this.distance=3.5;
    this.follow.copy(this.root.position);this.follow.y+=.94;
    r.camera.fov=58;r.camera.near=.08;r.camera.updateProjectionMatrix();
    document.documentElement.classList.add('commander-tps');this.panel.hidden=false;this.label.hidden=this.launch.hidden=true;
    this.launch.blur();this.label.blur();
  }
  exit() {
    if(!this.active)return;
    const r=this.app.renderer;this.active=false;this.clearInput();this.app.input.keys.clear();
    Object.assign(r.cam,this.saved.cam);Object.assign(r._c,this.saved.cam);
    r.camera.fov=this.saved.fov;r.camera.near=this.saved.near;r.camera.updateProjectionMatrix();
    document.documentElement.classList.remove('commander-tps');this.panel.hidden=true;this.goal=null;this.wait=1;
  }
  tryPick(x,y) {
    if(!this.available||this.blocked)return false;
    const r=this.app.renderer,b=r.canvas.getBoundingClientRect();
    this.ndc.set((x-b.left)/b.width*2-1,-(y-b.top)/b.height*2+1);
    this.ray.setFromCamera(this.ndc,r.camera);
    const hit=this.ray.intersectObject(this.root,true)[0];
    if(!hit)return false;
    // A building between the camera and the officer must win the click.
    const id=r.pick(x,y),ent=this.game.getEntity(id);
    if(ent?.kind==='building'&&Math.hypot(ent.x-r.camera.position.x,ent.z-r.camera.position.z)<Math.hypot(this.pos.x-r.camera.position.x,this.pos.z-r.camera.position.z)-1)return false;
    this.enter();return true;
  }
  keyDown(e) {
    if(e.code==='Escape'){e.preventDefault();this.exit();return;}
    if(MOVE_KEYS.has(e.code)){e.preventDefault();this.keys.add(e.code);}
  }
  pointerDown(e){e.preventDefault();if(e.button===2||e.button===0)this.drag={x:e.clientX,y:e.clientY};}
  pointerMove(e){if(!this.drag)return;this.yaw-=(e.clientX-this.drag.x)*.006;this.pitch=clamp(this.pitch+(e.clientY-this.drag.y)*.004,-.12,1.05);this.drag={x:e.clientX,y:e.clientY};}
  wheel(e){e.preventDefault();this.distance=clamp(this.distance*Math.exp(e.deltaY*.001),1.6,6);}
  update(dt) {
    if(!this.root)return;
    const on=this.available;
    this.root.visible=on&&this.app.renderer._fogAt(this.pos.x,this.pos.z)===2;
    if(this.active&&(!on||this.blocked))this.exit();
    this.launch.hidden=!on||this.active||this.blocked;this.label.hidden=true;
    if(!on||this.blocked)return;
    dt=clamp(dt,0,.08);this.time+=dt;
    const oldX=this.pos.x,oldZ=this.pos.z;
    if(this.active) {
      const K=this.keys,forward=+(K.has('KeyW')||K.has('ArrowUp'))-+(K.has('KeyS')||K.has('ArrowDown'));
      const side=+(K.has('KeyD')||K.has('ArrowRight'))-+(K.has('KeyA')||K.has('ArrowLeft'));
      const len=Math.hypot(forward,side),run=K.has('ShiftLeft')||K.has('ShiftRight');
      if(len){const speed=run?3.4:1.8,dx=(side*Math.cos(this.yaw)-forward*Math.sin(this.yaw))/len,dz=(-side*Math.sin(this.yaw)-forward*Math.cos(this.yaw))/len;moveCommander(this.game,this.pos,dx*speed*dt,dz*speed*dt);}
      this.status.textContent=len?(run?'Koşu':'Yürüyüş'):'Gezinti';
      this.app.renderer.cam.tx=this.pos.x;this.app.renderer.cam.tz=this.pos.z;this.app.renderer.cam.dist=10;
    } else {
      this.wait-=dt;
      if(!this.goal&&this.wait<=0) {
        for(let i=0;i<12;i++){const a=Math.random()*Math.PI*2,d=3+Math.random()*5,x=this.home.x+Math.sin(a)*d,z=this.home.z+Math.cos(a)*d;if(commanderCanStand(this.game,x,z)){this.goal={x,z};this.goalTime=0;break;}}
        this.wait=2;
      }
      if(this.goal){const dx=this.goal.x-this.pos.x,dz=this.goal.z-this.pos.z,d=Math.hypot(dx,dz);this.goalTime+=dt;
        if(d<.25||this.goalTime>10){this.goal=null;this.wait=1+Math.random()*2;}
        else {
          moveCommander(this.game,this.pos,dx/d*.65*dt,dz/d*.65*dt);
          if(Math.hypot(this.pos.x-oldX,this.pos.z-oldZ)<dt*.05){this.goal=null;this.wait=.25;}
        }
      }
    }
    const dx=this.pos.x-oldX,dz=this.pos.z-oldZ,actual=Math.hypot(dx,dz)/Math.max(dt,.001);
    if(actual>.02){const desired=Math.atan2(dx,dz);this.heading+=Math.atan2(Math.sin(desired-this.heading),Math.cos(desired-this.heading))*(1-Math.exp(-dt*14));}
    this.speed+=(actual-this.speed)*(1-Math.exp(-dt*12));this.phase+=actual*dt*7;
    const P=this.P,swing=Math.sin(this.phase)*Math.min(.65,this.speed*.32);
    P.legL.rotation.x=swing;P.legR.rotation.x=-swing;P.armL.rotation.x=-swing*.8;P.armR.rotation.x=swing*.8;
    P.torso.position.y=.38+Math.abs(Math.sin(this.phase))*Math.min(.025,this.speed*.012);
    P.torso.rotation.z=Math.sin(this.phase)*Math.min(.025,this.speed*.015);
    P.head.rotation.y=this.active?0:Math.sin(this.time*.7)*.12;
    P.cape.rotation.x=-.10-this.speed*.08+Math.sin(this.phase+.5)*Math.min(.06,this.speed*.04);
    this.root.rotation.y=this.heading;this.root.position.set(this.pos.x,this.app.renderer.groundY(this.pos.x,this.pos.z),this.pos.z);
  }
  updateCamera(dt) {
    if(!this.active)return;
    const r=this.app.renderer;
    this.target.copy(this.root.position);this.target.y+=.94;
    this.follow.lerp(this.target,1-Math.exp(-dt*14));
    // If a wall pushes the camera into the character, lift the boom instead.
    // The final vertical candidate preserves a readable TPS silhouette in corners.
    let fraction=1;
    for(const pitch of [this.pitch,Math.max(this.pitch,.8),1.2,Math.PI/2]) {
      this.eye.set(Math.sin(this.yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(this.yaw)*Math.cos(pitch)).multiplyScalar(this.distance).add(this.follow);
      fraction=1;
      for(let i=1;i<=24;i++) {
        const t=i/24;this.point.copy(this.follow).lerp(this.eye,t);
        const x=Math.floor(this.point.x),z=Math.floor(this.point.z),m=this.game.map;
        if(x<0||z<0||x>=m.size||z>=m.size||this.point.y<r.groundY(this.point.x,this.point.z)+.18||(!m.isWalkable(x,z)&&this.point.y<r.groundY(this.point.x,this.point.z)+4.8)) {fraction=Math.max(.08,(i-1)/24);break;}
      }
      if(fraction*this.distance>=1.4)break;
    }
    r.camera.position.copy(this.follow).lerp(this.eye,fraction);
    r.camera.position.y=Math.max(r.camera.position.y,r.groundY(r.camera.position.x,r.camera.position.z)+.18);
    r.camera.lookAt(this.follow);if(r.camera.near!==.08){r.camera.near=.08;r.camera.updateProjectionMatrix();}
  }
  afterRender() {
    if(!this.available||this.active||this.blocked||!this.root.visible)return;
    const r=this.app.renderer,s=r.worldToScreen(this.pos.x,this.root.position.y+1.65,this.pos.z);
    const visible=s.visible&&s.x>30&&s.x<innerWidth-30&&s.y>60&&s.y<innerHeight-170;
    this.label.hidden=!visible;
    if(visible){this.label.style.left=s.x+'px';this.label.style.top=s.y+'px';}
  }
}
