import {getDefinition,type Content} from './content.js';
import type {SaveSnapshot as Save} from './progression.js';
import {definition,type Slot} from './equipment.js';
import {starCost,styles,type Skill} from './growth.js';
import {thresholds,type Price} from './rewards.js';
import {itemProfile} from './party.js';
import * as r from './stats.js';

export const numeral=['','I','II','III','IV','V'];
export const materials={supplies:'Припасы',skill:'Знания',craft:'Материалы',teaching:'Опыт обучения'};
export const priceTextIncome=(price:Price)=>Object.entries(price).map(([k,n])=>materials[k as keyof Price]+' × '+n).join(' · ');
export const priceText=(s:Save,price:Price)=>Object.entries(price).map(([k,n])=>{
 const have=s.balances[k]!;
 return materials[k as keyof Price]+' × '+n+' ('+have+(have<n?' · не хватает '+(n-have):' → '+(have-n))+')';
}).join(' · ');
export const rarity=(id:string)=>starCost(id)===20?'Обычный':'Эпический';
export const stars=(s:Save,id:string)=>'★'.repeat(s.growth!.book[id]!.star);
export const styleName=(s:Save,id:string)=>['Без специализации',...styles[id]!][s.growth!.book[id]!.style]!;
export function progress(s:Save,id:string){
 const level=s.heroes[id]!.level,total=s.growth!.book[id]!.xp;
 const start=thresholds[level-1]!,end=thresholds[level]??start;
 return {level,total,local:total-start,span:end-start,remaining:end-total};
}
export function xpText(s:Save,id:string){
 const a=progress(s,id);
 return 'Ур. '+a.level+' · '+(a.span?a.local+' / '+a.span+' опыта':'предел уровня');
}
const pct=(n:number)=>Math.round(n*100)+'%';
const fmt=(n:number)=>Number(n.toFixed(2)).toLocaleString('ru');
export function vital(c:Content,s:Save,id:string,full=false){
 const hp='Здоровье '+r.heroMaxHp(c,s,id);
 if(!s.equipment[id])return hp+' · Без оружия';
 const w=r.autoWeapon(itemProfile(c,s,s.equipment[id]!).weapon,s,id),a=r.autoNumbers(c,s,id,w,true);
 return hp+' · Автоатака '+a.damage+(full?' / '+fmt(a.interval)+' с · дальность '+w.range+' ед. поля':'');
}
export function passive(c:Content,s:Save,id:string){
 const p=r.passiveFor(getDefinition(c.heroes,id),s);
 return (id==='ivan'?'Ускользающая стрела':id==='yaga'?'Хозяйка леса':p.name)+' · '+({
 vanguard:'входящий урон −'+pct(p.amount),ranger:'интервал автоатак −'+pct(p.amount),warden:'урон автоатак +'+pct(p.amount),
 ivan:'после уклонения от угрозы следующее попадание автоатакой +'+pct(r.focusFactor(s,id)-1),
 yaga:'урон по скованной цели +'+pct(r.slowFactor(s,id)-1),
 dobrynya:'после парирования следующий автоудар +'+pct(p.amount)+' в течение '+r.boostTicks(s,id)/60+' с',
 vasilisa:'после поглощения оберегом следующий автоснаряд +'+pct(p.amount)+' в течение '+r.boostTicks(s,id)/60+' с'
 } as Record<string,string>)[id];
}
export const trade:Record<string,string[]>={
 vanguard:['Прочнее щит, короче волна','Дальше волна, слабее щит'],
 warden:['Сильнее лечение, уже сектор','Шире сектор, слабее лечение'],
 ranger:['Дальше, но медленнее автоатаки','Быстрее, но ближе автоатаки'],
 ivan:['Чаще двойной выстрел, слабее прицельный','Сильнее прицельный, реже двойной'],
 yaga:['Больше круг, меньше урон','Меньше круг, больше урон'],
 dobrynya:['Меньше урона при парировании, слабее выпад','Сильнее выпад, больше урона при парировании'],
 vasilisa:['Дольше оберег, реже узор','Чаще узор, короче оберег']
};
const third:Record<string,string[]>={
 vanguard:['Дальше волна','Первое поглощение удара расширяет следующую волну'],
 warden:['Шире сектор','Лечение ниже половины ОЗ ускоряет Сокрушение'],
 ranger:['Быстрее восстановление','Дыхание снимает путы'],
 ivan:['Метка дольше','Расход Метки ускоряет двойной выстрел'],
 yaga:['Дольше Скованность обычной цели','Первый результативный импульс замедляет'],
 dobrynya:['Успешный ответ ускоряет выпад','Дальше выпад'],
 vasilisa:['Первое поглощение усиливает получателя','Дольше Метка','Дольше усиление пира']
};
export function skillText(c:Content,s:Save,id:string,key:Skill){
 const hero=getDefinition(c.heroes,id),k=r.resolveAbility(hero,s,key,true);
 const idx=key==='ability1'?0:key==='ability2'?1:2;
 const rank=s.growth!.book[id]!.ranks[key],ward=id==='vasilisa'&&!idx;
 const lines=[k.name+' '+numeral[rank]];
 if(id==='yaga'&&!idx)lines.push('Скованность '+(rank===3?'3,5':'3')+' с, босс 1,5 с');
 if(k.damage){
  lines.push('база '+Math.round(k.damage*r.ownedDamageScale(c,s,id)));
  if(s.equipment[id])lines.push('дальность '+fmt(r.skillReach(id,itemProfile(c,s,s.equipment[id]!).weapon,key,k,true)));
 }
 if(k.heal)lines.push('лечение '+k.heal);
 if(ward||id==='vanguard'&&idx===1){
  const q=r.shieldStats(s,id,ward);
  lines.push('щит '+q.hp+' на '+fmt(q.ticks/60)+' с');
 }
 if(key==='ultimate'){
  if(id==='yaga'||id==='vanguard'){
   lines.push((id==='yaga'?'прерывает атаку и оглушает на '+fmt(r.vortexTicks/60)+' с':'отталкивает до преграды')+' только обычных врагов вне защиты от контроля ('+fmt(r.controlLockTicks/60)+' с)');
  }else if(id==='ivan'||id==='ranger'){
   const weapon=s.equipment[id];
   lines.push(!weapon?'Для приёма нужно оружие':r.sequentialShot(key,itemProfile(c,s,weapon).weapon)?'три одиночные стрелы подряд делят урон':'веер из трёх снарядов делит урон');
  }
 }
 if(id==='dobrynya'&&!idx&&s.equipment[id]){
  const w=itemProfile(c,s,s.equipment[id]!).weapon;
  lines.push('ответ до '+w.range+' ед. без преграды · урон до защиты '+r.counterDamage(r.ownedDamageScale(c,s,id))+' · Метка '+fmt(r.markTicks(s,id)/60)+' с');
 }
 if(id==='dobrynya'&&!idx)lines.push(fmt(r.parryTicks(s,id)/60)+' с, проходит '+pct(r.parryFraction(s,id))+' урона');
 if(id==='yaga'&&idx===1)lines.push('радиус '+r.charmRadius(s,id));
 if(id==='warden'&&!idx)lines.push('сектор '+Math.round(Math.acos(r.sector(s,id,key,r.firstCone('blade'),false))*360/Math.PI)+'°');
 if(id==='vasilisa'&&idx===2)lines.push('усиление '+fmt(r.feastTicks(s,id)/60)+' с');
 if(id==='vasilisa'&&idx===1||id==='ivan'&&!idx)lines.push('Метка '+r.markTicks(s,id)/60+' с');
 if(key==='ultimate')lines.push('полный заряд · '+c.combat.ultimateMax);
 else if(k.cooldown)lines.push('откат '+fmt(k.cooldown)+' с');
 lines.push((rank===3?'III · ':'На III · ')+(third[id]?.[idx]??'Больше дальность'));
 return lines.join(' · ');
}
const properties:Record<string,string>={
 'padded-coat':'ОЗ +',chainmail:'Ближний урон −','rune-cloak':'Урон снарядов и волн −',
 'skill-knot':'Откат первого навыка −','sun-bead':'Заряд от автоатаки +','herbal-amulet':'Своё лечение +','carved-charm':'Время щита или оберега +',
 blade:'III и V · дальность удара',staff:'III и V · дальность снаряда',bow:'III и V · скорость стрелы',
 'heavy-blade':'Медленный удар. III и V · шире сектор','ward-mirror':'III и V · дальность автоатаки',
 mirror:'III и V · дальность узора','composite-bow':'III и V · дальность. V · автопопадание может пробить одну цель',
 'fire-staff':'III и V · крупнее снаряд. V · автопопадание может дать всплеск'
};
export function property(id:string,level=1){
 const info=properties[id]!;
 if(definition(id).slot!=='weapon')return info+pct(r.itemBonus(level));
 return (id==='ward-mirror'?'Усиливает ёмкость оберега':level===1?'Базовая автоатака':'Урон автоатаки +'+pct(r.weaponLevelMultiplier(level,true)-1))+' · '+info;
}
export function itemText(s:Save,key?:string){
 if(!key)return 'Пусто';
 const w=s.items[key]!;
 return definition(w.definitionId).name+' '+numeral[w.level]+' · №'+(Object.keys(s.items).indexOf(key)+1)+' · '+property(w.definitionId,w.level);
}

// Isolated illustration only. Resolve the grip for the prospective wearer, never
// the previous owner. The temporary ID cannot leave this display projection.
export function fitting(s:Save,id:string,item:string,level:number):Save{
 const slot=definition(item).slot,key='@illustration';
 const picked={...s,items:{...s.items,[key]:{definitionId:item,level}}};
 if(slot==='weapon')return {...picked,equipment:{...s.equipment,[id]:key}};
 return {...picked,growth:{...s.growth!,[slot]:{...s.growth![slot],[id]:key}}};
}
export function profile(c:Content,s:Save,id:string,slot:Slot){
 const lines=[vital(c,s,id,true)];
 if(slot==='armor')lines.push('Защита вблизи '+pct(r.protection(s,id,'melee'))+' · от снарядов и волн '+pct(r.protection(s,id,'shot')));
 if(slot==='accessory'){
  const hero=getDefinition(c.heroes,id),first=r.resolveAbility(hero,s,'ability1',true),second=r.resolveAbility(hero,s,'ability2',true);
  lines.push('Откат первого навыка '+fmt(first.cooldown)+' с · заряд от автоатаки × '+fmt(r.autoCharge(s,id)));
  if(second.heal)lines.push('Лечение до '+second.heal);
  else if(s.items[s.growth!.accessory[id]!]?.definitionId==='herbal-amulet')lines.push('Нет собственного лечения');
  if(id!=='vasilisa'&&id!=='vanguard'&&s.items[s.growth!.accessory[id]!]?.definitionId==='carved-charm')lines.push('Нет своего щита или оберега');
 }
 if(slot==='weapon'&&s.equipment[id]){
  const w=r.autoWeapon(itemProfile(c,s,s.equipment[id]!).weapon,s,id);
  if(w.projectile)lines.push('Скорость '+fmt(w.projectile.speed)+' ед./с · радиус '+w.projectile.radius);
  if(w.kind==='blade')lines.push('Сектор '+Math.round(Math.acos(r.autoCone(s,id))*360/Math.PI)+'°');
  if(id==='vasilisa')lines.push(skillText(c,s,id,'ability2'));
 }
 if(slot!=='armor'&&(id==='vasilisa'||id==='vanguard')){
  const q=r.shieldStats(s,id,id==='vasilisa');
  lines.push((id==='vasilisa'?'Оберег ':'Щит ')+q.hp+' на '+fmt(q.ticks/60)+' с');
 }
 return lines.join('<br>');
}
