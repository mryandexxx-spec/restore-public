import {storyLine,scenes,nearPoint,observations,roadReport,testimony} from './story.js';
import {nearby,type GameState} from './core.js';
import type {SaveSnapshot} from './progression.js';
import {encounterUnlocked} from './content.js';
const el=(id:string)=>document.getElementById(id)!;
export function nearScene(s:GameState){
 const site=s.phase==='world'?nearby(s):null;return site&&scenes[site.id]?site:undefined;
}
export function conversation(s:GameState){
 if(s.phase!=='world')return;
 const find=nearPoint(s.player,s.regionId);
 if(find)return {key:find,label:observations[find].name+' · Осмотреть',record:true};
 const e=nearScene(s);if(!e)return;
 const scene=scenes[e.id],done=s.progress.restoredIds.includes(e.restorationId);
 const speaker=done&&e.id==='q11-s6'?'Степан':undefined;
 const look=!speaker&&['q11-s3','q11-s4','q11-s6'].includes(e.id);
 return {key:e.id,label:speaker??scene.npc.split(' · ')[0],record:scene.local,look};
}
import {availableActivities} from './activities.js';
export function storyPage(s:GameState,save:SaveSnapshot,topic:string){
 const e=nearScene(s),scene=e&&scenes[e.id],done=save.restoredIds;
 const panel=el('story-body'),title=el('story-title');
 const talk=conversation(s);
 if(topic==='talk'&&talk){
  if(observations[talk.key]){
   title.textContent=observations[talk.key].name;panel.textContent=testimony(talk.key,done);return;
  }
  if(scene&&e){
   const won=done.includes(e.restorationId),end=done.includes('q11-r6');
   const party=save.checkpoint.squadIds;
   const story=won&&e.id==='q11-s3'?'По расчищенной дороге идут телеги.'+(party.includes('dobrynya')?' Добрыня прислушивается. «Теперь тут только ветер свистит».':''):
    won&&e.id==='q11-s4'?'Под аркой тянутся свежие следы.'+(party.includes('vasilisa')?' Василиса кивает. «Тропа больше не петляет».':''):
    storyLine(e.id,won,done,party);
   const answer=e.id==='workshop'&&end?'Через перевал. Теперь дорога открыта, пленники вернулись.':
     e.id==='crossing'&&won?(done.includes('old-forge')?'За мостом снова работает кузня Тихона.':'Перейдите по мосту к угасшей кузне Тихона.'):
     won&&e.id!=='q11-s6'&&e.id.startsWith('q11')?roadReport(done):scene.answer;
   const reply=won&&['q11-s1','q11-s3','q11-s4'].includes(e.id)?roadReport(done):end&&e.id==='crossing'?'Марфа улыбается. «Из Лесоречья пришла весть. Люди живы!»':'';
   title.textContent=talk.label;
   panel.innerHTML=`<p>${won&&e.id==='q11-s1'?'Федот встречает вернувшихся жителей.':story}</p><p>${reply}</p>`+
     (e.id==='q11-s6'&&!won?'':`<details><summary>${scene.question}</summary><p>${answer}</p></details>`);
   return;
  }
 }
 title.textContent='Журнал';
 const story:string[]=[],local:string[]=[],chronicle:string[]=[];
 for(const a of s.content.encounters){
   const scene=scenes[a.id];if(!scene)continue;
   const won=done.includes(a.restorationId),here=a.regionId===s.regionId;
   const seen=won||save.discoveries?.includes(a.id)||nearScene(s)?.id===a.id||save.discoveries?.includes('ford');
   if(won)chronicle.push(`<p><b>${a.name}</b> · ${storyLine(a.id,true,done,save.checkpoint.squadIds)}</p>`);
   if(!here||scene.local&&!seen||!encounterUnlocked(a,done))continue;
   const tasks=availableActivities(s.content,save,a.id);
   if(tasks.length)local.push(`<article><b>${a.name} · на выбор</b><p>${tasks.map(t=>t.name).join(' или ')}</p><button class="secondary" data-route="${scene.place}">Показать на карте</button></article>`);
   const entry=`<article><b>${a.name}${won?' ✓':''}</b><p>${won?'Место освобождено. Исследование и тренировка доступны.':storyLine(a.id,false,done)}</p><button class="secondary" data-route="${scene.place}">Показать на карте</button></article>`;
   (scene.local?local:story).push(entry);
 }
 for(const id of save.discoveries??[])if(observations[id])chronicle.push(`<p><b>${observations[id].name}</b> · ${testimony(id,done)}</p>`);
 const lead=done.includes('q11-r1')?roadReport(done):s.regionId==='borderland'?'Разрыв отрезал долину. За рекой зовут на помощь. В Лесоречье можно отправиться с карты.':'Пропал обоз у перевала. Федот ждёт помощи у ворот Околицы.';
 panel.innerHTML=`<h3>Тайна Великого Разрыва</h3><b>Вернуть путь и голос земли</b><p>${lead}</p>
 <details open><summary>Сюжет</summary>${story.join('')}</details>
 <details><summary>Местные истории</summary>${local.join('')||'Осматривайте места и говорите с путниками.'}</details>
 <details><summary>Летопись</summary>${chronicle.join('')||'Здесь останутся свидетельства о вашем пути.'}</details>`;
}
