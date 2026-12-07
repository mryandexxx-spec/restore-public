export const TYPES=Object.freeze({
 arrow:{visual:'arrow',speed:430,radius:3,damage:20,clip:'bow',emitterX:65.1,lift:121},
 fire:{visual:'fire',speed:270,radius:7,damage:25,clip:'cast',emitterX:54.8,lift:134.75},
 ice:{visual:'ice',speed:330,radius:5,damage:20,clip:'cast',emitterX:54.8,lift:134.75}
});
export const CLIP=1.92,RELEASE=.96,FIXED=1/120;
export function segmentCircle(a,b,c,r){
 const dx=b.x-a.x,dy=b.y-a.y,fx=a.x-c.x,fy=a.y-c.y,A=dx*dx+dy*dy,C=fx*fx+fy*fy-r*r;
 if(C<=0)return 0;if(A<1e-14)return null;const B=2*(fx*dx+fy*dy),D=B*B-4*A*C;if(D<0)return null;
 const t=(-B-Math.sqrt(D))/(2*A);return t>=0&&t<=1?t:null;
}
export function segmentRect(a,b,r){
 let lo=0,hi=1;for(const [v,d,min,max] of [[a.x,b.x-a.x,r.x,r.x+r.width],[a.y,b.y-a.y,r.y,r.y+r.height]]){
  if(Math.abs(d)<1e-12){if(v<min||v>max)return null;continue;}
  let t1=(min-v)/d,t2=(max-v)/d;if(t1>t2)[t1,t2]=[t2,t1];lo=Math.max(lo,t1);hi=Math.min(hi,t2);if(lo>hi)return null;
 }return lo>=0&&lo<=1?lo:null;
}
export class ShotWorld{
 constructor(config={}){this.config={type:'arrow',count:1,pattern:'parallel',attackRange:420,maxTravel:520,power:1,auto:true,...config};this.time=0;this.acc=0;this.attack=null;this.nextAttackAt=0;this.projectiles=[];this.free=[];this.targets=[{id:'target',x:300,y:0,radius:20,hp:1000}];this.walls=[];this.events=[];this.serial=0;this.attackSerial=0;this.stats={released:0,hits:0,blocked:0,expired:0,damage:0,cancelled:0};this.active=true;}
 emit(kind,data={}){const e={kind,time:this.time,...data};this.events.push(e);if(this.events.length>400)this.events.shift();return e;}
 target(){return this.targets.filter(t=>t.hp>0&&Math.hypot(t.x,t.y)<=this.config.attackRange+t.radius).sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y))[0]??null;}
 begin(){if(!this.active||this.attack||this.time+1e-8<this.nextAttackAt||!this.target())return false;
  const c={...this.config},type={...TYPES[c.type],damage:TYPES[c.type].damage*c.power};
  this.attack={id:++this.attackSerial,start:this.time,config:c,type,next:0,duration:CLIP*(c.pattern==='burst'?c.count:1)};this.emit('begin',{attackId:this.attack.id});return true;
 }
 cancelAttack(){if(this.attack){this.emit('cancel',{attackId:this.attack.id});this.stats.cancelled++;this.attack=null;this.nextAttackAt=this.time+.35;}}
 finish(){this.cancelAttack();for(const p of this.projectiles)this.free.push(p);this.projectiles=[];this.active=false;this.emit('finish');}
 advance(dt){if(!Number.isFinite(dt)||dt<0)throw new Error('Invalid simulation dt');if(!this.active)return;this.acc+=dt;while(this.acc+1e-10>=FIXED){this.step(FIXED);this.acc-=FIXED;}}
 launch(a,target,index){
  const c=a.config,n=c.count,pattern=c.pattern,origin={x:a.type.emitterX,y:0};
  const base=Math.atan2(target.y-origin.y,target.x-origin.x),spread=pattern==='fan'?.19:pattern==='burst'?0:.025;
  const theta=base+(pattern==='burst'?0:(index-(n-1)/2)*spread),offset=pattern==='parallel'?(index-(n-1)/2)*8:0;
  const p=this.free.pop()??{};Object.assign(p,{id:++this.serial,attackId:a.id,index,type:a.type.visual,x:origin.x-Math.sin(base)*offset,y:origin.y+Math.cos(base)*offset,vx:Math.cos(theta)*a.type.speed,vy:Math.sin(theta)*a.type.speed,speed:a.type.speed,radius:a.type.radius,damage:a.type.damage,travel:0,maxTravel:c.maxTravel,age:0,lift:a.type.lift,nominal:Math.max(1,Math.hypot(target.x-origin.x,target.y-origin.y))});
  this.projectiles.push(p);this.stats.released++;this.emit('release',{id:p.id,attackId:a.id,index,x:p.x,y:p.y,type:p.type});
 }
 step(dt){
  this.time+=dt;
  if(this.config.auto&&!this.attack)this.begin();
  const a=this.attack;
  if(a){
   const elapsed=this.time-a.start,c=a.config;
   while(a.next<(c.pattern==='burst'?c.count:1)&&elapsed+1e-8>=RELEASE+a.next*CLIP){
    const target=this.target();if(!target){this.cancelAttack();break;}
    if(c.pattern==='burst')this.launch(a,target,a.next);else for(let i=0;i<c.count;i++)this.launch(a,target,i);
    a.next++;
   }
   if(this.attack===a&&elapsed+1e-8>=a.duration){this.attack=null;this.nextAttackAt=this.time+.30;this.emit('recovery',{attackId:a.id});}
  }
  const keep=[];
  for(const p of this.projectiles){
   const travel=Math.min(p.speed*dt,Math.max(0,p.maxTravel-p.travel)),from={x:p.x,y:p.y},to={x:p.x+p.vx/p.speed*travel,y:p.y+p.vy/p.speed*travel};
   let contact=null;
   for(const wall of this.walls){const box={x:wall.x-p.radius,y:wall.y-p.radius,width:wall.width+2*p.radius,height:wall.height+2*p.radius},t=segmentRect(from,to,box);if(t!==null&&(!contact||t<contact.t))contact={t,kind:'wall',wall};}
   for(const target of this.targets){if(target.hp<=0)continue;const t=segmentCircle(from,to,target,target.radius+p.radius);if(t!==null&&(!contact||t<contact.t))contact={t,kind:'target',target};}
   p.age+=dt;
   if(contact){p.x=from.x+(to.x-from.x)*contact.t;p.y=from.y+(to.y-from.y)*contact.t;
    if(contact.kind==='target'){contact.target.hp=Math.max(0,contact.target.hp-p.damage);this.stats.hits++;this.stats.damage+=p.damage;this.emit('hit',{id:p.id,targetId:contact.target.id,x:p.x,y:p.y,damage:p.damage,lift:121});}
    else{this.stats.blocked++;this.emit('blocked',{id:p.id,x:p.x,y:p.y,lift:121});}
    this.free.push(p);continue;
   }
   p.x=to.x;p.y=to.y;p.travel+=travel;
   if(p.travel+1e-8>=p.maxTravel||p.age>8){this.stats.expired++;this.emit('expired',{id:p.id,x:p.x,y:p.y});this.free.push(p);}else keep.push(p);
  }this.projectiles=keep;
 }
 pose(){const a=this.attack;if(!a)return{clip:TYPES[this.config.type].clip,elapsed:0};return{clip:a.type.clip,elapsed:(this.time-a.start)%CLIP};}
}
