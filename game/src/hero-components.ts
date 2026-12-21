import {UI_ART} from './ui-assets.js';
import {escapeUI as esc,btn,model} from './ui-controls.js';
import {getDefinition,type Content} from './content.js';
import {rolesText,teamText} from './battle-display.js';
import {slots,starCost,skills} from './growth.js';
import {definition,type Slot} from './equipment.js';
import {thresholds} from './rewards.js';
import {resolveAbility} from './stats.js';
import type {SaveSnapshot as Save} from './progression.js';
import * as v from './hero-values.js';

export const slotNames={weapon:'Оружие',armor:'Защита',accessory:'Аксессуар'};
export const gearSlots=Object.keys(slotNames) as Slot[];
export const tab=(label:string,action:string,on:boolean)=>btn(label,action,'segment',false,'aria-pressed="'+on+'"');
export const scene=()=> 'url("'+import.meta.env.BASE_URL+UI_ART.valley+'")';
export const block=(title:string,text:string,actions='')=>'<section class="leaf"><h3>'+title+'</h3><div>'+text+'</div>'+actions+'</section>';
export const membership=(s:Save,id:string)=>s.checkpoint.activeHeroId===id?'Ведущий':s.checkpoint.squadIds.includes(id)?'В отряде':'Резерв';
export const status=(s:Save,id:string)=>'<span class="membership '+(s.checkpoint.activeHeroId===id?'leader':s.checkpoint.squadIds.includes(id)?'member':'')+'">'+(s.checkpoint.activeHeroId===id?'⚑ ':'')+membership(s,id)+'</span>';
export function face(c:Content,id:string,big=false){
 const key=((big&&['vanguard','ivan','yaga'].includes(id)?'detail-':'portrait-')+id) as keyof typeof UI_ART;
 return '<img class="likeness" alt="Портрет · '+esc(getDefinition(c.heroes,id).name)+'" src="'+import.meta.env.BASE_URL+UI_ART[key]+'" decoding="async" loading="lazy" draggable="false">';
}
export const symbol=(path:string)=>'<svg viewBox="0 0 48 48" class="emblem" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
const bow='M6 4Q10 10 18 10Q38 10 38 30Q38 39 44 42L6 4M8 41L37 12M28 13L38 10L35 20';
const defender='M6 10L24 4L42 10Q42 35 24 44Q6 35 6 10ZM24 5V38';
const paths:Record<string,string>={
 bow,weapon:bow,armor:defender,accessory:'M8 4Q24 40 40 4M24 24L33 33L24 44L15 33Z',
 arrows:'M5 32L32 5M24 5H32V13M16 43L43 16M35 16H43V24M6 23L6 31L14 31M16 35V42H24',
 ward:'M24 4L29 19L44 24L29 29L24 44L19 29L4 24L19 19Z',target:'M23 3V16M23 31V45M3 24H16M31 24H45M24 8A16 16 0 1 1 23.9 8',
 hammer:'M4 23L24 3L35 14L15 34ZM20 25L38 43L44 37L26 19',
 book:'M4 7Q17 5 24 12Q31 5 44 7V39Q32 37 24 43Q16 37 4 39ZM24 12V42M10 15L17 17M10 23L17 25',
 blade:'M5 42L19 28M8 23L25 40M14 28L32 6L43 4L41 16L20 34'
};
const roleIcon:Record<string,string>={vanguard:'armor',warden:'hammer',ranger:'bow',ivan:'target',yaga:'ward',dobrynya:'blade',vasilisa:'ward'};
export const mark=(id:string)=>symbol(paths[id]??paths.ward!);
export const role=(id:string)=>'<span class="role">'+mark(roleIcon[id]!)+rolesText[id]+'</span>';
export const identity=(s:Save,id:string)=>'<span class="rarity '+(v.rarity(id)==='Эпический'?'epic':'')+'">'+v.rarity(id)+'</span><span class="stars" aria-label="Звёзды · '+s.growth!.book[id]!.star+'">'+v.stars(s,id)+'</span>';
export function xp(s:Save,id:string){
 const a=v.progress(s,id);
 return '<div class="xp"><b>Ур. '+a.level+'</b><progress aria-label="Опыт уровня" max="'+(a.span||1)+'" value="'+(a.span?a.local:1)+'"></progress>'+(a.span?a.local+' / '+a.span:'Предел')+'</div>';
}
export function equipmentRow(s:Save,id:string,chosen?:Slot){
 return '<div class="tiles equipment">'+gearSlots.map(slot=>{
  const key=slots(s,slot)[id],item=key&&s.items[key],label=item?definition(item.definitionId).name+' '+v.numeral[item.level]:'Не надето';
  return tab(mark(item?item.definitionId:slot)+'<b>'+slotNames[slot]+'</b><small>'+label+'</small>','gear:'+slot,slot===chosen);
 }).join('')+'</div>';
}
export function skillRow(c:Content,s:Save,id:string,chosen?:string){
 const hero=getDefinition(c.heroes,id);
 return '<div class="tiles abilities">'+[...skills,'passive' as const].map((key,i)=>{
  const label=key==='passive'?v.passive(c,s,id).split(' · ')[0]!:resolveAbility(hero,s,key,true).name;
  const rank=key==='passive'?'Особенность':v.numeral[s.growth!.book[id]!.ranks[key]];
  return btn(mark(['arrows','target','blade','ward'][i]!)+'<small>'+(chosen?esc(label)+'<br>':'')+rank+'</small>','skill:'+key,'segment',false,'aria-label="'+esc(label)+' · '+rank+'" aria-pressed="'+(key===chosen)+'"');
 }).join('')+'</div>';
}
export function overview(c:Content,s:Save,id:string){
 const t=s.growth!.book[id]!,reserve=s.balances.teaching!,cap=t.xp===thresholds.at(-1);
 return '<div class="training">'+mark('book')+'<div><b>Обучение</b><small>'+(cap?'Предел уровня':reserve?reserve+' опыта в запасе':'Опыт дают победы')+'</small></div>'+btn(!cap&&reserve?'Обучить':'Подробнее','develop:level',!cap&&reserve?'primary':'secondary')+'</div>'+
 '<h3>Навыки</h3>'+skillRow(c,s,id)+'<h3>Экипировка</h3>'+equipmentRow(s,id)+
 '<div class="row">'+btn(t.star===2?'Возвышен':'Фрагменты '+t.fragments+' / '+starCost(id),'develop:star')+btn(s.heroes[id]!.level<6?'Стиль с ур. 6':v.styleName(s,id),'develop:style')+'</div>'+
 '<details><summary>Все характеристики</summary>'+v.vital(c,s,id,true)+'<p>Дальность в единицах поля. Урон до защиты цели.</p>'+gearSlots.map(k=>slotNames[k]+' · '+v.itemText(s,slots(s,k)[id])).join('<br>')+'</details>';
}
export function spotlight(c:Content,s:Save,id:string,real:boolean,compact:boolean,many:boolean){
 const figure=real?(s.equipment[id]?model(id,getDefinition(c.heroes,id).name,true):'<b>Нет оружия</b>'):face(c,id,true);
 const arrow=(step:number)=>btn(step<0?'‹':'›','switch:'+step,'turn',!many,'aria-label="'+(step<0?'Предыдущий герой':'Следующий герой')+'"');
 return '<section class="identity'+(compact?' compact':'')+'"><div class="scene">'+figure+'<div class="badges">'+identity(s,id)+'</div>'+arrow(-1)+arrow(1)+'<div class="view-actions">'+btn(real?'Портрет':'Игровой вид','view')+btn('Облик','go:wardrobe')+'</div></div>'+
 '<div class="summary"><div class="spread">'+role(id)+status(s,id)+'</div>'+xp(s,id)+'<div class="vital">'+v.vital(c,s,id)+'</div><small>'+esc(teamText[id]??v.passive(c,s,id))+'</small></div></section>';
}

