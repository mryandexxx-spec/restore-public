import type {Content,EncounterDef} from './content.js';
import {bestiaryDefs} from './bestiary.js';

// Same map, gates, first-clear receipts and encounter IDs. Only the isolated
// roster profile uses these placements. No campaign inventory unlocks here.
export function bestiaryRegion(base:Content):Content {
  const encounters=base.encounters.map((stage):EncounterDef=>{
    const e={...stage,tacticalRules:'reference-v1' as const};
    switch(e.id){
      case 'q11-s1': return {...e,name:'Околица',threat:'Упырь восстанавливает силы при высасывании сил. После него выйдет волколак.',
        objective:'Победите в обеих волнах. Между ними отряд не лечится.',
        enemySpawns:e.enemySpawns.map((p,i)=>i===0?{...p,enemyId:'upyr'}:p)};
      case 'q11-s2': return {...e,name:'Старая баня',threat:'Сглаз усиливает следующий прямой удар Банника. Выходите из пара.',
        objective:'Разбейте источник. Стражей можно обойти.',
        enemySpawns:[{id:'guardian',enemyId:'bannik',x:700,y:240},{id:'support',enemyId:'zlyden',x:600,y:550},
          {id:'source',enemyId:'charm-source',x:870,y:440}]};
      case 'q11-s3': return {...e,name:'Лесная засека',threat:'Свист не парируется. Две стрелки отмечают двойной удар.',
        objective:'Одолейте Соловья-разбойника. Сближайтесь, пока он переводит дыхание.',
        enemySpawns:[{id:'guardian',enemyId:'solovey',x:650,y:380}]};
      case 'q11-s4': return {...e,name:'Заклятая чаща',threat:'Наверху охотится Волколак, в центре ждут Кикимора и Злыдень, внизу — Русалка.',
        objective:'Выберите тропу и разрушьте источник на востоке. Зачищать все три пути необязательно.',
        enemySpawns:e.enemySpawns.map(p=>{
          if(p.id==='middle')return {...p,enemyId:'kikimora'};
          if(p.id==='lower')return {...p,enemyId:'rusalka'};
          if(p.id==='ruins')return {id:'support',enemyId:'zlyden',x:2240,y:1520};
          return p;
        })};
      case 'q11-s5': return {...e,name:'Проклятый двор',threat:'Уходите за спину Лихо или парируйте замах. Сглаз усиливает удар.',
        objective:'Победите Лихо Одноглазое. Злыдня можно оставить в живых.',objectiveSpawnIds:['guardian'],
        enemySpawns:[{id:'guardian',enemyId:'likho',x:650,y:380},{id:'support',enemyId:'zlyden',x:466,y:639}]};
      default:return stage;
    }
  });
  return {...base,configId:'restore-bestiary',enemies:[...base.enemies,...bestiaryDefs],encounters};
}
