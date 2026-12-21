import type {Content} from './content.js';
import {type SaveSnapshot as Save,applyAction,CHAPTER_LEDGER} from './progression.js';
import {availableActivities} from './activities.js';
import {pending,starCost,styleLevel,rankLevels,skills,type Training,type Develop} from './growth.js';
import {awardQuote,thresholds} from './rewards.js';
import {btn} from './ui-controls.js';
import {block,xp,tab} from './hero-components.js';
import * as v from './hero-values.js';

export function preview(c:Content,s:Save,change:Develop){
 return applyAction(s,{type:'develop',change},c,CHAPTER_LEDGER).save;
}
// A read-only illustration is never passed to the store or used for eligibility.
export function example(s:Save,id:string,change:Partial<Training>):Save{
 const g=s.growth!;
 return {...s,growth:{...g,book:{...g.book,[id]:{...g.book[id]!,...change}}}};
}
export function sources(c:Content,s:Save,fragments=false){
 const rows:string[]=[];
 for(const site of new Set(c.encounters.flatMap(e=>e.activity?[e.activity.site]:[]))){
  for(const e of availableActivities(c,s,site)){
   const a=awardQuote(e,s.rewardedIds);
   if(a)rows.push(e.name+' · '+(fragments?'фрагменты выбранному герою × '+a.fragments:v.priceTextIncome(a.resources)));
  }
 }
 const claims=pending(s).filter(r=>r.fragments);
 return '<details><summary>Где получить</summary><p>'+(fragments?'Выберите героя для уже заслуженной награды.':'Победы дают опыт участникам. Общий опыт обучения можно передать любому герою. Сверьте награду в разведке.')+'</p>'+
 (fragments&&claims.length?btn('Выбрать героя · '+claims.map(r=>'+'+r.fragments).join(', '),'go:claims'):'')+
 (rows.length?'<p>Подойдите к освобождённому месту и откройте разведку.</p>'+rows.join('<br>'):'')+'<p>В тренировке нет наград.</p></details>';
}
export function teaching(c:Content,s:Save,id:string,amount:number){
 const a=v.progress(s,id),available=s.balances.teaching!,max=Math.min(available,thresholds.at(-1)!-a.total);
 if(amount===0)return 'Опыт останется в запасе.';
 if(!Number.isInteger(amount)||amount<0||amount>max)return 'Выберите целое число от 0 до '+max;
 const next=preview(c,s,{kind:'teach',hero:id,amount}),b=v.progress(next,id);
 const unlocked=rankLevels.map((n,i)=>a.level<n&&b.level>=n?'Доступно повышение до ранга '+v.numeral[i+2]:'').filter(Boolean);
 if(a.level<styleLevel&&b.level>=styleLevel)unlocked.push('Доступна специализация');
 return xp(next,id)+'<strong>'+(a.level===b.level?'Уровень не изменится':'Уровень '+a.level+' → '+b.level)+'</strong>'+
 (b.remaining?' · до следующего '+b.remaining:' · предел')+'<p>Общий запас '+available+' → '+next.balances.teaching+'</p>'+
 (a.level===b.level?'Характеристики сохранятся.':v.vital(c,s,id)+' → '+v.vital(c,next,id)+'<br>'+unlocked.join('<br>'));
}
export function stylesText(c:Content,s:Save,id:string){
 return v.vital(c,s,id,true)+'<br>'+skills.slice(0,2).map(key=>v.skillText(c,s,id,key)).join('<br>');
}
export function growth(c:Content,s:Save,id:string,section:string,requested?:number){
 const t=s.growth!.book[id]!,a=v.progress(s,id);
 const nav='<div class="row sections">'+['Уровень','Возвышение','Стиль'].map((l,i)=>tab(l,'develop:'+['level','star','style'][i],section===['level','star','style'][i])).join('')+'</div>';
 if(section==='level'){
  const available=s.balances.teaching!,max=Math.min(available,thresholds.at(-1)!-a.total);
  const n=Math.min(max,requested??a.remaining);
  return nav+block('Обучение',v.xpText(s,id)+' · всего '+a.total+'<br>В общем запасе '+available,
   !a.span?'Достигнут предел уровня':!max?'Нет опыта обучения':
   '<div class="row amount">'+btn('−','amount:-1','secondary',n<=0,'aria-label="Уменьшить опыт"')+
   '<input id="teach" aria-label="Точное количество опыта" inputmode="numeric" type="number" step="1" min="0" max="'+max+'" value="'+n+'">'+
   btn('+','amount:1','secondary',n>=max,'aria-label="Увеличить опыт"')+'</div>'+
   '<div id="projection" aria-live="polite">'+teaching(c,s,id,n)+'</div>'+btn('Обучить · '+n,'teach','primary',!n))+(a.span?sources(c,s):'');
 }
 if(section==='star'){
  const cost=starCost(id),enough=t.fragments>=cost;
  const now=block('Сейчас · '+v.stars(s,id),v.passive(c,s,id)+'<p>Личные фрагменты · '+t.fragments+(t.star===2?'':' / '+cost)+'</p>');
  if(t.star===2)return nav+now+'Высшая звезда главы. Оставшиеся фрагменты сохраняются.';
  const after=enough?preview(c,s,{kind:'star',hero:id}):example(s,id,{star:2});
  return nav+now+block('После возвышения · ★★',v.passive(c,after,id)+'<progress class="bar" aria-label="Фрагменты" max="'+cost+'" value="'+t.fragments+'"></progress>'+
   (enough?'Останется '+after.growth!.book[id]!.fragments:'Не хватает '+(cost-t.fragments)),btn('Возвысить · '+cost,'star','primary',!enough))+sources(c,s,true);
 }
 const locked=a.level<styleLevel;
 return nav+block('Специализация',locked?'Сравнение на текущем уровне. Выбрать можно с ур. '+styleLevel+'.':'Смена и возврат бесплатны. Действует один стиль.')+
  [0,1,2].map(n=>{
   const style=n as 0|1|2;
   const current=style===t.style;
   const after=current?s:locked?example(s,id,{style}):preview(c,s,{kind:'style',hero:id,style});
   return block(v.styleName(after,id)+(current?' ✓':''),(n?v.trade[id]![n-1]:'Исходные характеристики')+
    '<p>'+stylesText(c,after,id)+'</p>',btn(current?'Выбрано':locked?'С уровня '+styleLevel:'Выбрать','style:'+style,'secondary',current||locked));
  }).join('');
}

