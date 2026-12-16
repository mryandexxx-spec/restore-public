import {getDefinition,type Content,type EncounterDef} from './content.js';
import type {SaveSnapshot} from './progression.js';

// Stable encounter IDs keep an in-flight hunt independent of the next rotation.
// Reuse the site's entitlement, so a patrol cannot reset a liberated location.
export function withActivities(base:Content):Content{
 function waves(site:string,id:string,name:string,roster:string[],threat:string,supplies:number):EncounterDef{
  const stage=getDefinition(base.encounters,site);
  const enemySpawns=roster.map((enemyId,i)=>({enemyId,id:'wave-'+i,x:i===1?814:645,y:i===1?397:320}));
  return {...stage,id,name,threat,enemySpawns,previous:undefined,
   activity:{site,supplies},requiredRestoredIds:[...(stage.requiredRestoredIds??[]),stage.restorationId],
   objectiveSpawnIds:undefined,waveSpawnIds:enemySpawns.map(e=>[e.id]),waveWarningTicks:90,
   objective:'Отбейте все волны ('+roster.length+'). Здоровье между волнами не восстанавливается.'};
 }
 return {...base,configVersion:base.configVersion+1,
  rewards:base.rewards.map(r=>['q11-first-s1','q11-first-s2','q11-first-s5'].includes(r.id)?
    {...r,resources:{supplies:r.id==='q11-first-s2'?2:3}}:r),
  encounters:[...base.encounters,
   waves('q11-s1','watch','Дозор на Околице',['zlyden','kikimora','bannik'],
    'Сглаз усиливает удар. Уходите от нитей Кикиморы и выходите из пара Банника.',1),
   waves('q11-s3','hunt-woods','Охота · Одноглазое',['upyr','likho'],
    'Разорвите захват упыря. Обойдите Лихо со спины, пока оно замахивается.',2),
   waves('q11-s3','hunt-river','Охота · Пересвист',['rusalka','solovey'],
    'Уклонитесь от песни Русалки. Уходите поперёк свиста, ждите второй волны.',2),
   waves('q11-s3','hunt-trail','Охота · Звериная тропа',['volkolak','likho'],
    'Уходите вбок от броска волколака. Парируйте замах Лиха.',2)
  ]};
}
export function activityAt(content:Content,save:SaveSnapshot,site:string){
 const choices=content.encounters.filter(e=>e.activity?.site===site&&save.restoredIds.includes(e.restorationId));
 if(choices.length<2)return choices[0];
 const wins=Object.values(save.attemptLedger??{}).filter(a=>a.status==='settled'&&a.outcome==='victory'&&choices.some(e=>e.id===a.encounterId));
 return choices[wins.length%choices.length];
}
