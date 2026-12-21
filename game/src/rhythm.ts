import type {Content} from './content.js';

// Keep each released layout available to already reserved trips.
const staging:Record<string,Record<string,[number,number]>>={
 crossing:{guardian:[602,380]},
 'q11-s1':{guardian:[580,336],'guardian-next':[805,518]},
 'q11-s5':{guardian:[555,340],support:[489,565]},
 'q11-s2':{guardian:[600,175],support:[490,551]}
};
export function rhythm(base:Content):Content{
 return {...base,encounters:base.encounters.map(e=>{
   const layout=staging[e.id];
   if(e.activity)return e;
   const locked=e.tacticalRules==='reference-v1'?{edition:3 as const,priorRules:e}:{};
   if(!layout)return {...e,...locked};
   return {...e,...locked,waveWarningTicks:e.waveWarningTicks?72:undefined,enemySpawns:e.enemySpawns.map(p=>{
     const at=layout[p.id];return at?{...p,x:at[0],y:at[1]}:p;
   })};
 })};
}

import type {GameState} from './core.js';
import type {Move} from './bestiary.js';
const answers:Partial<Record<Move,string>>={
 claw:'За пределы удара',drain:'Разорвите захват · отойдите',stone:'За укрытие',steam:'Выйдите из пара',
 curse:'Сглаз · уйдите с линии',thread:'Нить · шаг вбок',bind:'Поперёк нитей',song:'Песня · за укрытие',
 dance:'Выйдите из круга',whistle:'Поперёк свиста',echo:'Две волны · в сторону',cry:'Выйдите за круг',
 axe:'За спину Лиха',sweep:'Выйдите из сектора',blight:'Выйдите из поля'
};
export function combatOpening(s:GameState){
 if(s.tactics?.dragon)return;
 const e=s.enemies.find(a=>a.hp&&a.telegraph);
 if(e?.telegraph)return e.telegraph.second?'Второй свист · в сторону':e.telegraph.move?answers[e.telegraph.move]:
   e.art==='wolf'?'Бросок · шаг вбок':e.kind==='object'?undefined:'Выйдите из зоны удара';
 const resting=s.enemies.find(a=>a.hp&&a.cycle?.memory&&a.cycle.recovery&&a.attackCooldown>(a.cycle.recovery==='blight'?2:.1));
 if(resting)return resting.definitionId==='likho'?'Лихо отдыхает':'Соловей переводит дух';
}

// Chapter growth v1, encounter-specific exposure to the existing second
// warning. A shared bestiary definition and every prior reservation stay intact.
const durability:Readonly<Record<string,Readonly<Record<string,number>>>>={
 'q11-s3':{guardian:1.35},
 'q11-s5':{guardian:1.2}
};
export function spawnHp(base:number,chapter:boolean,encounter:string,spawn:string){
 return chapter?Math.round(base*(durability[encounter]?.[spawn]??1)):base;
}
