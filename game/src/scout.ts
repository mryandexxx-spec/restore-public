import {getDefinition,type Content,type EncounterDef} from './content.js';
import type {SaveSnapshot} from './progression.js';
import {CACHE,THICKET} from './thicket.js';

export function outingName(encounter:EncounterDef){
  return !encounter.activity?'Повтор':encounter.activity.site==='q11-s1'?'Дозор':'Охота';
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
  if(encounter.activity)return 'За победу · +'+supplies(encounter.activity.supplies);
  const reward=getDefinition(content.rewards,encounter.rewardId);
  const repeat=save.rewardedIds.includes(reward.id);
  const cache=encounter.arenaId===THICKET&&!save.rewardedIds.includes(CACHE)
    ?' Найдите тайник и победите · +'+supplies(getDefinition(content.rewards,CACHE).resources.supplies!)+' один раз.':'';
  const gift=reward.recruit?.hero==='vasilisa'?'Василиса с чудесным зеркальцем':
    reward.recruit?.hero==='dobrynya'?'Добрыня с клинком':
    reward.resources.supplies?'+'+supplies(reward.resources.supplies):encounter.id==='q11-s6'?'свободный перевал':'восстановление места';
  return (repeat?'Повтор без награды за бой.':'За первую победу · '+gift+'.')+cache;
}

export function scoutTactic(encounter:EncounterDef,team:readonly string[]){
  if(encounter.id==='q11-s1'&&team.includes('yaga')&&team.includes('vanguard'))
    return encounter.threat+' Замедлите врага Ягой и ударьте волной Стража, чтобы открыть его для отряда.';
  if(encounter.id==='q11-s6')
    return encounter.threat+' Вблизи зацепите две головы одним взмахом. Издали шагните поперёк огненного шара, затем стреляйте.';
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
  const earned=[supplies(amount)+(found?' из тайника':'')];
  for(const id of Object.keys(after.heroes)){
    if(before.heroes[id])continue;
    const item=after.items[after.equipment[id]!]!;
    earned.push(getDefinition(content.heroes,id).name+' и '+getDefinition(content.weapons,item.definitionId).name);
  }
  return 'Получено сейчас · '+earned.join(' · ')+energy;
}
