import {layout,feet} from './village-scene.mjs';
import {spriteKey} from './sprites.mjs';
import {atlasKey,anchorY} from './hero-boss-atlas.mjs';
let arena;
function bossArena(){if(arena)return arena;const l=layout('arena',false);const props=l.props.map(p=>p.type==='pillar'?{...p,parts:p.parts.map((a,i)=>i===3?{...a,color:0x80538b}:a)}:p);const ground=l.ground.map(a=>a.id.startsWith('ring')?{...a,color:0x8e789a}:a);
 for(const side of [-1,1])for(let i=0;i<3;i++){const x=side*(4.6+i*.55),z=2.7+i*.42;const y=feet('arena',false,x,z);props.push({id:'curseStone'+side+':'+i,type:'pillar',x,z,y,k:1,parts:[{kind:'box',x:0,y:.27,z:0,sx:.53,sy:.54,sz:.46,color:0x575361},{kind:'box',x:0,y:.7,z:0,sx:.32,sy:.36,sz:.31,color:0x876b9b},{kind:'sphere',x:0,y:1.0,z:0,sx:.26,sy:.27,sz:.26,color:0xc898e0}]});}
 return arena={...l,key:'koschei-arena',props,ground};}
export function sceneFrame(w,moving,dir,preview=null){const restored=w.scene==='map'&&(preview===null?w.restored:preview),l=w.scene==='arena'?bossArena():layout('map',restored),actors=[],effects=[];
 const h=w.roster[w.hero],facing=w.scene==='arena'&&(w.action||w.dodgePose)?w.facing:dir;
 const heroPose=w.result==='defeat'||w.heroHit?'hit':w.dodgePose?'dodge':w.action?'attack':moving?'walk':'idle';
 const elapsed=w.action?w.action.elapsed*1000:w.dodgePose?(0.3-w.dodgePose)*1000:w.heroHit?(.24-w.heroHit)*1000:w.t*1000;
 const hero={id:'hero',role:h.id,x:w.x,z:w.z,y:feet(w.scene,restored,w.x,w.z),pose:heroPose};
 if(h.id==='marya'){hero.key=atlasKey('marya',heroPose,elapsed,facing);hero.sizeX=3.12;hero.sizeY=3.12;hero.anchorY=anchorY;}else hero.key=spriteKey(h.id,heroPose==='attack'?'attack':heroPose==='walk'||heroPose==='dodge'?'walk':'idle',heroPose==='attack'?elapsed/210:w.t,facing);
 actors.push(hero);
 if(w.scene==='arena'&&w.boss){const b=w.boss,pose=b.hp<=0?'death':b.windup||b.castPose?'cast':b.hitPose?'hit':b.moving?'walk':'idle';let t=w.t*1000;
 if(b.windup)t=(1-b.windup.remaining/b.windup.duration)*205;else if(b.castPose)t=210+(.23-b.castPose)*600;else if(b.hitPose)t=(.18-b.hitPose)*1000;
 actors.push({id:'boss',role:'koschei',pose,key:atlasKey('koschei',pose,t,b.dir),x:b.x,z:b.z,y:feet('arena',false,b.x,b.z),sizeX:3.88,sizeY:3.88,anchorY,});
 if(b.windup){const a=b.windup;effects.push({id:'warning',x:a.x,z:a.z,y:feet('arena',false,a.x,a.z),radius:a.radius,color:a.color,progress:1-a.remaining/a.duration,ring:true});}
 if(w.impact){const a=w.impact;effects.push({id:'impact',x:a.x,z:a.z,y:feet('arena',false,a.x,a.z),radius:a.radius,color:a.color,progress:1,ring:true});}
 if(b.phase===2&&b.hp>0)effects.push({id:'phase',x:b.x,z:b.z,y:feet('arena',false,b.x,b.z),radius:.94,color:0xa36ad3,progress:.4,ring:true});
 }
 return {layout:l,actors,effects,time:w.t,actualRestored:w.restored,preview};}
