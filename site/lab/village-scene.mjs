// Original shared village composition. No imported assets. Height is visual only.
import {spriteKey} from './sprites.mjs';
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const noise=i=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const riverX=z=>.48*Math.sin(z*.64);
export function height(scene,x,z){
  const edge=smooth((Math.abs(z)-2.5)/4.3);
  if(scene==='arena')return .08+.93*smooth((Math.hypot(x*.78,z)-4.25)/2.8);
  const channel=1-smooth((Math.abs(x-riverX(z))-.65)/.95);
  const rise=.72*edge+.37*smooth((x-2.2)/5)*smooth((Math.abs(z)-1.0)/3)+.09*Math.sin(x*.65)*Math.sin(z*.7);
  return .11+rise-.68*channel;
}
export function bridgeY(x,z){return .31+.08*Math.max(0,1-Math.abs(x)/1.7);}
export function feet(scene,restored,x,z){return scene==='map'&&restored&&Math.abs(z)<=.76&&Math.abs(x)<=1.58?Math.max(height(scene,x,z),bridgeY(x,z)):height(scene,x,z);}
export function groundColor(scene,restored,x,z){
  let c;if(scene==='arena'){const d=Math.hypot(x*.78,z);c=d<3.9?0x9d967a:d<4.7?0x756e5b:0x62765b;}
  else{const d=Math.abs(x-riverX(z)),path=Math.abs(z+.12*Math.sin(x*.7));c=d<.7?(restored?0x777e61:0x917a59):d<1.4?0xb7a783:path<.76?0xb6a17b:x>2&&z>1.3&&z<4.3?0x92905b:restored?0x749159:0x777c50;}
  const n=Math.sin(x*3.1+z*2.7)*5+Math.cos(x*7.2-z*4.3)*3;return [16,8,0].reduce((a,b)=>a+(clamp(Math.round((c>>b&255)+n),0,255)<<b),0);
}
const box=(x,y,z,sx,sy,sz,color,rz=0)=>({kind:'box',x,y,z,sx,sy,sz,color,rz});
const sphere=(x,y,z,sx,sy,sz,color)=>({kind:'sphere',x,y,z,sx,sy,sz,color});
const cyl=(x,y,z,sx,sy,sz,color,rx=0)=>({kind:'cylinder',x,y,z,sx,sy,sz,color,rx});
const cone=(x,y,z,sx,sy,sz,color)=>({kind:'cone',x,y,z,sx,sy,sz,color});
const wood=0x745039,stone=0x8c9283;
function tree(k,hue,dead=false){
  const a=[cyl(0,.63*k,0,.24*k,1.26*k,.23*k,0x6a4b35)];
  if(dead){a.push(box(-.25*k,1.15*k,0,.13*k,.75*k,.13*k,wood,.68),box(.28*k,1.29*k,0,.12*k,.65*k,.12*k,wood,-.74));return a;}
  for(let i=0;i<3;i++)a.push(cone(0,(1.02+i*.47)*k,0,(1.64-i*.33)*k,1.1*k,(1.52-i*.31)*k,hue+i*0x050500));
  return a;
}
function house(k,mill=false,ruin=false,roof=0x98633f){
  const a=[box(0,.12*k,0,2.1*k,.24*k,1.64*k,stone),box(0,.9*k,0,1.92*k,1.4*k,1.5*k,0xb18a5c)];
  for(let i=0;i<4;i++)a.push(box(0,(.42+i*.31)*k,-.77*k,2.05*k,.09*k,.11*k,wood));
  for(const s of [-1,1])a.push(box(s*.98*k,.89*k,-.73*k,.14*k,1.45*k,.17*k,wood));
  a.push(box(.2*k,.63*k,-.83*k,.49*k,1.01*k,.1*k,0x503a2a),box(-.49*k,.98*k,-.84*k,.39*k,.39*k,.1*k,ruin?0x665a45:0xe5c482));
  if(!ruin){a.push(box(-.54*k,1.88*k,0,1.34*k,.22*k,1.88*k,roof,.60),box(.54*k,1.88*k,0,1.34*k,.22*k,1.88*k,roof+0x100900,-.60),box(0,2.25*k,0,.17*k,.19*k,1.93*k,wood));}
  else a.push(box(-.48*k,1.76*k,.03*k,1.2*k,.17*k,1.6*k,roof,.44),box(.77*k,1.04*k,-.83*k,.21*k,1.53*k,.18*k,wood,.60));
  if(mill)a.push(box(-.57*k,1.02*k,-.91*k,.14*k,.68*k,.12*k,wood));
  return a;
}
function arch(){return [box(-.88,1.05,0,.22,2.1,.28,wood),box(.88,1.05,0,.22,2.1,.28,wood),box(0,2.05,0,2.3,.25,.34,wood),box(-.54,2.32,0,1.31,.16,.65,0x986843,.34),box(.54,2.32,0,1.31,.16,.65,0x986843,-.34),box(0,1.72,-.19,.54,.32,.11,0xe0bb76),box(-.72,.94,-.14,.28,.45,.12,0x9a5341),box(.72,.94,-.14,.28,.45,.12,0x9a5341)];}
function shrine(){return [box(0,.16,0,1.48,.32,1.19,0x777c71),box(0,.5,0,.85,.39,.8,stone),box(0,1.06,0,.35,.9,.39,0x786146),sphere(0,1.6,0,.44,.49,.42,0xc0ad7b),box(-.52,.47,-.22,.13,.43,.13,wood),box(.52,.47,-.22,.13,.43,.13,wood)];}
function fence(k){return [box(-.55*k,.36*k,0,.16*k,.72*k,.17*k,wood),box(.55*k,.36*k,0,.16*k,.72*k,.17*k,wood),box(0,.3*k,0,1.18*k,.1*k,.11*k,0x9e7950),box(0,.57*k,0,1.18*k,.1*k,.11*k,0x9e7950)];}
function rocks(k){return [sphere(-.18*k,.24*k,0,.9*k,.49*k,.66*k,0x939789),sphere(.31*k,.16*k,-.12*k,.58*k,.35*k,.5*k,0x797e75)];}
function shrub(k,tone){return [sphere(-.21*k,.24*k,0,.64*k,.49*k,.62*k,tone),sphere(.25*k,.19*k,.12*k,.57*k,.41*k,.53*k,tone+0x090600)];}
function reed(k){return [cone(-.13*k,.29*k,0,.12*k,.58*k,.12*k,0xa0a86a),cone(.09*k,.35*k,.07*k,.14*k,.7*k,.14*k,0x788c57),cone(.21*k,.22*k,-.04*k,.11*k,.44*k,.11*k,0xc2b87d)];}
function pillar(k){return [box(0,.14*k,0,.86*k,.28*k,.86*k,0x797f76),box(0,.79*k,0,.49*k,1.25*k,.48*k,stone),box(0,1.48*k,0,.71*k,.19*k,.7*k,0xa5a392),box(0,.96*k,-.28*k,.35*k,.78*k,.1*k,0x87524a)];}
const cache=new Map();
export function layout(scene,restored){restored=scene==='map'&&!!restored;const key=scene+':'+restored;if(cache.has(key))return cache.get(key);
  const props=[],ground=[];
  const prop=(id,type,x,z,parts,k=1)=>props.push({id,type,x,z,y:height(scene,x,z),parts,k});
  const tile=(id,x,z,y,sx,sy,sz,color,kind='box',rz=0)=>ground.push({id,kind,x,z,y,sx,sy,sz,color,rz});
  if(scene==='map'){
    prop('westCottage','house',-5.8,2.8,house(.95,false,!restored,0x875d40));
    prop('mill','mill',2.25,2.85,house(1.02,true,!restored,0x8b6842));
    prop('eastCottage','house',5.9,3.55,house(.95,false,false,0x985e42));
    prop('granary','house',7.25,1.75,house(.70,false,false,0x987344));
    prop('shrine','shrine',-3.1,2.35,shrine());
    prop('gate','gate',5,0,arch());
    for(let i=0;i<5;i++)prop('fence'+i,'fence',3.65+i*.73,2.04,fence(.68));
    for(let i=0;i<4;i++)prop('westFence'+i,'fence',-7.5+i*.86,1.92,fence(.76));
    for(let i=0;i<10;i++){let x=2.95+(i%5)*.51,z=3.0+Math.floor(i/5)*.47;if(x>4.9)continue;const y=height(scene,x,z);tile('field'+i,x,z,y+.025,.46,.05,.43,restored?(i%2?0xa9a86a:0x859d55):0x8b7950);}
    // The dry channel remains traversable. Rebuilt deck sits above it.
    for(let i=0;i<11;i++){const x=-1.52+i*.304;if(!restored&&i>2&&i<8)continue;tile('deck'+i,x,0,bridgeY(x,0)-.055,.292,.11,1.52,0xab8655+(i%3)*0x050301);}
    for(const z of [-.78,.78]){for(const x of [-1.52,-.65,.65,1.52]){if(!restored&&Math.abs(x)<1)continue;const y=bridgeY(x,z);tile('post'+x+':'+z,x,z,y+.23,.14,.46,.14,wood);}
      if(restored)tile('rail'+z,0,z,.69,3.18,.11,.13,0x9d7347);
      else for(const x of [-1.2,1.2])tile('brokenRail'+x+':'+z,x,z,.52,.65,.1,.13,wood,'box',x<0?-.2:.2);
    }
    for(let i=0;i<12;i++){const z=-5.4+i*.94,x=riverX(z)+(i%2?1:-1)*1.13;if(Math.abs(z)<1.15)continue;prop('reed'+i,'reed',x,z,reed(.75+noise(i+55)*.5));}
    if(restored){for(let i=0;i<6;i++)prop('bloom'+i,'shrub',-6.1+i*.7,-2.25+noise(i)*.45,shrub(.48,0x95ac66));}
    else{prop('fallenLog','log',-4.1,-2.9,[box(0,.24,0,1.6,.38,.42,wood,.08),box(.72,.24,0,.1,.39,.43,0xc29d69)]);}
  }else{
    for(let i=0;i<8;i++){const t=i*Math.PI/4+.22,x=6.9*Math.cos(t),z=4.8*Math.sin(t);prop('pillar'+i,'pillar',x,z,pillar(.84+noise(i+88)*.25));}
    for(let i=0;i<16;i++){const t=i*Math.PI/8,x=5.1*Math.cos(t),z=3.9*Math.sin(t);const y=height(scene,x,z);tile('ring'+i,x,z,y+.065,.72,.13,.48,i%2?0xa5a08a:0x888d80);}
    prop('arenaAltar','shrine',0,4.7,shrine());
  }
  for(let i=0;i<16;i++){const side=i<8?1:-1,j=i%8,x=-8.35+j*2.38+(noise(i+20)-.5)*.75,z=side*(4.68+noise(i+40)*.94);
    if(scene==='map'&&side>0&&x>1&&x<7.7)continue;
    const k=.74+noise(i+100)*.36,dead=scene==='map'&&!restored&&(i===1||i===10);prop('tree'+i,'tree',x,z,tree(k,0x315b48+(i%3)*0x071000,dead),k);
  }
  for(let i=0;i<10;i++){const x=-8.4+noise(i+170)*16.8,z=(i%2?1:-1)*(2.6+noise(i+260)*1.6);
    if(scene==='map'&&(Math.abs(x-riverX(z))<1.6||z>1.7&&x>1.5))continue;if(scene==='arena'&&Math.abs(x)<4.8)continue;
    prop('rock'+i,'rock',x,z,rocks(.65+noise(i+300)*.5));if(i%2===0)prop('brush'+i,'shrub',x+.6,z+.2,shrub(.72,restored?0x779950:0x66754d));
  }
  // Strong foreground occlusion and raised shoulders, outside the central travel corridor.
  prop('frontPine','tree',-7.5,-4.05,tree(1.17,0x315b48),1.17);
  prop('frontBirch','tree',7.7,-3.9,tree(1.04,0x557c50),1.04);
  const result={key,scene,restored,props,ground};cache.set(key,result);return result;
}
export function sceneFrame(w,moving,dir,preview=null){
  const restored=w.scene==='map'&&(preview===null?w.restored:preview);
  const l=layout(w.scene,restored),actors=[],effects=[];
  const actor=(id,role,x,z,pose,t,facing)=>actors.push({id,role,x,z,y:feet(w.scene,restored,x,z),key:spriteKey(role,pose,t,facing)});
  const h=w.roster[w.hero];actor('hero',h.id,w.x,w.z,w.flash>0?'attack':moving?'walk':'idle',w.flash>0?(1-w.flash/.25)*3:w.t,dir);
  if(w.scene==='arena'){for(const e of w.enemies){if(e.hp<=0)continue;const d=Math.hypot(w.x-e.x,w.z-e.z),pose=e.windup>0?'attack':d>1.3?'walk':'idle';actor('enemy'+e.id,'enemy',e.x,e.z,pose,e.windup>0?(1-e.windup/.65)*3:w.t+e.id*.11,w.x<e.x?-1:1);if(e.windup>0)effects.push({id:'warning'+e.id,x:e.x,z:e.z,y:feet(w.scene,false,e.x,e.z),radius:1.6,color:0xd66a48,progress:1-e.windup/.65});}
    if(w.flash>0)effects.push({id:'strike',x:w.x,z:w.z,y:feet(w.scene,false,w.x,w.z),radius:h.range,color:0xe6bc62,progress:1-w.flash/.25});
  }
  return {layout:l,actors,effects,time:w.t,actualRestored:w.restored,preview};
}
