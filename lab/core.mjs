export const heroes=[{id:'shield',name:'Ратник',color:0xc9a25b,hp:120,speed:3.3,range:1.9,damage:16,cooldown:.65,skill:34},{id:'ranger',name:'Лучница',color:0x7dc7be,hp:85,speed:4.2,range:4.2,damage:11,cooldown:.48,skill:25}];
export const scenario={enemies:[[-4,-2],[-2,2],[4,-1],[2,3]],gate:[5,0],bounds:[8,5]};
const clamp=(v,n)=>Math.max(-n,Math.min(n,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function createWorld(roster=heroes,config=scenario){if(!roster.length)throw Error('empty roster');return {roster,config,hero:0,hp:roster.map(h=>h.hp),x:-5,z:0,scene:'map',restored:false,scouted:false,enemies:[],t:0,attack:0,dodge:0,immune:0,skill:0,flash:0,result:'',hits:0};}
export function enter(w){if(w.scene==='map'&&dist(w,{x:w.config.gate[0],z:w.config.gate[1]})<=2){if(!w.scouted){w.scouted=true;return 'scouted';}w.scene='arena';w.x=0;w.z=-3;w.enemies=w.config.enemies.map(([x,z],i)=>({id:i,x,z,hp:45,windup:0,cd:1+i*.25}));w.result='';return 'entered';}if(w.scene==='arena'&&w.result){w.scene='map';w.x=4;w.z=0;w.enemies=[];if(w.result==='victory')w.restored=true;w.hp=w.roster.map(h=>h.hp);w.result='';return 'returned';}return false;}
export function step(w,dt,input={}){dt=Math.min(.05,Math.max(0,dt));w.t+=dt;for(const k of ['attack','dodge','immune','skill','flash'])w[k]=Math.max(0,w[k]-dt);
if(w.result)return;
if(input.swap){const alive=w.roster.map((_,i)=>i).filter(i=>w.hp[i]>0);if(alive.length)w.hero=alive[(alive.indexOf(w.hero)+1)%alive.length];}
const h=w.roster[w.hero],dx=Number(input.x)||0,dz=Number(input.z)||0,len=Math.hypot(dx,dz),nx=len?dx/Math.max(1,len):0,nz=len?dz/Math.max(1,len):0;
if(input.dodge&&w.dodge===0&&w.scene==='arena'){w.dodge=2;w.immune=.45;w.x+=nx*2;w.z+=nz*2;}
w.x=clamp(w.x+nx*h.speed*dt,w.config.bounds[0]);w.z=clamp(w.z+nz*h.speed*dt,w.config.bounds[1]);
if(w.scene!=='arena')return;
const living=w.enemies.filter(e=>e.hp>0).sort((a,b)=>dist(w,a)-dist(w,b));
if(input.skill&&w.skill===0){w.skill=5;w.flash=.25;for(const e of living)if(dist(w,e)<=h.range+1)e.hp=Math.max(0,e.hp-h.skill);}
const target=living.find(e=>e.hp>0);if(target&&dist(w,target)<=h.range&&w.attack===0){w.attack=h.cooldown;target.hp=Math.max(0,target.hp-h.damage);w.hits++;w.flash=.12;}
for(const e of living){if(e.hp<=0)continue;const d=dist(w,e);e.cd=Math.max(0,e.cd-dt);if(e.windup>0){e.windup-=dt;if(e.windup<=0){e.windup=0;e.cd=1.5;if(d<1.6&&!w.immune)w.hp[w.hero]=Math.max(0,w.hp[w.hero]-12);}}else if(d>1.3){e.x+=(w.x-e.x)/d*1.65*dt;e.z+=(w.z-e.z)/d*1.65*dt;}else if(!e.cd)e.windup=.65;}
if(w.hp[w.hero]<=0){const next=w.hp.findIndex(v=>v>0);if(next<0)w.result='defeat';else w.hero=next;}
if(w.enemies.every(e=>e.hp<=0))w.result='victory';
}
export function shapes(w){const s=[];const add=(id,x,z,y,sx,sy,sz,color,kind='box')=>s.push({id,x,z,y,sx,sy,sz,color,kind});
add('terrain',0,0,-.15,18,.3,12,w.scene==='map'?(w.restored?0x527b48:0x6a654c):0x555b52);
for(let i=0;i<12;i++){const x=-7.8+(i%6)*3.1,z=i<6?-5.25:5.25;add('trunk'+i,x,z,.6,.35,1.2,.35,0x72583e);add('canopy'+i,x,z,1.55,1.25,1.4,1.25,0x385b43,'sphere');}
if(w.scene==='map'){add('river',0,0,.03,1.4,.05,12,w.restored?0x398d9d:0x95816b);add('bridge',0,0,.18,w.restored?2.6:1.0,.3,1.35,0xaa8452);add('gate',w.config.gate[0],w.config.gate[1],.8,1.6,1.6,1.6,w.scouted?0xcaaa63:0x83645a,'cylinder');}
else{for(const e of w.enemies){if(e.hp<=0)continue;if(e.windup>0)add('warn'+e.id,e.x,e.z,.06,3.2,.08,3.2,0xd66a48,'cylinder');add('enemy'+e.id,e.x,e.z,.65,.85,1.3,.85,0x9a4f51,'cylinder');add('head'+e.id,e.x,e.z,1.5,.55,.55,.55,0xd2a68a,'sphere');}}
const h=w.roster[w.hero];if(w.flash>0)add('strike',w.x,w.z,.07,2*h.range,.07,2*h.range,0xe6bc62,'cylinder');add('hero',w.x,w.z,.7,.85,1.4,.7,h.color,'cylinder');add('heroHead',w.x,w.z,1.65,.58,.58,.58,0xf0c7a0,'sphere');add('heroWeapon',w.x+.65,w.z,.8,.2,1.2,.25,0xd9dad1);return s;}
export function benchmarkInput(w,tick=Math.round(w.t*60)){if(w.scene==='map'){const [x,z]=w.config.gate;const d=Math.hypot(x-w.x,z-w.z);if(d<=1.5){enter(w);return {}}return {x:(x-w.x)/d,z:(z-w.z)/d};}if(w.result){enter(w);return {}}const a=w.t*.8;return {x:Math.cos(a),z:Math.sin(a),skill:w.skill===0,dodge:w.dodge===0,swap:tick%360===0};}
