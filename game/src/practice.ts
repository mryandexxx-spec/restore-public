import {getDefinition,type Content,type Vec2} from './content.js';
import {command,createState,type GameState} from './core.js';
import {toProgressView,validateSave,CHAPTER_LEDGER,Q2_LEDGER,type SaveSnapshot} from './progression.js';

export const practiceLabel='Тренировка · 0 энергии · без наград и прогресса';
export type Team=Array<{hero:string;item:string;style?:0|1|2}>;
export function practiceOptions(content:Content,save:SaveSnapshot,site:string){
 if(save.session)return [];
 return content.encounters.filter(e=>(e.activity?.site??e.id)===site&&e.id!=='watch'&&
   save.restoredIds.includes(e.restorationId)&&save.rewardedIds.includes(e.rewardId)&&
   (!e.activity||Object.values(save.attemptLedger??{}).some(r=>r.encounterId===e.id&&r.status==='settled'&&r.outcome==='victory')));
}
// No action, clock, ledger or store. The ordinary state stays outside this graph.
export function practice(content:Content,save:SaveSnapshot,at:Vec2,id:string,team:Team){
 const stage=getDefinition(content.encounters,id);
 if(!practiceOptions(content,save,stage.activity?.site??stage.id).includes(stage)||!team.length||
   new Set(team.map(h=>h.item)).size!==team.length)throw Error('Недоступная тренировка или повтор оружия');
 const copy=structuredClone(save);
 copy.checkpoint={...copy.checkpoint,point:{x:at.x,y:at.y},squadIds:team.map(h=>h.hero),activeHeroId:team[0]!.hero};
 copy.equipment=Object.fromEntries(team.map(h=>[h.hero,h.item]));
 for(const h of team)if(copy.growth&&h.style!==undefined&&Object.hasOwn(copy.growth.book,h.hero))copy.growth.book[h.hero]!.style=h.style;
 validateSave(copy,content,copy.growth?CHAPTER_LEDGER:Q2_LEDGER);
 const s=createState(content,toProgressView(copy));
 s.practice={team:structuredClone(team),parries:0,dodges:0};
 if(!command(s,{type:'scout',id})||!command(s,{type:'enter'}))throw Error('Подойдите к месту встречи');
 return s;
}
