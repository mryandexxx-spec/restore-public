import type {Content,EncounterDef} from './content.js';
import {WORLD_MAP,ADVENTURE_MAP,mapZone,pathGate} from './graybox-layout.js';

/** Additive graybox content: old region, identities and save geometry stay intact. */
export function grayboxContent(base:Content):Content {
 const regionId=WORLD_MAP.id;
 const stages=[
  ['s1','outskirts','Околица','Жители вернулись. Выбирайте засеку или чащу. На Околице теперь доступен Дозор.'],
  ['s2','bath','Старая баня','Открыт южный короткий путь к поселению. Можно вернуться быстрее.'],
  ['s3','barricade','Лесная засека','Открыт прямой проход от засеки к холму. После освобождения чащи откроется путь к логову. Здесь теперь доступна Охота.'],
  ['s4','thicket','Заклятая чаща','Чары сняты. Печать чащи открыта; путь к логову открывается после засеки S3 и чащи S4.'],
  ['s5','yard','Заброшенный двор','Мастерская работает. Необязательная ветка завершена.']
 ];
 const encounters:EncounterDef[]=stages.map(([id,node,name,description])=>{
  const at=WORLD_MAP.places.find(p=>p.id===node)!,n=id!.slice(1);
  return{id:'q11-'+id,regionId,arenaId:id==='s4'?ADVENTURE_MAP.id:'q11-clearing',name:name!+' · проба маршрута',x:at.x,y:at.y,radius:100,
   requiredRestoredIds:id==='s1'?[]:['q11-r1'],
   ...(['s1','s2','s4'].includes(id!)?{tacticalRules:'reference-v1' as const}:{}),
   enemySpawns:id==='s4'?[
    {id:'upper',enemyId:'volkolak',x:1840,y:560},{id:'middle',enemyId:'sentinel',x:2000,y:1520},
    {id:'lower',enemyId:'forge-keeper',x:1520,y:2480},{id:'ruins',enemyId:'sentinel',x:2400,y:3040},
    {id:'source',enemyId:'charm-source',x:4160,y:1520}
   ]:id==='s1'?[{id:'guardian',enemyId:'sentinel',x:700,y:380},{id:'guardian-next',enemyId:'volkolak',x:900,y:380}]:id==='s2'?[{id:'guardian',enemyId:'sentinel',x:700,y:290},{id:'source',enemyId:'charm-source',x:870,y:440}]:[{id:'guardian',enemyId:'sentinel',x:700,y:380}],
   ...(id==='s1'?{waveSpawnIds:[['guardian'],['guardian-next']]}:{}),
   ...(id==='s4'?{objectiveSpawnIds:['source'],activationRange:520}:id==='s2'?{objectiveSpawnIds:['source']}:{}),
   rewardId:'q11-first-'+id,restorationId:'q11-r'+n,
   threat:id==='s4'?'Верх — длинная открытая тропа; центр — ближе, но со стражем; низ — обход между скалами. HP, навыки и заряд сохраняются на всём маршруте.':id==='s1'?'Две волны: страж и волколак. Волколак преследует и предупреждает перед броском. Здоровье, заряд и перезарядка сохраняются.':id==='s2'?'Разрушьте светящийся источник проклятия; стража можно обойти.':'Существующий страж проверяет подход и возвращение. Остальной бестиарий пока не включён.',
   objective:id==='s4'?'Найдите и разрушьте источник чар на востоке. Остальных можно обойти. Тайник и руины необязательны.':id==='s1'?'Победите обе волны, чтобы вернуть жителей.':id==='s2'?'Разрушьте источник проклятия. Зачистка стража необязательна.':description!};
 });
 return{...base,configVersion:base.configVersion+2,regions:[...base.regions,{id:regionId,epicId:'slavic',name:WORLD_MAP.name,zone:mapZone(WORLD_MAP),gates:WORLD_MAP.paths.filter(p=>p.requires).map(p=>({id:'q11-'+p.id,restorationId:p.requires!,wall:pathGate(WORLD_MAP,p)}))}],
  arenas:[...base.arenas,{id:ADVENTURE_MAP.id,name:ADVENTURE_MAP.name,zone:mapZone(ADVENTURE_MAP)},{id:'q11-clearing',name:'Поляна · graybox',zone:{bounds:{x:40,y:40,width:1040,height:680},spawn:{x:250,y:380},walls:[]}}],
  enemies:[...base.enemies,
    {id:'volkolak',name:'Волколак',art:'wolf',kind:'mob',color:0xb5b39a,maxHp:300,damage:24,speed:144,radius:46,attackRange:150,telegraphSeconds:7/12,telegraphRadius:76,cooldown:1.55},
    {id:'charm-source',name:'Источник чар',art:'source',kind:'object',color:0xb59ae5,maxHp:130,damage:0,speed:0,radius:29,attackRange:1,telegraphSeconds:1,telegraphRadius:1,cooldown:1}],
  encounters:[...base.encounters,...encounters],
  rewards:[...base.rewards,...stages.map(([id])=>({id:'q11-first-'+id,resources:{supplies:0}}))],
  restorations:[...base.restorations,...stages.map(([id,node,name,description])=>({id:'q11-r'+id!.slice(1),regionId,name:name!,kind:id==='s5'?'workshop' as const:'route' as const,point:WORLD_MAP.places.find(p=>p.id===node)!,description:description!}))]};
}
