import type {Content,EnemyDef} from './content.js';
import type {Enemy} from './core.js';
import {bestiaryData} from './bestiary-data.js';

export const bestiaryDefs:EnemyDef[]=[
  {id:'bannik',name:'Банник',kind:'mob',art:'bestiary',color:0xf99648,maxHp:186,damage:18,
    radius:30,speed:83,attackRange:430,telegraphSeconds:.8,telegraphRadius:10,cooldown:1.55},
  {id:'zlyden',name:'Злыдень',kind:'mob',art:'bestiary',color:0xbc80e9,maxHp:112,damage:9,
    radius:20,speed:112,attackRange:390,telegraphSeconds:.75,telegraphRadius:9,cooldown:1.12},
  {id:'upyr',name:'Упырь',kind:'mob',art:'bestiary',color:0xb65a59,maxHp:225,damage:16,
    radius:30,speed:122,attackRange:113,telegraphSeconds:.6,telegraphRadius:49,cooldown:1.15},
];
export const trials:Record<string,string[]>={upyr:['upyr'],bath:['bannik','zlyden']};

/** QA profile only. Reuse an existing entry and real transactional battle loop. */
export function bestiaryTrial(base:Content,trial:string):Content {
  const members=trials[trial]!;
  return {...base,configId:'restore-beasts-'+trial,enemies:[...base.enemies,...bestiaryDefs],
    encounters:base.encounters.map(e=>{
      if(e.id!=='q11-s1')return e;
      const {waveSpawnIds,...single}=e;
      return {...single,name:'Околица · испытание',objective:'Победите противников на поляне.',
        threat:members.map(id=>bestiaryDefs.find(d=>d.id===id)!.name).join(' · '),
        enemySpawns:members.map((enemyId,i)=>({enemyId,id:'trial-'+i,x:650+i*80,y:380+(i===0?0:125)}))};
    })};
}

export const LIFE_BUDGET=15;
export const BEAST_SCALE=.83;
export const patterns={
  claw:{kind:'melee',seconds:.6,range:113,radius:49,speed:0,damage:16},
  drain:{kind:'melee',seconds:.95,range:113,radius:49,speed:0,damage:24},
  stone:{kind:'shot',seconds:.8,range:470,radius:10,speed:350,damage:18},
  steam:{kind:'field',seconds:.95,range:430,radius:84,speed:0,damage:5},
  curse:{kind:'shot',seconds:.75,range:445,radius:9,speed:380,damage:0},
  mischief:{kind:'melee',seconds:.6,range:101,radius:42,speed:0,damage:9},
} as const;
export type Move=keyof typeof patterns;
export const moves:Record<string,[Move,Move]>={upyr:['claw','drain'],bannik:['stone','steam'],zlyden:['curse','mischief']};
export function approach(e:Enemy):number{
  return e.cycle ? Math.min(patterns[e.cycle.next].range*.78,245) : e.art==='wolf'?72:112;
}
export function raised(move?:Move){return move==='drain'||move==='steam'||move==='curse';}
export interface EnemyCycle { next:Move; recovery?:Move; healingLeft:number }
export function cycleFor(id:string):EnemyCycle {return {next:moves[id]![0],healingLeft:id==='upyr'?LIFE_BUDGET:0};}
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
  if(w)return frame(raised(w.move)?[0,18,9,9,9,9]:[0,17,6,6],1-w.remaining/w.duration);
  if(e.pose==='attack')return frame(raised(e.cycle?.recovery)?[10,10,11,19,0]:[7,7,8,0],e.poseTime/.45);
  if(e.pose==='hit')return 12;
  if(e.pose==='walk')return frame(walk,(e.poseTime*2)%1);
  return frame(idle,e.poseTime%1);
}
export function bestiaryAssets(ids:string[]){
  return [...new Set(ids)].map(id=>bestiaryData[id]!.asset);
}
