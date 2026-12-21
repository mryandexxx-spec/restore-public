import {getDefinition,type Content} from './content.js';
import {forgeCosts} from './rewards.js';

export type Slot='weapon'|'armor'|'accessory';
type Unlock='forge'|'either'|'q11-r3'|'q11-r4';
interface Recipe {id:string;name:string;slot:Slot;unlock:Unlock;special:boolean}
const gear=(id:string,name:string,slot:Slot,unlock:Unlock='forge',special=false):Recipe=>({id,name,slot,unlock,special});
export const recipes=[
 gear('blade','Клинок','weapon'),gear('bow','Лесной лук','weapon'),gear('staff','Ледяной посох','weapon'),
 gear('padded-coat','Стёганый кафтан','armor'),gear('chainmail','Кольчужный доспех','armor'),gear('rune-cloak','Рунная накидка','armor'),
 gear('heavy-blade','Тяжёлый клинок','weapon','q11-r3',true),gear('composite-bow','Составной лук','weapon','q11-r3',true),
 gear('mirror','Чудесное зеркальце','weapon','q11-r4'),gear('ward-mirror','Обережное зеркальце','weapon','q11-r4',true),
 gear('fire-staff','Огненный посох','weapon','q11-r4',true),
 gear('skill-knot','Узел сноровки','accessory','either'),gear('sun-bead','Солнечная бусина','accessory','either'),
 gear('herbal-amulet','Амулет травника','accessory','either'),gear('carved-charm','Резной оберег','accessory','either')
];
export const definition=(id:string)=>getDefinition(recipes,id);
export const forgeOpen=(ids:readonly string[])=>['old-forge','q11-r1','q11-r5'].some(id=>ids.includes(id));
export function craftQuote(id:string,ids:readonly string[]){
 const r=definition(id),open=forgeOpen(ids);
 const unlocked=r.unlock==='forge'||(r.unlock==='either'?ids.includes('q11-r3')||ids.includes('q11-r4'):ids.includes(r.unlock));
 return {unlocked,available:open&&unlocked,cost:r.special?forgeCosts.special:forgeCosts.standard,unlock:r.unlock};
}
export function equipmentContent(c:Content):Content{
 const blade=getDefinition(c.weapons,'blade'),mirror=getDefinition(c.weapons,'mirror');
 const weapons=[...c.weapons,
  {...blade,id:'heavy-blade',name:definition('heavy-blade').name,damage:20,cooldown:.86,windup:.24},
  {...mirror,id:'ward-mirror',name:definition('ward-mirror').name,damage:13}];
 if(new Set(recipes.map(r=>r.id)).size!==recipes.length)throw Error('Duplicate recipe');
 for(const r of recipes)if(r.slot==='weapon')getDefinition(weapons,r.id);
 return {...c,weapons};
}
