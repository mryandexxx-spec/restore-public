import {getDefinition,type Content,type EncounterDef} from './content.js';
import type {SaveSnapshot} from './progression.js';
import {pending,gearGift} from './growth.js';
import {definition,forgeOpen} from './equipment.js';
import {CACHE,THICKET} from './thicket.js';

export function outingName(encounter:EncounterDef){
  return !encounter.activity?'Исследовать повторно':encounter.activity.site==='q11-s1'?'Дозор':'Охота';
}

export function battleWait(readyAt:number,now:number){
  const seconds=Math.max(0,Math.ceil((readyAt-now)/1000));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

function supplies(amount:number){
  const last=amount%10;
  return amount+' '+(amount%100>=11&&amount%100<=14?'припасов':last===1?'припас':last>=2&&last<=4?'припаса':'припасов');
}

export function scoutReward(content:Content,save:SaveSnapshot,encounter:EncounterDef){
  if(save.growth)return chapterPreview(content,save,encounter);
  if(encounter.activity)return 'За победу · +'+supplies(encounter.activity.supplies);
  const reward=getDefinition(content.rewards,encounter.rewardId);
  const repeat=save.rewardedIds.includes(reward.id);
  const cache=encounter.arenaId===THICKET&&!save.rewardedIds.includes(CACHE)
    ?' Найдите тайник и победите · +'+supplies(cacheSupplies(content,save.growth?RULE_VERSION:2))+' один раз.':'';
  const gift=reward.recruit?.hero==='vasilisa'?'Василиса с чудесным зеркальцем':
    reward.recruit?.hero==='dobrynya'?'Добрыня с клинком':
    reward.resources.supplies?'+'+supplies(reward.resources.supplies):encounter.id==='q11-s6'?'свободный перевал':'восстановление места';
  return (repeat?'Повтор без награды за бой.':'За первую победу · '+gift+'.')+cache;
}

export function scoutTactic(encounter:EncounterDef,team:readonly string[]){
  if(encounter.id==='q11-s1'&&team.includes('yaga')&&team.includes('vanguard'))
    return encounter.threat+' Замедлите врага Ягой и ударьте волной Стража, чтобы открыть его для отряда.';
  if(encounter.id==='q11-s6')
    return encounter.threat+' Вблизи зацепите две головы одним взмахом. Стрелкам стоит сначала выбрать голову «Выпад». От огненного шара уходите поперёк.';
  if(encounter.id==='hunt-trail'&&!team.includes('dobrynya'))
    return 'Уходите вбок от броска волколака. Зайдите за спину Лиха при замахе.';
  return encounter.threat;
}

// Use the acknowledged settlement, including the original rates of a
// resumed attempt. Never infer a payout from the next outing's preview.
export function receiptText(content:Content,before:SaveSnapshot,after:SaveSnapshot){
  const attempt=after.attemptLedger?.[before.session!.id];
  const spent=attempt?.status==='settled'?attempt.spent:undefined;
  const energy=spent===undefined?'':' · Потрачено энергии '+spent+
    (spent<attempt!.cost?' (возвращено '+(attempt!.cost-spent)+')':'');
  const found=after.rewardedIds.includes(CACHE)&&!before.rewardedIds.includes(CACHE);
  const amount=(after.balances.supplies??0)-(before.balances.supplies??0);
  const earned=[supplies(amount)+(found?(before.growth?' (включая тайник)':' из тайника'):'')];
  if(before.growth&&after.growth){
    for(const [key,label] of Object.entries({teaching:'обучение',skill:'знания',craft:'материалы'})){
      const n=after.balances[key]!-before.balances[key]!;
      if(n)earned.push(label+' +'+n);
    }
    for(const [id,h] of Object.entries(before.growth.book)){
      const next=after.growth.book[id]!,from=before.heroes[id]!.level,to=after.heroes[id]!.level;
      const name=getDefinition(content.heroes,id).name;
      if(next.xp>h.xp)earned.push(name+' +'+(next.xp-h.xp)+' опыта'+(to>from?' (ур. '+from+' → '+to+')':''));
      if(next.fragments>h.fragments)earned.push(name+' +'+(next.fragments-h.fragments)+' фрагм.');
    }
    for(const [key,item] of Object.entries(after.items))if(!before.items[key]&&key.startsWith('gift-'))earned.push(definition(item.definitionId).name+' I');
    const owed=pending(after).length-pending(before).length;
    if(owed)earned.push('Осталось выбрать новых наград · '+owed);
  }else if(!before.growth&&after.growth)earned.push('Старый бой завершён. Учтён перенос развития и прошлых наград.');
  for(const id of Object.keys(after.heroes)){
    if(before.heroes[id])continue;
    const item=after.items[after.equipment[id]!]!;
    earned.push(getDefinition(content.heroes,id).name+' и '+getDefinition(content.weapons,item.definitionId).name);
  }
  return 'Получено сейчас · '+earned.join(' · ')+energy;
}
import {awardQuote,cacheSupplies,RULE_VERSION,thresholds} from './rewards.js';
import {rights} from './growth.js';
export function chapterPreview(content:Content,save:SaveSnapshot,e:EncounterDef){
 const grant=awardQuote(e,save.rewardedIds);
 const cache=e.arenaId===THICKET&&!save.rewardedIds.includes(CACHE)?' Под корнями есть тайник. Найдите его и победите · +'+supplies(cacheSupplies(content,save.growth?RULE_VERSION:2))+' один раз.':'';
 if(!grant)return 'Повтор без награды за бой и без опыта. Можно исследовать место и пополнить Книгу существ.'+cache;
 const r=grant.resources;
 const lines=[(e.activity?'За победу':'За первую победу')+' · +'+supplies(r.supplies),'обучение +'+r.teaching,'знания +'+r.skill,'материалы +'+r.craft];
 const team=save.checkpoint.squadIds,cap=thresholds.at(-1)!;
 const personal=team.map(id=>Math.min(grant.xp,cap-save.growth!.book[id]!.xp));
 lines.push(personal.every(x=>x===grant.xp)?'каждому в отряде +'+grant.xp+' опыта':team.map((id,i)=>getDefinition(content.heroes,id).name+' +'+personal[i]+' опыта').join(', '));
 if(grant.fragments)lines.push(grant.fragments+' фрагм. '+(e.activity?'выбранному герою':'на выбор после боя'));
 const recruit=getDefinition(content.rewards,e.rewardId).recruit;
 if(!e.activity&&recruit)lines.push(getDefinition(content.heroes,recruit.hero).name+' · ур. 4 с оружием');
 if(!e.activity){
  const before=rights(save),possible=rights({...save,rewardedIds:[...save.rewardedIds,e.rewardId]});
  for(const entry of possible)if(!entry.fragments&&!before.some(r=>r.key===entry.key))
   lines.push((entry.key==='first-wing'?'аксессуар':e.id==='q11-s6'?'предмет':'оружие')+' на выбор');
  const gift=gearGift(e.rewardId);
  if(gift)lines.push(definition(gift).name+' I');
 }
 return lines.join(' · ')+'.'+cache;
}
export function readyAdvice(save:SaveSnapshot,e:EncounterDef){
 if(!save.growth||e.activity||save.rewardedIds.includes(e.rewardId))return '';
 const ids=save.checkpoint.squadIds,tips=[];
 if(e.id==='q11-s6'&&ids.some(id=>save.heroes[id]!.level<5))tips.push('У логова пригодится уровень 5–6.');
 if(forgeOpen(save.restoredIds)&&Object.keys(save.items).some(id=>definition(save.items[id]!.definitionId).slot==='armor')&&!ids.some(id=>save.growth!.armor[id]))tips.push('В запасе есть защита.');
 return tips.length?' По желанию · '+tips.join(' '):'';
}
