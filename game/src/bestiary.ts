import type {Content,EnemyDef} from './content.js';
import type {Enemy} from './core.js';
import {bestiaryData} from './bestiary-data.js';

export const bestiaryDefs:EnemyDef[]=[
  {id:'solovey',name:'Соловей-разбойник',kind:'boss',art:'bestiary',color:0xf5c547,maxHp:324,damage:19,
    radius:32,speed:110,attackRange:450,telegraphSeconds:1,telegraphRadius:34,cooldown:1.28},
  {id:'likho',name:'Лихо Одноглазое',kind:'boss',art:'bestiary',color:0xdd94fe,maxHp:370,damage:26,
    radius:37,speed:116,attackRange:440,telegraphSeconds:1.1,telegraphRadius:145,cooldown:1.34},
  {id:'kikimora',name:'Кикимора',kind:'mob',art:'bestiary',color:0xe98e6b,maxHp:134,damage:12,
    radius:22,speed:94,attackRange:410,telegraphSeconds:.7,telegraphRadius:8,cooldown:1.55},
  {id:'rusalka',name:'Русалка',kind:'mob',art:'bestiary',color:0x7be6ed,maxHp:160,damage:15,
    radius:25,speed:87,attackRange:430,telegraphSeconds:.85,telegraphRadius:14,cooldown:1.65},
  {id:'bannik',name:'Банник',kind:'mob',art:'bestiary',color:0xf99648,maxHp:186,damage:18,
    radius:30,speed:83,attackRange:430,telegraphSeconds:.8,telegraphRadius:10,cooldown:1.55},
  {id:'zlyden',name:'Злыдень',kind:'mob',art:'bestiary',color:0xbc80e9,maxHp:112,damage:9,
    radius:20,speed:112,attackRange:390,telegraphSeconds:.75,telegraphRadius:9,cooldown:1.12},
  {id:'upyr',name:'Упырь',kind:'mob',art:'bestiary',color:0xb65a59,maxHp:225,damage:16,
    radius:30,speed:122,attackRange:113,telegraphSeconds:.6,telegraphRadius:49,cooldown:1.15},
];
export const trials:Record<string,string[]>={duel:['solovey'],yard:['likho','zlyden'],upyr:['upyr'],bath:['bannik','zlyden'],
  river:['kikimora','rusalka'],hut:['kikimora','zlyden'],steamhouse:['bannik','kikimora'],
  pursuit:['upyr','volkolak'],ford:['rusalka','volkolak']};

/** QA profile only. Reuse an existing entry and real transactional battle loop. */
export function bestiaryTrial(base:Content,trial:string):Content {
  const members=trials[trial]!,enemies=[...base.enemies,...bestiaryDefs];
  return {...base,configId:'restore-beasts-'+trial,enemies,
    encounters:base.encounters.map(e=>{
      if(e.id!=='q11-s1')return e;
      const {waveSpawnIds,...single}=e;
      if(trial==='yard')return {...single,name:'Двор · испытание',objectiveSpawnIds:['trial-0'],
        objective:'Победите Лихо. Злыдня можно обойти.',threat:'Сглаз усиливает прямой удар.',
        enemySpawns:[{id:'trial-0',enemyId:'likho',x:650,y:380},{id:'trial-1',enemyId:'zlyden',x:466,y:639}]};
      return {...single,name:'Околица · испытание',objective:'Победите противников на поляне.',
        threat:members.map(id=>enemies.find(d=>d.id===id)!.name).join(' · '),
        enemySpawns:members.map((enemyId,i)=>({enemyId,id:'trial-'+i,...(i===0?{x:650,y:380}:trial==='river'?{x:446,y:644}:{x:730,y:505})}))};
    })};
}

export const LIFE_BUDGET=15;
export const BEAST_SCALE=.83;
export const patterns={
  fireball:{kind:'shot',seconds:.95,range:850,radius:15,speed:455,damage:23},
  breath:{kind:'wave',seconds:1.25,range:480,radius:480,speed:0,damage:29},
  lunge:{kind:'melee',seconds:.88,range:355,radius:94,speed:0,damage:25},
  whistle:{kind:'wave',seconds:1,range:470,radius:34,speed:0,damage:19},
  cry:{kind:'burst',seconds:1.15,range:155,radius:155,speed:0,damage:23},
  echo:{kind:'wave',seconds:1.2,range:470,radius:38,speed:0,damage:12},
  axe:{kind:'melee',seconds:1.1,range:145,radius:145,speed:0,damage:26},
  sweep:{kind:'melee',seconds:1.25,range:155,radius:155,speed:0,damage:21},
  blight:{kind:'field',seconds:1.2,range:440,radius:93,speed:0,damage:6},
  thread:{kind:'shot',seconds:.7,range:455,radius:8,speed:405,damage:12},
  bind:{kind:'band',seconds:1,range:410,radius:31,speed:0,damage:0},
  song:{kind:'shot',seconds:.85,range:470,radius:14,speed:360,damage:15},
  dance:{kind:'field',seconds:1.1,range:430,radius:95,speed:0,damage:6},
  claw:{kind:'melee',seconds:.6,range:113,radius:49,speed:0,damage:16},
  drain:{kind:'melee',seconds:.95,range:113,radius:49,speed:0,damage:24},
  stone:{kind:'shot',seconds:.8,range:470,radius:10,speed:350,damage:18},
  steam:{kind:'field',seconds:.95,range:430,radius:84,speed:0,damage:5},
  curse:{kind:'shot',seconds:.75,range:445,radius:9,speed:380,damage:0},
  mischief:{kind:'melee',seconds:.6,range:101,radius:42,speed:0,damage:9},
} as const;
export type Move=keyof typeof patterns;
export const moves:Record<string,[Move,Move,...Move[]]>={
  solovey:['whistle','cry','echo'],likho:['axe','sweep','blight'],
  kikimora:['thread','bind'],rusalka:['song','dance'],
  upyr:['claw','drain'],bannik:['stone','steam'],zlyden:['curse','mischief']};
export function approach(e:Enemy):number{
  if(e.cycle?.memory)return e.definitionId==='likho'?92:126;
  return e.cycle ? Math.min(patterns[e.cycle.next].range*.78,245) : e.art==='wolf'?72:112;
}
export function raised(move?:Move){return move==='sweep'||move==='cry'||move==='dance'||move==='bind'||move==='drain'||move==='steam'||move==='curse';}
export type Observation='near'|'far'|'early';
export interface EnemyCycle { memory?:Observation[]; next:Move; recovery?:Move; healingLeft:number }
export function cycleFor(id:string):EnemyCycle {return {...(moves[id]!.length===3?{memory:[]}:{}),next:moves[id]![0],healingLeft:id==='upyr'?LIFE_BUDGET:0};}
export function drainAmount(enemy:Enemy,lost:number):number {
  if(enemy.hp<=0||lost<=0)return 0;
  const amount=Math.min(Math.floor(lost/4),5,enemy.cycle!.healingLeft,enemy.maxHp-enemy.hp);
  enemy.hp+=amount;
  enemy.cycle!.healingLeft-=amount;
  return amount;
}

const idle=[0,16,1,16],walk=[2,3,4,5],fall=[12,13,14,15];
export function bestiaryFrame(e:Enemy):number {
  const frame=(poses:number[],phase:number)=>poses[Math.min(poses.length-1,Math.floor(Math.max(0,phase)*poses.length))]!;
  if(e.hp<=0)return frame(fall,e.poseTime/.8);
  const w=e.telegraph;
  if(e.cycle?.memory){
    if(w?.second)return w.remaining>.33?7:6;
    if(w)return frame(w.move==='blight'?[0,1,11,11]:raised(w.move)?[0,1,9,9]:[0,1,6,6],1-w.remaining/w.duration);
    if(e.pose==='attack')return frame(e.cycle.recovery==='blight'?[11,11,1,0]:
      raised(e.cycle.recovery)?[10,10,8,11,0]:[7,7,8,11,0],e.poseTime/.88);
    // Clearing a tell on retreat leaves the skill pose for the result frame.
    // Elites do not have the ordinary idle sprite 16.
    if(e.pose==='idle'||e.pose==='skill')return frame([0,0,0,1],(e.poseTime*.72)%1);
  }
  if(w)return frame(raised(w.move)?[0,18,9,9,9,9]:[0,17,6,6],1-w.remaining/w.duration);
  if(e.pose==='attack')return frame(raised(e.cycle?.recovery)?[10,10,11,19,0]:[7,7,8,0],e.poseTime/.45);
  if(e.pose==='hit')return 12;
  if(e.pose==='walk')return frame(walk,(e.poseTime*2)%1);
  return frame(idle,e.poseTime%1);
}
export function bestiaryAssets(ids:string[]){
  return [...new Set(ids)].map(id=>bestiaryData[id]!.asset);
}
