import {getDefinition,type Content} from './content.js';
import type {SaveSnapshot as Save} from './progression.js';
import {pending,slots} from './growth.js';
import {gearCosts,type Price} from './rewards.js';
import {craftQuote,forgeOpen,recipes,definition,type Slot} from './equipment.js';
import {btn} from './ui-controls.js';
import {block,equipmentRow,mark,tab} from './hero-components.js';
import {sources} from './hero-growth.js';
import * as v from './hero-values.js';

export type GearPage='wear'|'improve'|'craft';
const service='Откройте мастерскую, Околицу или Двор.';
const affordable=(s:Save,p:Price)=>Object.entries(p).every(([k,n])=>s.balances[k]!>=n);

export function gear(c:Content,s:Save,id:string,slot:Slot,mode:GearPage,free:boolean){
 const open=forgeOpen(s.restoredIds),map=slots(s,slot),worn=map[id],party=s.checkpoint.squadIds;
 const match=(key:string)=>definition(key).slot===slot&&(slot!=='weapon'||getDefinition(c.heroes,id).weaponKinds.includes(getDefinition(c.weapons,key).kind));
 const owner=(key:string)=>Object.keys(map).find(h=>map[h]===key);
 const named=(hero:string)=>getDefinition(c.heroes,hero).name;
 const items=Object.keys(s.items).filter(k=>match(s.items[k]!.definitionId));
 const header=equipmentRow(s,id,slot)+'<div class="row sections">'+tab('Сменить','manage:wear',mode==='wear')+tab('Улучшить','manage:improve',mode==='improve')+tab('Изготовить','manage:craft',mode==='craft')+'</div>';
 const links=(pending(s).some(p=>!p.fragments&&p.options.some(match))?btn('К наградам на выбор','go:claims'):'')+sources(c,s);
 const compare=(key:string,rank:number,hero=id)=>{
  const next=v.fitting(s,hero,key,rank);
  return '<details><summary>Сравнить · '+named(hero)+'</summary>'+block('Сейчас',v.profile(c,s,hero,slot))+block('Примерка · '+v.numeral[rank],v.profile(c,next,hero,slot))+'</details>';
 };
 const ladder=(key:string,level:number,hero=id)=>'<details><summary>Ранги I–V</summary>'+v.numeral.slice(1).map((label,i)=>{
  const q=gearCosts[i];
  return '<p><b>'+label+(i+1===level?' · сейчас':'')+'</b> · '+v.property(key,i+1)+'<br>'+v.profile(c,v.fitting(s,hero,key,i+1),hero,slot)+(q?'<br>Дальше · '+v.priceTextIncome(q):' · Предел')+'</p>';
 }).join('')+'</details>';
 if(mode==='craft')return header+'<p>Новый экземпляр I останется в запасе.</p>'+recipes.filter(r=>match(r.id)).map(r=>{
  const q=craftQuote(r.id,s.restoredIds);
  const gate=q.unlocked?'':q.unlock==='either'?'Освободите одну из двух ветвей.':q.unlock==='q11-r3'?'Освободите Лесную засеку.':'Освободите Заклятую чащу.';
  return block(mark(r.id)+r.name+' I',v.property(r.id)+'<p>В наличии · '+items.filter(k=>s.items[k]!.definitionId===r.id).length+'</p>'+
   compare(r.id,1)+ladder(r.id,0)+'<p>'+v.priceText(s,q.cost)+'</p>'+(open?'':service)+' '+gate,
   btn('Изготовить','craft:'+r.id,'primary',!q.available||!affordable(s,q.cost)));
 }).join('')+links;
 const ordered=items.sort((a,b)=>Number(b===worn)-Number(a===worn)||Number(!!owner(a))-Number(!!owner(b)));
 const rows=ordered.filter(key=>(!free||!owner(key))&&(mode==='improve'||key!==worn));
 const heading=mode==='wear'?block('На герое',v.itemText(s,worn)+'<p>'+v.profile(c,s,id,slot)+'</p>',
  !worn?'':slot==='weapon'&&party.includes(id)?'Оружие участника можно только заменить.':btn('Снять','off')):'<p>Тот же экземпляр сохранит владельца.</p>';
 return header+heading+'<div class="row">'+tab('Все подходящие · '+ordered.length,'stock:all',!free)+tab('Свободные','stock:free',free)+'</div>'+
 (rows.map(key=>{
  const user=owner(key),item=s.items[key]!,label=mark(item.definitionId)+(user?'Владелец · '+named(user):'В запасе');
  if(mode==='wear'){
   const blocked=!!user&&slot==='weapon'&&party.includes(user);
   return block(label,v.itemText(s,key)+compare(item.definitionId,item.level)+(blocked?'Сначала замените оружие владельца.':''),
    btn(user?'Передать':'Надеть','pick:'+key,'secondary',blocked));
  }
  const q=gearCosts[item.level-1];
  return block(label,v.itemText(s,key)+ladder(item.definitionId,item.level,user)+
   (q?compare(item.definitionId,item.level+1,user)+'<p>'+v.priceText(s,q)+'</p>'+(open?'':service):' · Высший ранг'),
   q?btn('Улучшить до '+v.numeral[item.level+1],'improve:'+key,'primary',!open||!affordable(s,q),'id="upgrade-'+key+'"'):'');
 }).join('')||'<p>Подходящих предметов для этого действия нет. Проверьте рецепты.</p>')+links;
}
