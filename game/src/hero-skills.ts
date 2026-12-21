import {getDefinition,type Content} from './content.js';
import type {SaveSnapshot as Save} from './progression.js';
import {rankLevels,skills,type Skill} from './growth.js';
import {rankCosts} from './rewards.js';
import {glyph,combos} from './battle-display.js';
import {symbols,type Sign} from './battle-status.js';
import {btn} from './ui-controls.js';
import {block,skillRow} from './hero-components.js';
import {example,preview,sources} from './hero-growth.js';
import * as v from './hero-values.js';

const badge=(id:Sign)=>'<span class="seal">'+glyph({id})+symbols[id][0]+'</span>';
const moves:Record<string,[string,string,string]>={
 ivan:['Две стрелы делят урон. Попадание ставит '+badge('mark'),'Одна стрела. Точное попадание расходует '+badge('mark'),'Веер из трёх стрел делит урон.'],
 yaga:['Два снаряда делят урон и накладывают '+badge('slow'),badge('circle')+' · четыре импульса через 0,5 с делят урон. Новый круг заменяет прежний.','Вихрь вокруг героини.'],
 vanguard:['Тяжёлая волна по сектору перед героем.',badge('shield')+' поглощает урон самому герою.','Удар вокруг героя с отталкиванием.'],
 warden:['Замах перед собой.','Лечение себе и удар по кругу.','Удар по широкому сектору.'],
 ranger:['Два снаряда делят урон.','Лечение себе и удар по кругу.','Веер из трёх снарядов делит урон.'],
 dobrynya:[badge('parry')+' · при защите от подходящего удара ответ вблизи ставит '+badge('mark'),'Выпад в одну цель расходует '+badge('mark'),'Три удара делят урон. Только последний контакт тяжёлый.'],
 vasilisa:[badge('ward')+' на каждого живого участника. На III первое поглощение может дать получателю '+badge('feast'),'Один снаряд ставит '+badge('mark'),badge('feast')+' · живому отряду +20% к следующему автопопаданию. Повторный дар не суммируется. Удар по сектору.']
};
const setters:Record<'mark'|'slow',string[]>={mark:['ivan','dobrynya','vasilisa'],slow:['yaga']};
function synergy(c:Content,s:Save,id:string){
 const named=(hero:string)=>getDefinition(c.heroes,hero).name;
 const rows:string[]=[];
 for(const sign of ['mark','slow'] as const){
  const starts=setters[sign].filter(h=>s.heroes[h]),ends=Object.keys(combos).filter(h=>s.heroes[h]&&combos[h]!.some(([tag])=>tag===sign));
  if(!starts.includes(id)&&!ends.includes(id))continue;
  const partners=(starts.includes(id)?ends:starts).filter(h=>h!==id);
  rows.push(badge(sign)+' · '+symbols[sign][1]+(sign==='slow'?' → '+badge('expose')+' · '+symbols.expose[1]+' в течение 3 с, у босса 1,5 с. Сама Скованность длится 3 с, с первым навыком Яги III — 3,5 с, на боссе 1,5 с.':'')+
   (starts.includes(id)&&ends.includes(id)?'<p>Самостоятельно · первый приём → второй по той же цели.</p>':'')+
   partners.map(h=>'<p>'+(s.checkpoint.squadIds.includes(h)?'В отряде':'В резерве')+' · '+named(h)+' · '+(starts.includes(id)?'завершает':'начинает')+' связку.</p>').join(''));
 }
 return rows.length?'<details><summary>Синергии</summary>'+rows.join('<hr>')+'<p>Нужно попасть по тому же врагу до окончания эффекта. Учитывайте дальность и преграды. Эффект не продлевается, на объектах связка не работает. Переключайте героя вручную.</p></details>':'';
}
export function abilities(c:Content,s:Save,id:string,key:Skill|'passive'){
 const t=s.growth!.book[id]!,row=skillRow(c,s,id,key);
 const guide=synergy(c,s,id)+'<details><summary>Как применять</summary>В Лесоречье коснитесь навыка для автовыбора цели или задайте направление прицелом. Промах тоже расходует заряд или запускает откат. Тренировка открывается у места уже выигранного боя, наград нет.</details>';
 if(key==='passive')return row+block('Особенность · '+v.stars(s,id),v.passive(c,s,id),btn(t.star===2?'Возвышен':'К возвышению','develop:star'))+guide;
 const rank=t.ranks[key],required=rankLevels[rank-1],cost=rankCosts[rank-1];
 const current=block('Сейчас · Лесоречье',v.skillText(c,s,id,key)+'<p>'+moves[id]![skills.indexOf(key)]+'</p><small>Урон за весь приём до защиты и эффектов цели. Попадание зависит от позиции.</small>');
 if(!required||!cost)return row+current+'Высший ранг'+guide;
 const low=s.heroes[id]!.level<required,lack=s.balances.supplies!<cost.supplies||s.balances.skill!<cost.skill;
 const future=low||lack?example(s,id,{ranks:{...t.ranks,[key]:rank+1}}):preview(c,s,{kind:'rank',skill:key,hero:id});
 return row+current+block('Следующий ранг · с ур. '+required,v.skillText(c,future,id,key)+'<small>Сравнение на текущем уровне</small><p>'+v.priceText(s,cost)+'</p>',
 btn(low?'Нужен уровень '+required:lack?'Не хватает ресурсов':'Повысить до '+v.numeral[rank+1],'rank:'+key,'primary',low||lack))+guide+sources(c,s);
}
