import {getDefinition,type Content} from './content.js';
import type {SaveSnapshot} from './progression.js';
import {styles} from './growth.js';
import {practiceOptions,type Team} from './practice.js';

const select=(id:string)=>document.getElementById(id) as HTMLSelectElement;
export function setupPractice(content:Content,save:SaveSnapshot,site:string,preferred:string,team?:Team){
 const stage=select('practice-stage'),rows=document.getElementById('practice-team')!;
 stage.disabled=!!team;
 const options=practiceOptions(content,save,site);
 stage.replaceChildren(...options.map(e=>new Option(e.name,e.id)));
 if(options.some(e=>e.id===preferred))stage.value=preferred;
 rows.replaceChildren();
 const initial:Team=team??[save.checkpoint.activeHeroId,...save.checkpoint.squadIds.filter(id=>id!==save.checkpoint.activeHeroId)]
    .map(hero=>({hero,item:save.equipment[hero]!}));
 for(let i=0;i<content.combat.defaultSquadSize;i++){
  const row=document.createElement('div'),heroes=document.createElement('select'),items=document.createElement('select');
  heroes.setAttribute('aria-label',i?'Герой '+(i+1):'Первый в бою');
  items.setAttribute('aria-label','Оружие '+(i+1));
  if(i)heroes.add(new Option('Без героя',''));
  for(const [id,h] of Object.entries(save.heroes))heroes.add(new Option(getDefinition(content.heroes,id).name+' · ур. '+h.level,id));
  const style=document.createElement('select');style.setAttribute('aria-label','Временный стиль '+(i+1));
  const refresh=(item?:string)=>{
   style.replaceChildren();style.hidden=true;
   if(save.growth&&heroes.value&&save.heroes[heroes.value]!.level>=6){
    style.hidden=false;['Без специализации',...styles[heroes.value]!].forEach((label,i)=>style.add(new Option(label,String(i))));
    style.value=String(item&&initial[i]?.style!==undefined?initial[i].style:save.growth.book[heroes.value]!.style);
   }
   items.disabled=!heroes.value;items.replaceChildren();if(!heroes.value)return;
   const hero=getDefinition(content.heroes,heroes.value);
   for(const [key,owned] of Object.entries(save.items)){
    const w=content.weapons.find(it=>it.id===owned.definitionId);if(!w)continue;
    if(hero.weaponKinds.includes(w.kind))items.add(new Option(w.name+' · ур. '+owned.level+' (#'+(items.length+1)+')',key));
   }
   const key=item??save.equipment[hero.id];if(key)items.value=key;
  };
  if(initial[i])heroes.value=initial[i].hero;
  const note=document.createElement('small');
  const describe=()=>{note.textContent=heroes.value?heroes.selectedOptions[0]!.text+' — '+(items.selectedOptions[0]?.text??'Нужно оружие'):'';};
  heroes.onchange=()=>{refresh();describe();};items.onchange=describe;
  refresh(initial[i]?.item);describe();row.append(heroes,items,style,note);rows.append(row);
 }
 const goals=()=>refreshGoals(save);stage.onchange=goals;rows.onchange=goals;goals();
}
export function readPractice(){
 const team:Team=[];
 for(const row of document.querySelectorAll('#practice-team>div')){
  const [hero,item,style]=row.querySelectorAll('select');
  if(hero?.value)team.push({hero:hero.value,item:item!.value,...(style&&!style.hidden?{style:Number(style.value) as 0|1|2}:{})});
 }
 return {id:select('practice-stage').value,team};
}
const goals={dodge:'Уклонитесь от удара',parry:'Парируйте удар',absorb:'Поглотите урон',consume:'Израсходуйте Метку',break:'Вызовите Раскол'};
type Goal=keyof typeof goals;
export function refreshGoals(save:SaveSnapshot){
 const target=select('practice-goal'),current=target.value,{id,team}=readPractice();
 const has=(hero:string)=>team.some(h=>h.hero===hero);
 target.replaceChildren(new Option('Свободная тренировка',''));
 if(save.growth&&id==='q11-s1'){
  const add=(g:Goal)=>target.add(new Option(goals[g],g));
  add('dodge');
  if(has('dobrynya'))add('parry');
  if(has('vasilisa')||has('vanguard'))add('absorb');
  if(has('ivan')||has('dobrynya'))add('consume');
  if(has('yaga')&&(has('vanguard')||has('dobrynya')))add('break');
 }
 if(Array.from(target.options).some(o=>o.value===current))target.value=current;
}
import {resolutions} from './resolution.js';
import type {GameState} from './core.js';
const exercises=new WeakMap<GameState,Goal>();
export function setExercise(s:GameState,prior:GameState){
 const goal=prior.phase==='result'&&document.getElementById('practice-panel')!.hidden?exercises.get(prior):select('practice-goal').value as Goal;
 if(goal)exercises.set(s,goal);
}
export function exercise(s:GameState){
 const goal=exercises.get(s);
 return goal?' · '+goals[goal]+((resolutions(s).counts[goal]??0)>0?' ✓ выполнено':' · 0/1'):'';
}
