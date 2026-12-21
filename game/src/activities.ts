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
    'Уходите от нитей Кикиморы и выходите из пара Банника.',2),
   waves('q11-s3','hunt-woods','Охота · Одноглазое',['upyr','likho'],
    'Разорвите захват упыря. Обойдите Лихо со спины, пока оно замахивается.',2),
   waves('q11-s3','hunt-river','Охота · Пересвист',['rusalka','solovey'],
    'Уклонитесь от песни Русалки. Уходите поперёк свиста, ждите второй волны.',2),
   waves('q11-s3','hunt-trail','Охота · Звериная тропа',['volkolak','likho'],
    'Уходите вбок от броска волколака. Парируйте замах Лиха.',3)
  ]};
}
export function activityAt(content:Content,save:SaveSnapshot,site:string){
 const choices=content.encounters.filter(e=>e.activity?.site===site&&!e.id.startsWith('watch-')&&save.restoredIds.includes(e.restorationId));
 if(choices.length<2)return choices[0];
 const wins=Object.values(save.attemptLedger??{}).filter(a=>a.status==='settled'&&a.outcome==='victory'&&choices.some(e=>e.id===a.encounterId));
 return choices[wins.length%choices.length];
}

export function livingEvents(base:Content):Content{
 const patrol=getDefinition(base.encounters,'watch');
 function watch(id:string,title:string,foes:string[],threat:string,y:number):EncounterDef{
  return {...patrol,id,name:'Дозор · '+title,edition:3,threat,waveWarningTicks:72,
   objective:'Отбейте обе волны. Вторая придёт с двух сторон дороги. Здоровье сохраняется.',
   waveSpawnIds:[['first'],['north','south']],
   enemySpawns:foes.map((enemyId,i)=>({enemyId,id:['first','north','south'][i]!,x:i?902:566,y:[y,178,532][i]!}))};
 }
 const hunts:Record<string,[number,number,number,number]>={
   'hunt-woods':[624,220,492,440],
   'hunt-river':[676,352,526,178],
   'hunt-trail':[875,381,500,281]
 };
 return {...base,encounters:[...base.encounters.map((e):EncounterDef=>{
  const layout=hunts[e.id];if(!layout)return e;
  const [x,y,a,b]=layout;
  return {...e,priorRules:e,edition:3,waveSpawnIds:undefined,waveWarningTicks:undefined,
   enemySpawns:[{...e.enemySpawns[1]!,id:'elite',x,y},{...e.enemySpawns[0]!,id:'escort',x:a,y:b}],
   objectiveSpawnIds:['elite'],objective:'Цель — '+getDefinition(base.enemies,e.enemySpawns[1]!.enemyId).name+'. Поддержку можно обойти.'};
 }),watch('watch-night','Ночной налёт',['upyr','volkolak','upyr'],'Разорвите захват, затем уйдите с пути броска волколака.',314),
 watch('watch-forest','Лесная напасть',['zlyden','kikimora','zlyden'],'Уйдите от сглаза и пересеките нити до удара.',498),
 watch('watch-smoke','Дым над дорогой',['bannik','bannik','upyr'],'Не стойте в пару, держитесь в стороне от упыря.',211)]};
}

export function pool(content:Content,site:string){
 return content.encounters.filter(e=>e.activity?.site===site&&e.id!=='watch');
}
export function availableActivities(content:Content,save:SaveSnapshot,site:string){
 const choices=pool(content,site);
 if(!choices.some(e=>e.edition))return [activityAt(content,save,site)].filter((e):e is EncounterDef=>!!e);
 if(!save.restoredIds.includes(choices[0]!.restorationId))return [];
 let ids=save.offers?.[site];
 if(!ids){
  const old=activityAt(content,save,site),i=Math.max(0,choices.findIndex(e=>e===old));
  ids=[choices[i]!.id,choices[(i+1)%choices.length]!.id];
 }
 return ids.map(id=>getDefinition(choices,id));
}
