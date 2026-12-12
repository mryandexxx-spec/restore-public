import {getDefinition,type Content,type EncounterDef,type Vec2,type ZoneDef} from './content.js';
import {heroLab} from './factory-content.js';
import {ADVENTURE_MAP,THICKET} from './graybox-layout.js';
import {navigationPath} from './map-navigation.js';
import type {Enemy,GameState} from './core.js';

export {THICKET};
export const CACHE='q11-root-cache';
export const SOURCE='thicket-heart', SEAL='ruins-seal';
export const pulse={radius:82,duration:1,damage:23};
export const echo={radius:66,duration:.85,damage:15};

export function chapterAdventure(base:Content):Content{
 const original=getDefinition(base.arenas,ADVENTURE_MAP.id);
 const stone=getDefinition(base.enemies,'charm-source');
 const campaign=base.configId==='restore-foundation';
 const kit=campaign?heroLab({...base,heroes:base.heroes.filter(h=>h.id!=='dobrynya')}):base;
 return {...base,configVersion:base.configVersion+1,
  heroes:campaign?[...base.heroes,getDefinition(kit.heroes,'vasilisa')]:base.heroes,
  weapons:campaign?[...base.weapons,getDefinition(kit.weapons,'mirror')]:base.weapons,
  arenas:[...base.arenas,{...original,id:THICKET}],
  enemies:[...base.enemies,{...stone,id:SOURCE,maxHp:248},{...stone,id:SEAL,name:'Печать эха',maxHp:62}],
  encounters:base.encounters.map((stage):EncounterDef=>stage.id!=='q11-s4'?stage:{
   ...stage,previous:stage,name:'Заклятая чаща',arenaId:THICKET,
   objective:'Разбейте источник на востоке. Уходите из круга перед ударом. Печать в руинах отключает повторный удар.',
   threat:'На гребне охотится Волколак. У избы ждут Кикимора и Злыдень. В низине поёт Русалка. Можно сменить тропу и обойти стражей.',
   enemySpawns:[
    {id:'upper',enemyId:'volkolak',x:1680,y:560},
    {id:'middle',enemyId:'kikimora',x:1920,y:1480},
    {id:'support',enemyId:'zlyden',x:2160,y:1600},
    {id:'lower',enemyId:'rusalka',x:1560,y:2480},
    {id:'seal',enemyId:SEAL,x:2400,y:3070},
    {id:'source',enemyId:SOURCE,x:4160,y:1520}]
  }),
  restorations:base.restorations.map(r=>r.id!=='q11-r4'?r:{...r,description:'Чары рассеялись. Когда лесная засека и чаща свободны, от холма можно пройти к логову.'}),
  rewards:[...base.rewards.map(r=>campaign&&r.id==='q11-first-s4'?{...r,recruit:{hero:'vasilisa',weapon:'mirror'}}:r),
   {id:CACHE,bonusFor:'q11-first-s4',resources:{supplies:1}}]
 };
}

export interface Watch {
 mode:'guard'|'chase'|'search'|'return';
 last:Vec2; until:number;
}
const dist=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
const point=({x,y}:Vec2)=>({x,y});
export function engage(e:Enemy,s:GameState){
 if(!e.watch)return;
 e.watch.mode='chase';e.watch.last=point(s.player);
 e.watch.until=s.tick+(e.art==='wolf'?90:48);
}
export function pursuit(e:Enemy,s:GameState,home:Vec2,zone:ZoneDef,visible:boolean):Vec2|null{
 const w=e.watch!,wolf=e.art==='wolf',support=e.definitionId==='zlyden';
 const range=wolf?470:support?260:e.definitionId==='kikimora'?315:380;
 const territory=wolf?930:support?300:440;
 const d=dist(e,s.player),near=dist(home,e)<territory;
 const engaged=w.mode==='chase'||w.mode==='search';
 if(visible && (d<range||engaged&&d<range+145) && (near||d<(wolf?148:range*.6))){
   engage(e,s);
   // A pursuer may turn back towards its own ground, but never train across the map.
   return near||dist(home,s.player)<dist(home,e)?s.player:null;
 }
 if(engaged){
   if(near&&s.tick<w.until){w.mode='search';return dist(e,w.last)>12?w.last:null;}
   w.mode='return';w.until=s.tick;
 }
 if(w.mode==='return'){
   if(dist(e,home)<10){w.mode='guard';return null;}
   // Reuse the player route graph, accounting for the larger hunter's body.
   if(w.until<=s.tick||dist(w.last,e)<10){
     w.last=navigationPath(ADVENTURE_MAP,zone.walls,e,home,e.radius)[0]??point(home);
     if(dist(w.last,home)<64)w.last=point(home);
     w.until=s.tick+45;
   }
   return w.last;
 }
 return null;
}
