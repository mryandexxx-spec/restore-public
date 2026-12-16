// Experimental shared encounter. Original exploration and restoration contract reused.
import {createWorld as baseWorld,heroes,scenario,enter as baseEnter,step as baseStep} from './core.mjs';
export const mary={id:'marya',name:'Марья Моревна',color:0x569b91,hp:112,speed:4.15,range:2.05,damage:23,cooldown:.76,skill:48};
export const bossSpec={id:'koschei',name:'Кощей Бессмертный',hp:260,phaseThreshold:.5,
 attacks:[{id:'sweep',name:'Круг проклятия',radius:2.55,duration:1.04,damage:23,target:'self',color:0xc986de},{id:'curse',name:'Печать тлена',radius:1.75,duration:1.18,damage:29,target:'player',color:0xf5a75f}]};
const clamp=(v,n)=>Math.max(-n,Math.min(n,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const living=w=>w.roster.map((_,i)=>i).filter(i=>w.hp[i]>0);
export function createWorld(){const w=baseWorld([mary,...heroes],{...scenario,enemies:[[0,2]]});return Object.assign(w,{boss:null,action:null,dodgePose:0,heroHit:0,facing:1,impact:null,metrics:{casts:0,avoided:0,phase:0}});}
export function enter(w){const result=baseEnter(w);if(result==='entered'){const b=w.enemies[0];Object.assign(b,{id:'koschei',hp:bossSpec.hp,maxHp:bossSpec.hp,phase:1,cd:.75,windup:null,attackIndex:0,castPose:0,hitPose:0,dir:-1,moving:false});w.boss=b;w.metrics={casts:0,avoided:0,phase:1};w.action=null;w.dodgePose=0;w.heroHit=0;w.facing=1;w.attack=w.skill=w.dodge=w.immune=w.flash=0;w.impact=null;}else if(result==='returned'){w.boss=null;w.action=null;w.impact=null;w.dodgePose=w.heroHit=0;w.attack=w.skill=w.dodge=w.immune=w.flash=0;}return result;}
function chooseAttack(b){return bossSpec.attacks[b.attackIndex++%bossSpec.attacks.length];}
function startCast(w,b){const s=chooseAttack(b),p=b.phase===2;const origin=s.target==='self'?b:w;const duration=s.duration*(p?.78:1);b.windup={...s,duration,remaining:duration,x:origin.x,z:origin.z,damage:s.damage*(p?1.18:1)};b.moving=false;}
function releaseCast(w,b){const a=b.windup;b.windup=null;b.castPose=.23;b.cd=b.phase===2?.78:1.18;w.metrics.casts++;w.impact={...a,remaining:.22};if(dist(w,a)<=a.radius&&!w.immune){w.hp[w.hero]=Math.max(0,w.hp[w.hero]-a.damage);w.heroHit=.24;}else w.metrics.avoided++;}
function applyHeroHit(w,b,a){const h=w.roster[a.hero],isSkill=a.kind==='skill';if(w.hero!==a.hero||w.hp[a.hero]<=0||b.hp<=0||dist(w,b)>h.range+(isSkill?1.2:.15))return;b.hp=Math.max(0,b.hp-(isSkill?h.skill:h.damage));b.hitPose=.18;w.hits++;w.flash=.16;w.impact={id:'heroHit',x:b.x,z:b.z,radius:isSkill?1.25:.85,color:0xefd283,remaining:.16};if(b.hp<=0){b.windup=null;b.moving=false;w.result='victory';w.action=null;return;}if(b.hp<=bossSpec.hp*bossSpec.phaseThreshold){b.phase=2;w.metrics.phase=2;}}
export function step(w,dt,input={}){
 dt=Math.min(.05,Math.max(0,dt));
 if(w.scene==='map'){baseStep(w,dt,input);return;}
 w.t+=dt;
 for(const k of ['attack','dodge','immune','skill','flash','dodgePose','heroHit'])w[k]=Math.max(0,w[k]-dt);
 if(w.impact){w.impact.remaining-=dt;if(w.impact.remaining<=0)w.impact=null;}
 const b=w.boss;if(!b||w.result)return;
 b.castPose=Math.max(0,b.castPose-dt);b.hitPose=Math.max(0,b.hitPose-dt);b.cd=Math.max(0,b.cd-dt);b.moving=false;
 if(input.swap){const a=living(w);if(a.length>1){w.hero=a[(a.indexOf(w.hero)+1)%a.length];w.action=null;w.heroHit=0;}}
 const h=w.roster[w.hero],dx=Number(input.x)||0,dz=Number(input.z)||0,len=Math.max(1,Math.hypot(dx,dz)),nx=dx/len,nz=dz/len;
 if(Math.abs(nx)>.03)w.facing=nx>0?1:-1;
 if(input.dodge&&w.dodge===0){w.dodge=2;w.immune=.45;w.dodgePose=.3;w.action=null;const l=Math.hypot(nx,nz);w.x+=(l?nx/l:w.facing)*2.1;w.z+=(l?nz/l:0)*2.1;}
 w.x=clamp(w.x+nx*h.speed*dt,w.config.bounds[0]);w.z=clamp(w.z+nz*h.speed*dt,w.config.bounds[1]);
 if(w.action){const a=w.action;a.elapsed+=dt;if(!a.applied&&a.elapsed>=a.impactAt){a.applied=true;applyHeroHit(w,b,a);}if(w.result)return;if(w.action&&a.elapsed>=a.duration)w.action=null;}
 if(!w.action&&!w.dodgePose){const d=dist(w,b),skill=input.skill&&w.skill===0&&d<=h.range+1.2;
 if(skill||w.attack===0&&d<=h.range){if(skill)w.skill=5;w.attack=h.cooldown;w.facing=b.x<w.x?-1:1;w.action={kind:skill?'skill':'attack',hero:w.hero,elapsed:0,impactAt:.21,duration:skill?.62:.5,applied:false};}}
 if(b.windup){b.windup.remaining-=dt;if(b.windup.remaining<=0)releaseCast(w,b);}else if(!b.castPose){
 const d=dist(w,b),next=bossSpec.attacks[b.attackIndex%bossSpec.attacks.length];b.dir=w.x<b.x?-1:1;
 if(!b.cd&&(next.target==='player'||d<=2.8))startCast(w,b);
 else if(d>2.0){const speed=b.phase===2?2.25:1.6;b.x=clamp(b.x+(w.x-b.x)/d*speed*dt,7.3);b.z=clamp(b.z+(w.z-b.z)/d*speed*dt,4.7);b.moving=true;}
 }
 if(w.hp[w.hero]<=0){const alive=living(w);w.action=null;if(!alive.length){w.result='defeat';b.windup=null;b.moving=false;}else{w.hero=alive[0];w.heroHit=0;w.immune=.55;}}
}
export function benchmarkInput(w,tick=0){if(w.scene==='map'){const [x,z]=w.config.gate,d=Math.hypot(x-w.x,z-w.z);if(d<=1.5){enter(w);return {};}return {x:(x-w.x)/d,z:(z-w.z)/d};}if(w.result){enter(w);return {};}const b=w.boss,h=w.roster[w.hero],d=dist(w,b),dx=(b.x-w.x)/Math.max(.001,d),dz=(b.z-w.z)/Math.max(.001,d);if(b.windup&&b.windup.remaining<.48&&dist(w,b.windup)<b.windup.radius+.15){let x=w.x-b.windup.x,z=w.z-b.windup.z,l=Math.hypot(x,z);if(l<.05){x=-dz;z=dx;l=Math.hypot(x,z)||1;}return {x:x/l,z:z/l,dodge:w.dodge===0,skill:false};}return {x:d>h.range*.84?dx:0,z:d>h.range*.84?dz:0,skill:w.skill===0,swap:w.hp[w.hero]<h.hp*.3&&tick%90===0};}
