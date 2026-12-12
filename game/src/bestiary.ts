import type {Content,EnemyDef} from './content.js';
import type {Enemy} from './core.js';
import {bestiaryData} from './bestiary-data.js';

export const bestiaryDefs:EnemyDef[]=[
  {id:'upyr',name:'Упырь',kind:'mob',art:'bestiary',color:0xb65a59,maxHp:225,damage:16,
    radius:30,speed:122,attackRange:113,telegraphSeconds:.6,telegraphRadius:49,cooldown:1.15},
];
export const trials:Record<string,string[]>={upyr:['upyr']};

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
export type Move='claw'|'drain';
export interface EnemyCycle { next:Move; recovery?:Move; healingLeft:number }
export function cycleFor():EnemyCycle {return {next:'claw',healingLeft:LIFE_BUDGET};}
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
  if(w)return frame(w.move==='drain'?[0,18,9,9,9,9]:[0,17,6,6],1-w.remaining/w.duration);
  if(e.pose==='attack')return frame(e.cycle?.recovery==='drain'?[10,10,11,19,0]:[7,7,8,0],e.poseTime/.45);
  if(e.pose==='hit')return 12;
  if(e.pose==='walk')return frame(walk,(e.poseTime*2)%1);
  return frame(idle,e.poseTime%1);
}
export function bestiaryAssets(ids:string[]){
  return [...new Set(ids)].map(id=>bestiaryData[id]!.asset);
}
