import type {Content,EncounterDef,ZoneDef,Vec2} from './content.js';
import {addLair,LAIR} from './gorynych.js';
import {bestiaryDefs} from './bestiary.js';
import {heroLab} from './factory-content.js';

type Layout = {
  id:string; zone:ZoneDef; seed:number; water:boolean; trails:[number,number[]][];
} & Pick<EncounterDef,'name'|'enemySpawns'|'threat'|'objective'|'objectiveSpawnIds'|'waveWarningTicks'>;

const point=(x:number,y:number)=>({x,y});
const wall=(x:number,y:number,width:number,height:number)=>({x,y,width,height});
const floor=(width:number,height:number,spawn:Vec2,...walls:ZoneDef['walls']):ZoneDef=>
  ({bounds:wall(40,40,width,height),spawn,walls});
const enemy=(id:string,enemyId:string,x:number,y:number)=>({id,enemyId,x,y});

// Trails use world coordinates. Their edges never supply invisible collision.
export const layouts:Record<string,Layout>={
 'q11-s1':{
  id:'village-green',name:'Околица',seed:8131,water:true,
  zone:floor(950,680,point(265,350)),
  trails:[[108,[45,290,265,350,460,410,725,405,980,260]],[64,[345,375,500,235,545,40]]],
  enemySpawns:[enemy('guardian','upyr',655,350),enemy('guardian-next','volkolak',842,442)],
  waveWarningTicks:90,threat:'Упырь лечится при захвате. Отойдите от него. От броска волколака уклоняйтесь вбок.',
  objective:'Отбейте две волны. Между ними здоровье не восстановится.'
 },
 'q11-s2':{
  id:'bath-springs',name:'Старая баня',seed:8132,water:true,
  zone:floor(860,695,point(218,365),wall(386,190,103,112),wall(548,477,136,68)),
  trails:[[64,[60,380,270,375,384,420,505,388,700,360,832,255]],[55,[250,370,285,150,500,100,690,195,720,336]]],
  enemySpawns:[enemy('guardian','bannik',632,196),enemy('support','zlyden',473,519),enemy('source','charm-source',738,375)],
  objectiveSpawnIds:['source'],threat:'Камни прикроют от выстрелов. Выходите из пара. Сглаз усиливает один прямой удар.',
  objective:'Разбейте источник справа от бани. Можно обойти обоих стражей.'
 },
 'q11-s3':{
  id:'timber-pass',name:'Лесная засека',seed:8133,water:false,
  zone:floor(985,555,point(250,320),wall(365,40,118,102),wall(670,490,144,105)),
  trails:[[132,[40,420,255,325,510,290,748,340,1025,225]],[58,[488,295,575,180,612,40]]],
  enemySpawns:[enemy('guardian','solovey',666,334)],objectiveSpawnIds:['guardian'],
  threat:'Уходите поперёк свиста. Две стрелки — двойная волна. При крике отступите за круг.',
  objective:'Одолейте Соловья-разбойника. Сближайтесь, пока он переводит дыхание.'
 },
 'q11-s5':{
  id:'smith-yard',name:'Двор и мастерская',seed:8135,water:false,
  zone:floor(790,780,point(228,420),wall(170,170,126,76),wall(584,570,88,127)),
  trails:[[148,[45,460,239,420,452,405,640,320,815,340]],[100,[370,42,455,245,440,440,375,650,393,820]]],
  enemySpawns:[enemy('guardian','likho',618,357),enemy('support','zlyden',380,669)],
  objectiveSpawnIds:['guardian'],threat:'Злыдень усиливает прямой удар. Зайдите за спину Лихо при замахе, выйдите из проклятого круга.',
  objective:'Освободите кузнеца, победив Лихо Одноглазое. Злыдня можно не трогать.'
 }
};
const lair={id:LAIR,name:'Логово Горыныча',seed:8136,water:false,
 zone:floor(990,805,point(272,570)),trails:[[176,[45,729,295,575,510,411,799,192,953,40]],[80,[150,40,385,340,671,574,800,844]]] as Layout['trails']};
export const arenaLayout=(arenaId:string)=>arenaId===LAIR?lair:Object.values(layouts).find(l=>l.id===arenaId);

export function chapterArenas(base:Content):Content {
 const campaign=base.configId==='restore-foundation';
 const heroes=campaign?[...base.heroes,...heroLab(base).heroes.filter(h=>h.id==='dobrynya')]:base.heroes;
 return addLair({...base,heroes,configVersion:base.configVersion+1,
  enemies:campaign?[...base.enemies,...bestiaryDefs]:base.enemies,
  arenas:[...base.arenas,...[...Object.values(layouts),lair].map(({id,name,zone})=>({id,name,zone}))],
  encounters:base.encounters.map((stage):EncounterDef=>{
    const layout=layouts[stage.id];if(!layout)return stage;
    const {name,enemySpawns,threat,objective,objectiveSpawnIds,waveWarningTicks}=layout;
    return {...stage,name,enemySpawns,threat,objective,objectiveSpawnIds,waveWarningTicks,
      arenaId:layout.id,tacticalRules:'reference-v1',previous:stage};
  }),
  rewards:base.rewards.map(r=>campaign&&r.id==='q11-first-s3'?{...r,recruit:{hero:'dobrynya',weapon:'blade'}}:r),
  restorations:base.restorations.map(r=>r.id==='q11-r5'?{...r,name:'Двор и мастерская'}:r)
 });
}
