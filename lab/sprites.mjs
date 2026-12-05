// Original authored 2D cutout artwork; no external assets or runtime generation service.
// Finite pose cache; same texture pixels in all engines.
import {artShapes} from './art.mjs';
export const roles=['shield','ranger','enemy'];
const palette={
 shield:{cloth:'#8d4737',light:'#c17b4c',dark:'#412f2e',metal:'#adc2bd',trim:'#efc477',skin:'#e4b78b'},
 ranger:{cloth:'#3a7465',light:'#78a58a',dark:'#263e39',metal:'#9ab3a4',trim:'#dcc28c',skin:'#ebbd94'},
 enemy:{cloth:'#624a57',light:'#97776a',dark:'#343038',metal:'#8f8e80',trim:'#b39b74',skin:'#a79d78'}
};
const frames={idle:2,walk:4,attack:3};
export function spriteKey(role,pose,t,dir=1){role=roles.includes(role)?role:'shield';pose=frames[pose]?pose:'idle';const count=frames[pose];const f=pose==='attack'?Math.max(0,Math.min(count-1,Math.floor(t))):Math.floor(Math.max(0,t)*(pose==='walk'?9:2))%count;return [role,pose,f,dir<0?'l':'r'].join(':');}
export function spriteKeys(){return roles.flatMap(role=>Object.entries(frames).flatMap(([pose,count])=>Array.from({length:count},(_,i)=>[-1,1].map(dir=>[role,pose,i,dir<0?'l':'r'].join(':'))).flat()));}
const cache=new Map();
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function path(g,d,fill,stroke='#29302e',width=2.2){const p=new Path2D(d);if(fill){g.fillStyle=fill;g.fill(p);}if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.lineJoin='round';g.lineCap='round';g.stroke(p);}}
function line(g,d,color,width=2){path(g,d,null,color,width);}
function oval(g,x,y,rx,ry,fill,stroke=null){g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=2;g.stroke();}}
function shade(g,x1,y1,x2,y2,stops){const a=g.createLinearGradient(x1,y1,x2,y2);for(const [p,c] of stops)a.addColorStop(p,c);return a;}
function joint(g,x,y,angle,fn){g.save();g.translate(x,y);g.rotate(angle);fn();g.restore();}
function person(key){const [role,pose,frame,dir]=key.split(':'),f=Number(frame),p=palette[role],archer=role==='ranger',enemy=role==='enemy';
const c=canvas(160,224),g=c.getContext('2d');g.scale(1,1);if(dir==='l'){g.translate(160,0);g.scale(-1,1);}
const stride=pose==='walk'?[.34,0,-.34,0][f]:0,bob=pose==='walk'?[0,-3,0,-3][f]:pose==='idle'?-f:0,swing=pose==='attack'?[-.75,-1.45,.65][f]:stride*.8;
g.translate(0,bob);
// Cape and scarf, behind joints.
path(g,'M63 68 Q45 78 46 109 L36 163 Q56 179 82 164 L94 84 Z',shade(g,42,76,88,157,[[0,p.light],[1,p.dark]]));
line(g,'M55 92 Q52 129 47 159',p.trim,2);
if(archer){path(g,'M55 82 L45 44 L53 39 L70 83 Z','#6c513d');for(let i=0;i<3;i++){line(g,'M'+(47+i*4)+' 56 L'+(40+i*4)+' 28','#d2ba86',2);line(g,'M'+(40+i*4)+' 28 l-4 9 m4 -9 l6 6','#c7c9af',2);}}
function leg(x,a,back){joint(g,x,133,a,()=>{path(g,'M-12 -4 L10 -4 L12 30 L8 55 L-8 55 L-12 30 Z',back?p.dark:'#695a4c');path(g,'M-9 29 L10 29 L9 42 L-8 42 Z',p.metal);line(g,'M-6 34 L6 34',p.trim,2);path(g,'M-8 48 L9 48 L13 61 Q20 66 17 70 L-10 70 Q-14 66 -10 59 Z','#3a332e');line(g,'M-6 54 L8 54 M-6 59 L9 59','#ad8b59',1.8);});}
leg(90,-stride,true);leg(69,stride,false);
// Rear arm and torso.
joint(g,99,86,-stride*.6,()=>{path(g,'M-10 -7 Q7 -11 15 0 L12 22 L6 39 L-8 37 L-10 19 Z',p.cloth);path(g,'M-9 23 L9 23 L9 37 L-9 37 Z',p.metal);oval(g,1,39,7,9,p.skin,'#443b32');});
path(g,'M59 76 Q78 62 101 77 L111 115 L101 144 Q78 155 55 140 L51 113 Z',shade(g,50,78,106,144,[[0,p.light],[.52,p.cloth],[1,p.dark]]));
path(g,'M62 76 L77 91 L100 74 L108 108 L98 125 L60 123 L54 106 Z',enemy?p.cloth:archer?'#5c8971':shade(g,58,80,103,123,[[0,'#d1d4b8'],[.4,p.metal],[1,'#566d67']]));
line(g,'M65 82 L77 97 L98 81 M61 108 L97 108',p.trim,3);
if(!archer&&!enemy){for(let i=0;i<3;i++){line(g,'M62 '+(103+i*6)+' L101 '+(103+i*6),'#51655f',1.2);}}
path(g,'M53 125 L103 125 L105 135 L54 135 Z','#634532');path(g,'M74 124 L87 124 L87 136 L74 136 Z',p.trim);path(g,'M78 127 L83 127 L83 133 L78 133 Z','#67503b',null);
path(g,'M56 136 L76 139 L71 153 L51 147 Z',p.cloth);path(g,'M79 139 L103 135 L109 148 L83 155 Z',p.light);
line(g,'M54 144 L68 149 M86 150 L103 145',p.trim,2);
// Head: shaded profile, helmet or hood.
path(g,'M71 69 L71 79 Q81 87 90 76 L89 64 Z',p.skin);
if(archer){path(g,'M58 35 Q70 14 92 20 Q108 27 109 50 L101 75 L64 75 Q51 59 58 35 Z','#2e5144');path(g,'M62 39 Q71 24 92 28 L100 45 L96 64 Q83 77 69 63 Z',p.skin);line(g,'M59 40 Q68 21 91 23 Q104 31 107 49',p.trim,2.5);}
else{path(g,'M63 33 Q75 20 94 28 L102 46 L98 62 Q87 78 70 66 L63 50 Z',shade(g,66,34,98,68,[[0,p.skin],[1,enemy?'#746c58':'#b77d57']]));if(enemy){path(g,'M58 39 Q53 25 43 20 Q59 16 70 31 L93 28 Q104 17 118 20 L106 40 Z','#b3ac8f');path(g,'M58 43 Q56 23 80 22 Q104 24 108 44 L100 48 L92 38 L76 41 L66 50 Z',p.metal);}
else{path(g,'M58 42 Q61 22 81 17 Q101 23 107 43 L99 50 L91 40 L72 44 L64 52 Z',shade(g,62,20,104,48,[[0,'#e1ddc2'],[.55,'#8fa6a1'],[1,'#586b68']]));line(g,'M81 19 L81 41 M61 43 L104 43',p.trim,3);path(g,'M80 41 L88 41 L87 58 L82 60 Z',p.metal);}}
line(g,'M88 51 l7 -1 M91 56 l5 2 M85 64 q6 2 10 -2','#503e36',1.7);
if(!archer&&!enemy)path(g,'M67 58 Q79 64 92 61 L94 67 Q80 79 70 68 Z','#63483b');
if(enemy){line(g,'M75 48 l7 1 M91 48 l7 0','#e4ba70',2.8);}
// Front arm, weapon and shield. Shared pivots drive poses.
joint(g,60,88,stride*.6,()=>{path(g,'M-12 -9 Q0 -17 13 -7 L12 11 L-11 13 Z',p.metal);path(g,'M-10 9 L10 9 L10 35 L-7 39 Z',p.cloth);path(g,'M-8 24 L11 22 L12 37 L-8 40 Z',p.metal);oval(g,1,42,7,8,p.skin,'#473930');if(!archer&&!enemy){path(g,'M-20 7 Q2 -1 22 7 L24 31 Q18 53 2 60 Q-17 50 -22 31 Z','#bb9a60');path(g,'M-16 11 Q2 5 18 11 L20 30 Q14 46 2 54 Q-13 45 -18 30 Z','#4b7467');line(g,'M2 12 L2 49 M-12 26 L16 26','#c1a06b',2.3);oval(g,2,28,7,7,p.metal,'#536260');}});
joint(g,104,94,swing,()=>{path(g,'M-9 -6 L10 -5 L13 16 L7 31 L-7 31 L-9 14 Z',p.cloth);path(g,'M-8 17 L10 17 L9 30 L-8 30 Z',p.metal);oval(g,1,33,7,7,p.skin,'#493e32');
if(archer){line(g,'M11 1 Q44 34 11 67','#6a4b33',5);line(g,'M11 1 L11 67','#e9d8ae',1.3);line(g,'M6 33 L35 33','#c6b27a',2);path(g,'M35 30 L43 33 L35 36 Z',p.metal,null);}
else if(enemy){path(g,'M-2 38 L5 38 L11 65 L8 78 L-2 76 Z','#71543a');path(g,'M0 64 L14 61 L19 75 L7 88 L-4 83 Z','#81746a');}
else{path(g,'M-3 32 L5 32 L5 45 L-3 45 Z','#644834');path(g,'M-12 42 L14 42 L14 47 L-12 47 Z',p.trim);path(g,'M-4 47 L6 47 L9 88 L1 100 L-7 88 Z',shade(g,-7,50,9,90,[[0,'#e0e8d8'],[.6,'#a4bbb9'],[1,'#587575']]));line(g,'M1 51 L1 89','#f0ead4',1.6);}});
return c;}
function scenery(key){const c=canvas(160,224),g=c.getContext('2d');if(key==='tree'){path(g,'M71 199 L70 110 L87 109 L90 199 Z','#6c4d34');line(g,'M78 120 L80 193','#ad8051',3);for(let i=0;i<4;i++){const y=42+i*34,wide=24+i*12;path(g,'M80 '+(y-32)+' Q'+(80-wide*.3)+' '+(y+8)+' '+(80-wide)+' '+(y+34)+' Q80 '+(y+57)+' '+(80+wide)+' '+(y+34)+' Q'+(80+wide*.3)+' '+(y+6)+' 80 '+(y-32)+' Z',shade(g,43,y,115,y+40,[[0,'#7c9a65'],[.45,'#426e4e'],[1,'#254f43']]),'#385b43',1.5);line(g,'M80 '+(y+4)+' L'+(80-wide*.62)+' '+(y+30),'#a0b380',1.4);}}else{const mill=key==='mill';path(g,'M20 111 L138 111 L140 196 L18 196 Z','#b38b58');for(let i=0;i<6;i++)line(g,'M23 '+(120+i*12)+' L136 '+(120+i*12),'#715039',2);path(g,'M10 114 L79 48 L151 114 L136 125 L79 72 L24 125 Z',shade(g,20,72,140,124,[[0,'#b68c57'],[.55,'#875b3b'],[1,'#5b402d']]));for(let i=0;i<4;i++)line(g,'M'+(30+i*12)+' '+(105-i*10)+' L'+(76+i*8)+' '+(57+i*6),'#d0a76e',2);path(g,'M60 196 L60 147 Q79 127 96 147 L96 196 Z','#5a4130');path(g,'M27 137 L49 137 L49 160 L27 160 Z','#ead297');line(g,'M38 138 L38 160 M27 148 L49 148','#71543d',2);if(mill){oval(g,126,167,27,27,'#64452f','#c6a674');for(let i=0;i<8;i++){const a=i*Math.PI/4;line(g,'M126 167 L'+(126+25*Math.cos(a))+' '+(167+25*Math.sin(a)),'#bc9961',3);}oval(g,126,167,5,5,'#c6a674');}}return c;}
export function spriteCanvas(key){if(!cache.has(key)){if(!['tree','hut','mill'].includes(key)&&!spriteKeys().includes(key))throw Error('Unknown sprite '+key);cache.set(key,['tree','hut','mill'].includes(key)?scenery(key):person(key));}return cache.get(key);}
function shape(id,key,x,z,sx=1.88,sy=2.64){return {id,kind:'sprite',spriteKey:key,x,z,y:sy*.41,sx,sy,sz:1,color:0xffffff,layer:4,depth:z};}
export function hybridShapes(w,moving=false,dir=1,flat=false){let s=artShapes(w,moving).filter(a=>a.layer!==5);if(flat){const props=[];for(const a of s){if(/^pine\d+t$/.test(a.id))props.push(shape(a.id+'sprite','tree',a.x,a.z,2.15,3.55));if(a.id==='hutwall'||a.id==='millwall')props.push(shape(a.id+'sprite',a.id.startsWith('hut')?'hut':'mill',a.x,a.z,2.65,2.9));}s=s.filter(a=>!/^pine\d+[tc]/.test(a.id)&&!/^(hut|mill)(base|wall|log|door|roof|ridge)/.test(a.id)&&a.id!=='wheel').concat(props);}
const h=w.roster[w.hero];const heroPose=w.flash>0?'attack':moving?'walk':'idle';s.push(shape('heroSprite',spriteKey(h.id,heroPose,w.flash>0?(1-w.flash/.25)*3:w.t,dir),w.x,w.z));
if(w.scene==='arena')for(const e of w.enemies){if(e.hp<=0)continue;const pose=e.windup>0?'attack':Math.hypot(w.x-e.x,w.z-e.z)>1.3?'walk':'idle';s.push(shape('enemySprite'+e.id,spriteKey('enemy',pose,e.windup>0?(1-e.windup/.65)*3:w.t+e.id*.11,w.x<e.x?-1:1),e.x,e.z));}return s;}
