import Phaser from 'phaser';
import './creature-reference.css';
import {creatureData as data} from './creature-data.js';
import {CreaturePacks,type ReferenceImage} from './creature-packs.js';
import {heads,HEAD_SCALE,frameAt,skull,headWorld,headLocal,alphaContact,newBoss,damageHead,nextHead,attackReach,type Point,type Role,type ReferenceKind} from './creature-reference-model.js';
import {factoryCatalog} from './factory-catalog.js';
import {factoryFrames} from './factory-frames.js';
import {bodyDefinitions,weaponDefinitions} from './actor-art-data.js';
import {prepareReferencePlatform} from './reference-platform.js';

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const base=import.meta.env.BASE_URL;
type Figure={sprite:Phaser.GameObjects.Image;frame:number;clip:string;since:number};
class ReferenceScene extends Phaser.Scene {
  packs!:CreaturePacks; kind:ReferenceKind='wolf';role:Role='melee';ready=false;loading=false;error:string|null=null;
  paused=false;simTime=0;mirror=false;contours=false;epoch=0;
  boss=newBoss();wolfHp=144;heroHp=240;selected=0;
  wolf!:Figure;body!:Phaser.GameObjects.Image;necks:Figure[]=[];hero!:Phaser.GameObjects.Image;item!:Phaser.GameObjects.Image;
  ground!:Phaser.GameObjects.Graphics;ink!:Phaser.GameObjects.Graphics;marks!:Phaser.GameObjects.Graphics;
  heroAt:Point={x:300,y:390};destination:Point|null=null;pendingAttack=false;
  heroAction=-100;heroReleased=false;lastContact:unknown=null;contacts:unknown[]=[];
  activeHead:number|null=null;attackSince=-100;nextAttack=3;wolfMode='idle';wolfSince=0;walkDistance=0;
  bullets:{from:Point;at:Point;to:Point;target:number;role:Role;age:number}[]=[];
  hits:{at:Point;since:number;role:string}[]=[];wolfAttackApplied=false;headAttackApplied=false;loadMs=0;
  warnedAt:Point={x:300,y:390};bossBolts:{at:Point;to:Point}[]=[];heroHitAt=-100;manualPose=false;
  heroFrame=0;
  constructor(){super('creature-reference');}
  create(){
    document.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=false);
    this.packs=new CreaturePacks(this,base);this.ground=this.add.graphics();this.ink=this.add.graphics();this.marks=this.add.graphics();
    this.body=this.add.image(735,380,'__DEFAULT').setOrigin(.35,.8).setScale(.75).setVisible(false);
    this.wolf={sprite:this.add.image(610,360,'__DEFAULT').setOrigin(.5,220/256).setScale(.72).setVisible(false),frame:0,clip:'wolf-idle',since:0};
    this.necks=heads.map(h=>({sprite:this.add.image(h.x,h.y,'__DEFAULT').setOrigin(168/256,238/256).setScale(HEAD_SCALE).setRotation(h.rotation).setVisible(false),frame:40,clip:'head-idle',since:0}));
    this.hero=this.add.image(0,0,'__DEFAULT').setVisible(false);this.item=this.add.image(0,0,'__DEFAULT').setVisible(false);
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{
      if(!this.ready||this.loading)return;const at=this.cameras.main.getWorldPoint(p.x,p.y);
      if(this.kind==='dragon'){
        for(let i=2;i>=0;i--)if(this.boss.hp[i]>0&&this.hitHead(i,at)){this.select(i);return;}
      }else if(this.hitWolf(at)){this.selected=0;return;}
      this.destination={x:Phaser.Math.Clamp(at.x,200,810),y:Phaser.Math.Clamp(at.y,105,455)};this.pendingAttack=false;
    });
    this.input.enabled=!updateHeld;
    this.scale.on('resize',()=>this.layout());this.layout();
    this.events.once('shutdown',()=>this.packs.destroy());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.setPause(true);});
    void this.choose('wolf','melee');
  }
  layout(){const w=this.scale.width,h=this.scale.height;this.cameras.main.setZoom(Math.min(w/(w<h?760:900),h/500)).centerOn(w<h?610:555,265);}
  roleAssets(role:Role):ReferenceImage[]{
    if(role==='melee')return [{key:'reference-guardian',file:'actors/guardian.webp',width:1254,height:1254},
      {key:'reference-equipment',file:'actors/equipment.webp',width:1254,height:1254}];
    const keys=role==='bow'?['factory-ivan-prince','factory-ivan-hunter']:['factory-yaga-forest','factory-yaga-staff'];
    return keys.map(key=>factoryCatalog.find(a=>a.key===key)!);
  }
  async choose(kind:ReferenceKind,role:Role){
    const epoch=++this.epoch,started=performance.now();this.loading=true;this.error=null;$('sample-load').hidden=false;
    const keys=kind==='wolf'?data.wolfAssets:data.dragonAssets;
    try{
      const commit=await this.packs.prepare([...data.assets.filter(a=>keys.includes(a.key)),...this.roleAssets(role)]);
      if(epoch!==this.epoch)return;
      // Remove every old sprite reference before destroying its textures.
      this.hide();commit();this.kind=kind;this.role=role;this.registerHero();this.ready=true;this.reset();this.loadMs=performance.now()-started;
      document.querySelectorAll<HTMLButtonElement>('[data-role]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.role===role)));
      $('wolf').setAttribute('aria-pressed',String(kind==='wolf'));$('dragon').setAttribute('aria-pressed',String(kind==='dragon'));
      $('head-targets').hidden=kind!=='dragon';
      document.querySelectorAll<HTMLButtonElement>('[data-pose]').forEach(button=>button.disabled=kind==='dragon'&&button.dataset.pose!=='attack');
      ($('mirror') as HTMLButtonElement).disabled=kind==='dragon';
    }catch(error){if(epoch===this.epoch)this.error=error instanceof Error?error.message:String(error);}
    finally{if(epoch===this.epoch){this.loading=false;$('sample-load').hidden=true;this.status();}}
  }
  registerHero(){
    if(this.role==='melee'){
      const tex=this.textures.get('reference-guardian');
      for(const [name,f] of Object.entries(bodyDefinitions.guardian.frames)){const r=f.rect;if(!tex.has(name))tex.add(name,0,r.x,r.y,r.width,r.height);}
      const e=this.textures.get('reference-equipment'),r=weaponDefinitions.blade.rect;if(!e.has('blade'))e.add('blade',0,r.x,r.y,r.width,r.height);
    }else{
      for(const a of this.roleAssets(this.role)){const tex=this.textures.get(a.key);for(const [clip,frames]of Object.entries(factoryFrames[a.key]))frames.forEach(([x,y,w,h],i)=>{if(!tex.has(clip+i))tex.add(clip+i,0,x,y,w,h);});}
    }
  }
  hide(){this.body.setVisible(false);this.wolf.sprite.setVisible(false);this.necks.forEach(n=>n.sprite.setVisible(false));this.hero.setVisible(false);this.item.setVisible(false);}
  release(){this.epoch++;this.hide();this.ready=false;this.loading=false;this.packs.release();this.ink.clear();this.marks.clear();this.bullets=[];this.pendingAttack=false;$('sample-load').hidden=true;this.error=null;this.status();}
  cancel(){this.epoch++;this.packs.cancel();this.loading=false;$('sample-load').hidden=true;this.status();}
  reset(){this.boss=newBoss();this.wolfHp=144;this.heroHp=240;this.simTime=0;this.nextAttack=3;this.activeHead=null;this.bullets=[];this.bossBolts=[];this.contacts=[];this.hits=[];this.heroAt={x:300,y:390};this.destination=null;this.pendingAttack=false;this.heroAction=-100;this.heroHitAt=-100;this.wolfMode='idle';this.manualPose=false;this.mirror=false;this.wolfSince=0;this.selected=0;this.walkDistance=0;this.setPause(updateHeld);this.necks.forEach(n=>{n.clip='head-idle';n.since=0;});this.status();}
  setPause(paused:boolean){this.paused=paused;$('pause').textContent=paused?'Продолжить':'Пауза';}
  select(id:number){if(this.boss.hp[id]<=0)return;this.boss.target=id;this.selected=id;this.status();}
  pose(pose:string){if(!this.ready)return;if(this.kind==='dragon'){if(pose==='attack'&&this.activeHead===null)this.nextAttack=this.simTime;return;}this.manualPose=true;this.wolfMode=pose;this.wolfSince=this.simTime;if(pose==='walk')this.walkDistance=0;this.wolfAttackApplied=false;this.pendingAttack=false;}
  hitHead(id:number,at:Point){const local=headLocal(id,at),s=skull(this.necks[id].frame);return Math.hypot(local.x-s.x,local.y-s.y)<=53&&alphaContact(this.necks[id].frame,local);}
  hitWolf(at:Point){const s=this.wolf.sprite;return alphaContact(this.wolf.frame,{x:128+(at.x-s.x)/(s.scaleX),y:220+(at.y-s.y)/s.scaleY});}
  targetPoint(id=this.boss.target):Point{return this.kind==='wolf'?{x:this.wolf.sprite.x+(this.wolf.sprite.scaleX<0?-30:30),y:this.wolf.sprite.y-65}:headWorld(id,skull(this.necks[id].frame));}
  attack(){if(!this.ready||this.loading||this.paused||this.heroHp<=0)return;if(this.kind==='wolf'&&this.wolfHp<=0||this.kind==='dragon'&&!this.boss.phase)return;this.pendingAttack=true;this.destination=null;}
  damage(id:number,at:Point,role:Role){
    // Both direct and projectile contacts must intersect the currently visible target.
    const contact=this.kind==='wolf'?this.hitWolf(at):this.hitHead(id,at);
    this.lastContact={time:this.simTime,role,target:id,point:at,contact};this.contacts.push(this.lastContact);
    if(!contact)return;
    if(this.kind==='wolf'){this.wolfHp=Math.max(0,this.wolfHp-36);this.wolfMode=this.wolfHp?'hit':'death';this.wolfSince=this.simTime;}
    else {damageHead(this.boss,id,36);const n=this.necks[id];n.clip=this.boss.hp[id]?'head-hit':'head-down';n.since=this.simTime;if(this.activeHead===id){this.activeHead=null;this.nextAttack=this.simTime+.8;}}
    this.hits.push({at,since:this.simTime,role});this.status();
  }
  update(_t:number,delta:number){
    const dt=this.ready&&!this.loading&&!this.paused?Math.min(delta/1000,.05):0;this.simTime+=dt;
    this.drawGround();if(!this.ready)return;
    this.updateCreature(dt);this.updateHero(dt);this.drawEffects();this.status();
  }
  applyFrame(f:Figure,clip:string,time:number){f.frame=frameAt(clip,time);const entry=data.frames[f.frame];f.sprite.setTexture(entry.key,String(f.frame)).setVisible(true);}
  updateCreature(dt:number){
    if(this.kind==='wolf'){
      this.body.setVisible(false);this.necks.forEach(n=>n.sprite.setVisible(false));
      const elapsed=this.simTime-this.wolfSince;
      if(['attack','hit'].includes(this.wolfMode)&&elapsed>=data.clips['wolf-'+this.wolfMode].indices.length/data.clips['wolf-'+this.wolfMode].fps)this.wolfMode='idle';
      if(this.wolfMode==='walk'){this.walkDistance+=dt*70;const leg=Math.floor(this.walkDistance/170)%2;this.wolf.sprite.x=leg===0?510+this.walkDistance%170:680-this.walkDistance%170;this.wolf.sprite.scaleX=(leg===0?1:-1)*(this.mirror?-1:1)*.72;}
      else {this.wolf.sprite.x=610;this.wolf.sprite.scaleX=(this.manualPose?(this.mirror?-1:1):(this.heroAt.x<610?-1:1))*.72;}
      if(!this.manualPose&&this.wolfHp>0&&this.wolfMode==='idle'&&this.simTime>=this.nextAttack&&Math.hypot(this.heroAt.x-610,this.heroAt.y-325)<150){this.wolfMode='attack';this.wolfSince=this.simTime;this.wolfAttackApplied=false;this.nextAttack=this.simTime+2.4;}
      this.applyFrame(this.wolf,'wolf-'+this.wolfMode,this.wolfMode==='walk'?this.walkDistance/70:elapsed);
      this.wolf.sprite.setTint(this.wolfMode==='hit'&&elapsed<.16?0xff7777:0xffffff);
      if(this.wolfMode==='attack'&&!this.wolfAttackApplied&&this.simTime-this.wolfSince>=7/12){this.wolfAttackApplied=true;const point={x:610+(this.wolf.sprite.scaleX<0?-95:95),y:300};this.hits.push({at:point,since:this.simTime,role:'bite'});if(!this.manualPose&&Math.hypot(this.heroAt.x-point.x,this.heroAt.y-60-point.y)<65){this.heroHp=Math.max(0,this.heroHp-16);this.heroHitAt=this.simTime;}}
      return;
    }
    this.wolf.sprite.setVisible(false);this.body.setTexture('creature-body').setVisible(true).setScale(.75,.75+Math.sin(this.simTime*2)*.003);
    if(this.activeHead===null&&this.simTime>=this.nextAttack){this.activeHead=nextHead(this.boss);this.attackSince=this.simTime;this.warnedAt={...this.heroAt};this.headAttackApplied=false;if(this.activeHead!==null){const n=this.necks[this.activeHead];n.clip='head-attack';n.since=this.simTime;}}
    for(let i=0;i<3;i++){
      const n=this.necks[i],elapsed=this.simTime-n.since;
      if(n.clip==='head-hit'&&elapsed>=.34){n.clip='head-idle';n.since=this.simTime;}
      if(n.clip==='head-attack'&&elapsed>=1){n.clip='head-idle';n.since=this.simTime;}
      this.applyFrame(n,n.clip,this.simTime-n.since);n.sprite.setTint(this.boss.hp[i]>0?(n.clip==='head-hit'&&elapsed<.16?0xff7777:0xffffff):0x66765a);
    }
    const id=this.activeHead;
    if(id!==null){
      if(!this.boss.hp[id]){this.activeHead=null;this.nextAttack=this.simTime+.8;}
      else if(this.simTime-this.attackSince>=.625&&!this.headAttackApplied){
        this.headAttackApplied=true;const at=this.targetPoint(id);this.hits.push({at,since:this.simTime,role:'boss'});
        if(id===0)this.bossBolts.push({at:{...at},to:{...this.warnedAt}});
        else {const dx=this.warnedAt.x-at.x,dy=this.warnedAt.y-at.y,aim=Math.atan2(dy,dx),angle=Math.atan2(this.heroAt.y-at.y,this.heroAt.x-at.x);
          const hit=id===1?Math.hypot(this.heroAt.x-at.x,this.heroAt.y-at.y)<245&&Math.abs(Phaser.Math.Angle.Wrap(angle-aim))<.4:Math.hypot(this.heroAt.x-this.warnedAt.x,this.heroAt.y-this.warnedAt.y)<42&&Math.hypot(this.warnedAt.x-at.x,this.warnedAt.y-at.y)<160;
          if(hit){this.heroHp=Math.max(0,this.heroHp-16);this.heroHitAt=this.simTime;}}
      }
      if(this.simTime-this.attackSince>=1.15){this.activeHead=null;this.nextAttack=this.simTime+(this.boss.phase===1?1.2:2);}
    }
    for(const bolt of [...this.bossBolts]){const dx=bolt.to.x-bolt.at.x,dy=bolt.to.y-bolt.at.y,d=Math.hypot(dx,dy),step=dt*260;
      if(d<step+8){if(Math.hypot(this.heroAt.x-bolt.at.x,this.heroAt.y-bolt.at.y)<30){this.heroHp=Math.max(0,this.heroHp-16);this.heroHitAt=this.simTime;}this.bossBolts.splice(this.bossBolts.indexOf(bolt),1);}else{bolt.at.x+=dx/d*step;bolt.at.y+=dy/d*step;}}
  }
  updateHero(dt:number){
    const target=this.targetPoint();let moving=false;
    if(this.pendingAttack&&this.simTime-this.heroAction>1.3){
      const d=Math.hypot(this.heroAt.x-target.x,this.heroAt.y-target.y);
      const desired=this.role==='melee'?attackReach.melee*.65:attackReach[this.role];
      if(d>desired||(this.role==='melee'&&this.heroAt.x>target.x-15))this.destination={x:target.x-attackReach[this.role]*(this.role==='melee'?.45:.75),y:target.y+16};
      else {this.destination=null;this.pendingAttack=false;this.heroAction=this.simTime;this.heroReleased=false;}
    }
    if(this.destination){const dx=this.destination.x-this.heroAt.x,dy=this.destination.y-this.heroAt.y,d=Math.hypot(dx,dy),step=Math.min(d,dt*185);if(d>1){this.heroAt.x+=dx/d*step;this.heroAt.y+=dy/d*step;moving=step>0;}else this.destination=null;}
    const elapsed=this.simTime-this.heroAction,acting=elapsed>=0&&elapsed<1.3;
    const release=this.role==='melee'?.38:this.role==='bow'?.6:.75;
    if(acting&&elapsed>=release&&!this.heroReleased){
      this.heroReleased=true;const id=this.boss.target,to=this.targetPoint(id);
      if(this.role==='melee'){if(Math.hypot(this.heroAt.x-to.x,this.heroAt.y-to.y)<=attackReach.melee+8)this.damage(id,to,this.role);else this.pendingAttack=true;}
      else {const from={x:this.heroAt.x+(this.role==='bow'?381.08-273:334.432-273)*.45,y:this.heroAt.y+(this.role==='bow'?135.056-344:136.737-344)*.45};this.bullets.push({from,at:{...from},to:{...to},target:id,role:this.role,age:0});}
    }
    for(const bullet of [...this.bullets]){
      bullet.age+=dt;const dest=this.targetPoint(bullet.target);const dx=dest.x-bullet.at.x,dy=dest.y-bullet.at.y,d=Math.hypot(dx,dy),step=dt*420;
      if(d<=step+6){this.damage(bullet.target,dest,bullet.role);this.bullets.splice(this.bullets.indexOf(bullet),1);}
      else {bullet.at.x+=dx/d*step;bullet.at.y+=dy/d*step;}
    }
    this.drawHero(moving,acting,elapsed);
  }
  drawHero(moving:boolean,acting:boolean,elapsed:number){
    this.hero.setPosition(this.heroAt.x,this.heroAt.y).setVisible(true).setTint(this.heroHp?(this.simTime-this.heroHitAt<.15?0xff7777:0xffffff):0x888888);
    if(this.role==='melee'){
      const pose=acting?(elapsed<.3?'windup':elapsed<.55?'strike':'idle'):moving?'walk-a':'idle';
      const frame=bodyDefinitions.guardian.frames[pose],r=frame.rect;this.hero.setTexture('reference-guardian',pose).setOrigin((frame.foot.x-r.x)/r.width,(frame.foot.y-r.y)/r.height).setScale(.29);
      const weapon=weaponDefinitions.blade,wr=weapon.rect;
      this.item.setTexture('reference-equipment','blade').setOrigin((weapon.grip.x-wr.x)/wr.width,(weapon.grip.y-wr.y)/wr.height).setScale(.07)
        .setPosition(this.heroAt.x+(frame.hand.x-frame.foot.x)*.29,this.heroAt.y+(frame.hand.y-frame.foot.y)*.29)
        .setRotation(acting?(elapsed<.3?-.7:elapsed<.55?1.9:.7):.7).setVisible(true);
    }else {
      const body=this.role==='bow'?'factory-ivan-prince':'factory-yaga-forest',item=this.role==='bow'?'factory-ivan-hunter':'factory-yaga-staff';
      const action=this.role==='bow'?'bow':'cast',clip=acting?action:moving?'walk':'idle';
      const release=this.role==='bow'?25:33,at=this.role==='bow'?.6:.75;
      const raw=acting?(elapsed<at?elapsed/at*release:release+(elapsed-at)*(this.role==='bow'?25:30)):this.simTime*(moving?24:25);
      const n=factoryFrames[body][clip].length,index=acting?Math.min(n-1,Math.floor(raw)):Math.floor(raw)%n;this.heroFrame=index;
      for(const [sprite,key] of [[this.hero,body],[this.item,item]] as const){
        const frames=factoryFrames[key][clip];if(!frames){sprite.setVisible(false);continue;}
        const [, ,w,h,fx,fy]=frames[index];sprite.setTexture(key,clip+index).setOrigin(fx/w,fy/h).setPosition(this.heroAt.x,this.heroAt.y).setScale(1).setVisible(true);
      }
    }
  }
  drawGround(){this.ground.clear();this.ground.fillStyle(0x243b2b,.2);this.ground.fillEllipse(665,385,490,165);this.ground.lineStyle(1,0xacc08a,.12);for(let y=100;y<=450;y+=50)this.ground.lineBetween(190,y,990,y);}
  drawEffects(){
    this.ink.clear();this.marks.clear();
    this.ink.fillStyle(0x101e19,.3);this.ink.fillEllipse(this.heroAt.x,this.heroAt.y,55,18);
    if(this.kind==='dragon'){
      for(let i=0;i<3;i++){const p=this.targetPoint(i);this.ink.lineStyle(i===this.boss.target?3:1,i===this.boss.target?0xeed590:0xabbc86,this.boss.hp[i]? .8:.25);this.ink.strokeEllipse(p.x,p.y,74,55);
        this.ink.fillStyle(0x14271c,.9);this.ink.fillRect(p.x-30,p.y-48,60,6);this.ink.fillStyle(this.boss.hp[i]?0xc5c97b:0x666666,1);this.ink.fillRect(p.x-30,p.y-48,60*this.boss.hp[i]/108,6);
      }
      if(this.activeHead!==null&&this.simTime-this.attackSince<.95){const id=this.activeHead,p=this.targetPoint(id),aim=Math.atan2(this.warnedAt.y-p.y,this.warnedAt.x-p.x);this.ink.lineStyle(3,0xf5a34d,.9);
        if(id===1){const a={x:p.x+Math.cos(aim-.4)*245,y:p.y+Math.sin(aim-.4)*245},b={x:p.x+Math.cos(aim+.4)*245,y:p.y+Math.sin(aim+.4)*245};this.ink.fillStyle(0xed9b45,this.headAttackApplied?.4:.12);this.ink.fillTriangle(p.x,p.y,a.x,a.y,b.x,b.y);this.ink.strokeTriangle(p.x,p.y,a.x,a.y,b.x,b.y);}
        else if(id===2)this.ink.strokeCircle(this.warnedAt.x,this.warnedAt.y,42);
        else this.ink.lineBetween(p.x,p.y,this.warnedAt.x,this.warnedAt.y);}
    }
    for(const bolt of this.bossBolts){this.ink.fillStyle(0xffb05c,1);this.ink.fillCircle(bolt.at.x,bolt.at.y,8);}
    for(const b of this.bullets){this.ink.lineStyle(b.role==='magic'?5:3,b.role==='magic'?0x9fe5ee:0xf4d093,1);this.ink.lineBetween(b.at.x-14,b.at.y,b.at.x,b.at.y);}
    this.hits=this.hits.filter(h=>this.simTime-h.since<.35);
    for(const hit of this.hits){const t=(this.simTime-hit.since)/.35;this.ink.lineStyle(4,hit.role==='magic'?0xa4f4fa:0xf3cb83,1-t);this.ink.strokeCircle(hit.at.x,hit.at.y,8+t*28);}
    if(this.contours){
      const draw=(f:Figure,transform:(p:Point)=>Point)=>{this.marks.lineStyle(1,0xffaa77,.6);for(let y=0;y<32;y++)for(let x=0;x<32;x++)if((data.frames[f.frame].mask[y]>>>x)&1){const p=transform({x:x*8+4,y:y*8+4});this.marks.strokeCircle(p.x,p.y,2);}};
      if(this.kind==='wolf')draw(this.wolf,p=>({x:this.wolf.sprite.x+(p.x-128)*this.wolf.sprite.scaleX,y:this.wolf.sprite.y+(p.y-220)*.72}));
      else this.necks.forEach((f,i)=>draw(f,p=>headWorld(i,p)));
    }
  }
  status(){
    $('sample-status').textContent=this.error??(!this.ready?'Набор выгружен. Выберите существо.':this.kind==='wolf'?`Волколак ${this.wolfHp}/144 · ${this.wolfMode} · Герой ${this.heroHp}/240`:`Горыныч · ${this.boss.phase?`голов: ${this.boss.phase}`:'все головы выведены'} · HP ${this.boss.hp.reduce((a,b)=>a+b,0)}/324 · Герой ${this.heroHp}/240`);
    document.querySelectorAll<HTMLButtonElement>('[data-head]').forEach((b,i)=>{b.textContent=`${heads[i].name} · ${this.boss.hp[i]}`;b.disabled=!this.boss.hp[i];b.setAttribute('aria-pressed',String(i===this.boss.target));});
  }
  snapshot(){return {ready:this.ready,loading:this.loading,error:this.error,kind:this.kind,role:this.role,time:this.simTime,paused:this.paused,boss:structuredClone(this.boss),wolfHp:this.wolfHp,heroHp:this.heroHp,hero:{...this.heroAt,frame:this.heroFrame},wolf:{frame:this.wolf.frame,pose:this.wolfMode,x:this.wolf.sprite.x,mirrored:this.wolf.sprite.scaleX<0},heads:this.necks.map((n,i)=>({frame:n.frame,clip:n.clip,target:this.targetPoint(i),hp:this.boss.hp[i]})),lastContact:this.lastContact,contacts:structuredClone(this.contacts),loadMs:this.loadMs,resources:this.packs.diagnostics(),textures:this.textures.getTextureKeys(),build:__BUILD_INFO__};}
}
const scene=new ReferenceScene();
document.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=true);
let bootError:string|null=null;
let updateHeld=false,previousPause=false;
const updateHost={
 canPrepare:()=>!updateHeld&&!scene.loading,
 async prepare(){
  if(scene.loading||updateHeld)return false;
  previousPause=scene.paused;updateHeld=true;scene.setPause(true);
  if(scene.input)scene.input.enabled=false;
  $('creature-app').setAttribute('inert','');$('sample-updating').hidden=false;
  return true;
 },
 release(){
  if(!updateHeld)return;updateHeld=false;scene.setPause(previousPause);
  if(scene.input)scene.input.enabled=true;
  $('creature-app').removeAttribute('inert');$('sample-updating').hidden=true;
 },
};
void prepareReferencePlatform(updateHost,message=>{$('sample-status').textContent=message;}).then(()=>{
 // A release link may bypass an older HTML cache. Once the exact worker owns
 // this document, keep the canonical cached URL for subsequent offline reopens.
 const entryURL=new URL(location.href);
 if(entryURL.searchParams.has('refresh')){entryURL.searchParams.delete('refresh');history.replaceState(history.state,'',entryURL.href);}
 const game=new Phaser.Game({type:Phaser.WEBGL,parent:'sample-stage',backgroundColor:'rgba(0,0,0,0)',transparent:true,
  scale:{mode:Phaser.Scale.RESIZE,width:$('sample-stage').clientWidth,height:$('sample-stage').clientHeight},scene,
  render:{antialias:true,roundPixels:false},audio:{noAudio:true},fps:{target:60}});
 new ResizeObserver(()=>game.scale.resize($('sample-stage').clientWidth,$('sample-stage').clientHeight)).observe($('sample-stage'));
}).catch(error=>{bootError=error instanceof Error?error.message:String(error);$('sample-status').textContent=bootError;$('sample-retry').hidden=false;($('sample-retry') as HTMLButtonElement).disabled=false;});
$('sample-retry').onclick=()=>location.reload();
$('wolf').onclick=()=>void scene.choose('wolf',scene.role);$('dragon').onclick=()=>void scene.choose('dragon',scene.role);
$('pause').onclick=()=>scene.setPause(!scene.paused);$('release').onclick=()=>scene.release();$('cancel-load').onclick=()=>scene.cancel();
$('reset').onclick=()=>scene.ready?scene.reset():void scene.choose(scene.kind,scene.role);$('attack').onclick=()=>scene.attack();
$('mirror').onclick=()=>{scene.mirror=!scene.mirror;};$('contact').onclick=()=>{scene.contours=!scene.contours;};
document.querySelectorAll<HTMLButtonElement>('[data-role]').forEach(b=>b.onclick=()=>void scene.choose(scene.kind,b.dataset.role as Role));
document.querySelectorAll<HTMLButtonElement>('[data-head]').forEach(b=>b.onclick=()=>scene.select(Number(b.dataset.head)));
document.querySelectorAll<HTMLButtonElement>('[data-pose]').forEach(b=>b.onclick=()=>scene.pose(b.dataset.pose!));
window.addEventListener('pagehide',()=>{if(scene.packs)scene.release();});
// Read-only diagnostics, no hidden damage/teleport commands in the review path.
(window as unknown as {restoreCreatures:unknown}).restoreCreatures={snapshot:()=>scene.packs?scene.snapshot():{ready:false,error:bootError}};
