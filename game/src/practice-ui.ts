import {getDefinition,type Content} from './content.js';
import type {SaveSnapshot} from './progression.js';
import {practiceOptions,type Team} from './practice.js';

const select=(id:string)=>document.getElementById(id) as HTMLSelectElement;
export function setupPractice(content:Content,save:SaveSnapshot,site:string,preferred:string,team?:Team){
 const stage=select('practice-stage'),rows=document.getElementById('practice-team')!;
 stage.disabled=!!team;
 const options=practiceOptions(content,save,site);
 stage.replaceChildren(...options.map(e=>new Option(e.name,e.id)));
 if(options.some(e=>e.id===preferred))stage.value=preferred;
 rows.replaceChildren();
 const initial=team??[save.checkpoint.activeHeroId,...save.checkpoint.squadIds.filter(id=>id!==save.checkpoint.activeHeroId)]
    .map(hero=>({hero,item:save.equipment[hero]!}));
 for(let i=0;i<content.combat.defaultSquadSize;i++){
  const row=document.createElement('div'),heroes=document.createElement('select'),items=document.createElement('select');
  heroes.setAttribute('aria-label',i?'Герой '+(i+1):'Первый в бою');
  items.setAttribute('aria-label','Оружие '+(i+1));
  if(i)heroes.add(new Option('Без героя',''));
  for(const [id,h] of Object.entries(save.heroes))heroes.add(new Option(getDefinition(content.heroes,id).name+' · ур. '+h.level,id));
  const refresh=(item?:string)=>{
   items.disabled=!heroes.value;items.replaceChildren();if(!heroes.value)return;
   const hero=getDefinition(content.heroes,heroes.value);
   for(const [key,owned] of Object.entries(save.items)){
    const w=getDefinition(content.weapons,owned.definitionId);
    if(hero.weaponKinds.includes(w.kind))items.add(new Option(w.name+' · ур. '+owned.level+' (#'+(items.length+1)+')',key));
   }
   const key=item??save.equipment[hero.id];if(key)items.value=key;
  };
  if(initial[i])heroes.value=initial[i].hero;
  const note=document.createElement('small');
  const describe=()=>{note.textContent=heroes.value?heroes.selectedOptions[0]!.text+' — '+(items.selectedOptions[0]?.text??'Нужно оружие'):'';};
  heroes.onchange=()=>{refresh();describe();};items.onchange=describe;
  refresh(initial[i]?.item);describe();row.append(heroes,items,note);rows.append(row);
 }
}
export function readPractice(){
 const team:Team=[];
 for(const row of document.querySelectorAll('#practice-team>div')){
  const [hero,item]=row.querySelectorAll('select');
  if(hero?.value)team.push({hero:hero.value,item:item!.value});
 }
 return {id:select('practice-stage').value,team};
}
