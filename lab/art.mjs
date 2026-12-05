// Original lightweight modular art. No external models or textures.
// Units, positions and combat rules are shared with the technical fixture.
const C={grass:0x66805a,dry:0x897d56,earth:0xa99670,wood:0x725039,bark:0x513e2d,stone:0x92968a,water:0x428e9b,iron:0xb8c4c6,skin:0xe6b78a,linen:0xe3d2ab,shadow:0x394b3e};
const rng=i=>{const n=Math.sin(i*127.1+311.7)*43758.5453;return n-Math.floor(n)};
function builder(s){return (id,x,z,y,sx,sy,sz,color,kind='box',rz=0,layer=4,depth=z)=>s.push({id,x,z,y,sx,sy,sz,color,kind,rz,layer,depth});}
function pine(add,id,x,z,k,tone){add(id+'t',x,z,.56*k,.23*k,1.12*k,.24*k,C.bark);for(let j=0;j<3;j++)add(id+'c'+j,x,z,(.95+j*.46)*k,(1.48-j*.31)*k,1.04*k,(1.48-j*.31)*k,tone+j*0x050500,'cone',0,4,z);}
function rock(add,id,x,z,k){add(id,x,z,.19*k,.67*k,.38*k,.53*k,C.stone,'sphere');}
function hut(add,id,x,z){add(id+'base',x,z,.15,1.8,.3,1.5,0x8c8d77);add(id+'wall',x,z,.89,1.65,1.4,1.35,0xb28a57);for(let i=0;i<4;i++)add(id+'log'+i,x,z-.69,.43+i*.29,1.72,.1,.11,C.wood);add(id+'door',x+.19,z-.7,.63,.45,.95,.08,C.bark);add(id+'roofL',x-.46,z,1.83,1.15,.18,1.65,0x815b3a,'box',.62);add(id+'roofR',x+.46,z,1.83,1.15,.18,1.65,0x98633e,'box',-.62);add(id+'ridge',x,z,2.17,.16,.17,1.7,C.wood);}
let cacheKey='',cache=[];
function background(w){const key=JSON.stringify([w.scene,w.restored,w.scouted,w.config.gate]);if(key===cacheKey)return cache;cacheKey=key;const s=[],a=builder(s),map=w.scene==='map',good=w.restored;
a('terrain',0,0,-.16,18,.3,12,map?(good?C.grass:C.dry):0x69705a,'box',0,0);
if(map){a('path',0,0,.012,16,.025,1.5,C.earth,'box',0,1);a('river',0,0,.034,1.55,.035,12,good?C.water:0x786952,'box',0,2);for(let i=0;i<8;i++){const z=-5.15+i*1.45;a('riverDetail'+i,(rng(i)-.5)*.8,z,.059,.36,.025,.13,good?0x92c9c4:0xad9772,'box',0,2);}for(let side of [-1,1])a('bank'+side,side*.92,0,.055,.26,.09,12,0xb5a180,'box',0,2);
for(let i=0;i<8;i++){if(!good&&i>2&&i<6)continue;a('bridgePlank'+i,-1.05+i*.3,0,.18,.27,.15,1.4,0xb28b59,'box',0,3);}
for(const x of [-1.22,1.22])for(const z of [-.65,.65])a('bridgePost'+x+':'+z,x,z,.37,.13,.7,.13,C.wood);
if(good)for(const z of [-.65,.65])a('bridgeRail'+z,0,z,.55,2.5,.1,.12,C.wood);
hut(a,'hut',-4.1,3.8);hut(a,'mill',2.8,3.8);a('wheel',2.8,3.03,.82,1.1,1.1,.18,good?0x9e7349:0x5c4d39,'sphere');const [gx,gz]=w.config.gate;for(const dx of [-.85,.85]){a('gatePost'+dx,gx+dx,gz,1.0,.22,2,.28,C.wood);a('gateStone'+dx,gx+dx,gz,.18,.44,.36,.44,C.stone);}a('gateBeam',gx,gz,1.96,2.05,.26,.35,C.wood);a('gateSign',gx,gz-.15,1.72,.55,.3,.1,w.scouted?0xe1bf6d:0x9e8051);a('gateBase',gx,gz,.06,2.2,.1,1.4,0x8f8d77,'box',0,3);
}else{a('arenaFloor',0,0,.025,11.8,.04,8.4,0x9b9478,'cylinder',0,1);for(let i=0;i<10;i++){let t=i*Math.PI/5;rock(a,'ring'+i,6.6*Math.cos(t),4.4*Math.sin(t),1.35);}}
for(let i=0;i<12;i++){let x=-7.65+(i%6)*3.05+(rng(i+10)-.5)*.5,z=(i<6?-1:1)*(4.9+rng(i+30)*.4);if(map&&i>=6&&(Math.abs(x+4.1)<1.1||Math.abs(x-2.8)<1.1))continue;pine(a,'pine'+i,x,z,.85+rng(i+40)*.35,map&&!good?0x475c42:0x345f47);}
for(let i=0;i<12;i++){let x=-7.3+rng(i+100)*14.6,z=(i%2?1:-1)*(2.6+rng(i+70)*1.5);if(map&&Math.abs(x)<1.3)continue;if(!map&&Math.abs(x)<5.4)continue;rock(a,'rock'+i,x,z,.6+rng(i+45)*.55);if(!map||good||i%3===0)a('shrub'+i,x+.4,z,.25,.6,.48,.55,good?0x719b52:0x6d7846,'sphere');}
cache=s;return s;}
function actor(a,id,x,z,role,phase,attack=0,windup=0){const enemy=role==='enemy',archer=role==='ranger',coat=enemy?0x694e56:archer?0x397d75:0x94733e,trim=enemy?0x9e6557:archer?0xc0ad78:0xc9a25b;
const sway=Math.sin(phase)*.24,bob=Math.abs(Math.sin(phase))*.035,head=1.69+bob,depth=z;const p=(n,dx,y,sx,sy,sz,col,kind='box',rz=0,dz=0)=>a(id+n,x+dx,z+dz,y+bob,sx,sy,sz,col,kind,rz,5,depth);
a(id+'shadow',x,z,.049,.95,.035,.68,C.shadow,'cylinder',0,3,z);
for(const side of [-1,1]){p('boot'+side,side*.18,.12,.23,.22,.33,0x3c3830,'box',0,side*sway*.3);p('leg'+side,side*.17,.46,.2,.61,.23,0x514b43,'box',side*sway);}
p('tunic',0,.86,.64,.65,.44,coat,'cylinder');p('belt',0,.72,.69,.14,.46,C.wood);p('chest',0,1.13,.61,.5,.44,trim,'box');p('head',0,head-.11,.39,.45,.39,enemy?0x927c6a:C.skin,'sphere');p('hair',0,head+.11,.43,.28,.43,enemy?0x51444b:archer?0x624536:C.iron,'sphere');
if(!archer)p('helm',0,head+.25,.46,.25,.46,enemy?0x745a55:C.iron,'cone');
for(const side of [-1,1]){let angle=side*(.14+sway)+(side===1?attack*.8+windup*.6:0);p('shoulder'+side,side*.37,1.32,.25,.22,.31,trim,'sphere');p('arm'+side,side*.39,1.03,.19,.53,.2,coat,'box',angle);p('hand'+side,side*.42,.79,.19,.2,.2,enemy?0x927c6a:C.skin,'sphere');}
if(enemy){p('hornL',-.23,head+.29,.15,.43,.15,0x746e63,'cone',.38);p('hornR',.23,head+.29,.15,.43,.15,0x746e63,'cone',-.38);p('club',.63,1.08,.18,1.0,.19,C.wood,'box',-.36-attack);}
else if(archer){p('quiver',-.25,1.17,.22,.7,.24,C.wood,'box',-.23,.22);p('bowTop',.53,1.13,.15,.52,.16,C.wood,'box',-.47);p('bowBottom',.53,.67,.15,.52,.16,C.wood,'box',.47);p('bowString',.38,.9,.026,.87,.026,C.linen);}
else{p('shield',-.55,.97,.56,.73,.19,0x566e65,'cylinder',0,-.15);p('shieldBoss',-.55,.98,.17,.17,.17,C.iron,'sphere',0,-.28);p('swordGrip',.61,.78,.12,.29,.12,C.wood,'box',-.25-attack);p('swordBlade',.73,1.32,.15,.89,.1,C.iron,'box',-.25-attack);}
}
export function artShapes(w,moving=false){const s=[...background(w)],a=builder(s);if(w.scene==='arena'){for(const e of w.enemies){if(e.hp<=0)continue;if(e.windup>0){a('warn'+e.id,e.x,e.z,.075,3.2,.035,3.2,0xd66a48,'cylinder',0,3);a('warnCenter'+e.id,e.x,e.z,.099,2.65,.025,2.65,0xb36a44,'cylinder',0,3);}actor(a,'enemy'+e.id,e.x,e.z,'enemy',e.windup?0:w.t*8+e.id,0,e.windup?1:0);}}
const h=w.roster[w.hero];if(w.flash>0)a('strike',w.x,w.z,.11,2*h.range,.04,2*h.range,0xe6bc62,'cylinder',0,3);actor(a,'hero',w.x,w.z,h.id,moving?w.t*12:0,w.flash>0?1:0);return s;}
export const artOrder=(a,b)=>(a.layer??4)-(b.layer??4)||(b.depth??b.z)-(a.depth??a.z)||a.y-b.y;
