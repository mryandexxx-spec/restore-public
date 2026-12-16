import type {Content,EnemyDef,Vec2} from './content.js';
import type {Enemy,GameState,Telegraph} from './core.js';
import {patterns} from './bestiary.js';
import {headWorld,skull} from './creature-reference-model.js';
import {project,ISO_X,ISO_Y} from './projection.js';
import {WORLD_MAP} from './graybox-layout.js';
import {ray} from './hostile.js';

export const LAIR='dragon-lair';
export const roles=['fireball','breath','lunge'] as const;
export type Director={cursor:number;remaining:number;ready:number};
export const roleOf=(e:Enemy)=>roles.find(r=>e.definitionId==='dragon-'+r)!;
export const mount=project(590,355);
export const origin={x:mount.x-693,y:mount.y-210};

// Register the three world targets under the painted skulls, left to right.
// All shots converge at the existing projected contact height of 72 px.
function contact(index:number):Vec2{
 const p=headWorld(2-index,skull(40));
 const x=(origin.x+p.x)/ISO_X,y=(origin.y+p.y+72)/ISO_Y;
 return {x:Math.round((x+y)/2),y:Math.round((y-x)/2)};
}
export function addLair(base:Content):Content{
 const {x,y}=WORLD_MAP.places.find(p=>p.id==='lair')!;
 const enemies=roles.map((role,i):EnemyDef=>{
   const p=patterns[role];
   return {id:'dragon-'+role,name:['Левая · огонь','Средняя · дыхание','Правая · выпад'][i]!,
     kind:'boss',art:'dragon',color:0xf29050,maxHp:520,radius:39,speed:0,damage:p.damage,
     attackRange:p.range,telegraphSeconds:p.seconds,telegraphRadius:p.radius,cooldown:1.5};
 });
 return {...base,configVersion:base.configVersion+1,enemies:[...base.enemies,...enemies],
   encounters:[...base.encounters,{id:'q11-s6',regionId:WORLD_MAP.id,arenaId:LAIR,x,y,radius:100,
    name:'Логово Горыныча',tacticalRules:'reference-v1',requiredRestoredIds:['q11-r1','q11-r3','q11-r4'],
    objective:'Освободите пленников. Коснитесь головы, чтобы выбрать цель. Одержите верх над всеми тремя.',
    threat:'Слева летит огненный шар, в центре — веер огня, справа — выпад. Уходите вбок и бейте в паузах между сериями.',
    enemySpawns:enemies.map((e,i)=>({id:roles[i]!,enemyId:e.id,...contact(i)})),objectiveSpawnIds:[...roles],
    rewardId:'q11-first-s6',restorationId:'q11-r6'}],
   rewards:[...base.rewards,{id:'q11-first-s6',resources:{supplies:0}}],
   restorations:[...base.restorations,{id:'q11-r6',regionId:WORLD_MAP.id,kind:'route',point:{x,y},
     name:'Свободный перевал',description:'Пленники вернулись в Лесоречье. За восточной аркой видна дорога в следующую землю.'}]};
}

// A combo is serial, including the entire lifetime of a fireball. The next
// committed aim never follows the hero. All timing lives in the attempt.
export function direct(s:GameState):Enemy|undefined{
 const d=s.tactics!.dragon!;
 if(s.tick<d.ready||s.tactics!.incoming?.length)return;
 const count=s.enemies.filter(e=>e.hp>0).length;
 for(let i=0;i<3;i++){
   const index=(d.cursor+i)%3,move=roles[index]!,p=patterns[move];
   const e=s.enemies.find(a=>roleOf(a)===move)!;
   if(e.hp<=0||Math.hypot(s.player.x-e.x,s.player.y-e.y)>p.range)continue;
   const start={x:e.x,y:e.y};
   const aim=move==='fireball'?ray(start,s.player,p.range):{x:s.player.x,y:s.player.y};
   const w:Telegraph={...aim,move,issuedTick:s.tick,radius:p.radius,duration:p.seconds,remaining:p.seconds};
   if(move!=='lunge')w.start=start;
   e.telegraph=w;
   d.cursor=(index+1)%3;
   if(!d.remaining)d.remaining=4-count;
   d.remaining--;
   return e;
 }
}

import {frameAt} from './creature-reference-model.js';
export function headPose(e:Enemy){
 const clip=!e.hp?'head-down':e.telegraph||e.pose==='attack'?'head-attack':e.pose==='hit'?'head-hit':'head-idle';
 const time=e.telegraph?.duration ? .625*(1-e.telegraph.remaining/e.telegraph.duration)
   :e.pose==='attack'?e.poseTime+.625:e.poseTime;
 const frame=frameAt(clip,time);
 const at=headWorld(2-roles.indexOf(roleOf(e)),skull(frame));
 return {frame,point:{x:origin.x+at.x,y:origin.y+at.y}};
}
