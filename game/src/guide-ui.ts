import {guide,type Species} from './field-guide.js';
import {bestiaryData} from './bestiary-data.js';
import {creatureData} from './creature-data.js';
import type {SaveSnapshot} from './progression.js';
import './guide.css';

export function renderGuide(save:SaveSnapshot,sheet:string){
 const grid=document.getElementById('guide-grid')!,detail=document.getElementById('guide-detail')!;
 const ids=Object.keys(guide) as Species[];
 const records=save.guide??{};
 const count=Object.keys(records).length;
 document.getElementById('guide-count')!.textContent='Летопись встреч  ·  '+count+' из '+ids.length;
 grid.replaceChildren();
 function select(id:Species){
  for(const entry of grid.children)entry.setAttribute('aria-pressed',String(entry.id==='leaf-'+id));
  const [name,place,advice]=guide[id];
  const known=records[id]!==undefined;
  const title=document.createElement('h3'),where=document.createElement('small'),tip=document.createElement('p'),wins=document.createElement('strong');
  title.textContent=known?name:'Неизвестный след';
  where.textContent=place;
  tip.textContent=known?advice:'Встретьте существо в бою, чтобы узнать его повадки. Победы учитываются после успешного боя.';
  wins.textContent=known?'Побед над существом · '+records[id]:save.checkpoint.regionId==='lesorechye'?'Ищите следы на карте':'Карта → Лесоречье';
  detail.replaceChildren(where,title,tip,wins);
 }
 for(const [index,id] of ids.entries()){
  const entry=document.createElement('button'),art=document.createElement('span'),label=document.createElement('span');
  entry.id='leaf-'+id;
  entry.className='leaf'+(records[id]===undefined?' unseen':'');
  label.textContent=records[id]===undefined?'№ '+(index+1):guide[id][0];
  art.className='specimen';
  if(id==='dragon'){
   art.classList.add('serpent');
   if(records[id]!==undefined){
    const head=new Image();
    head.onload=()=>{art.style.backgroundImage='url("'+head.src+'")';art.classList.add('painted');};
    head.src=import.meta.env.BASE_URL+creatureData.assets.find(a=>a.key==='creature-heads-a')!.file;
   }
  }else{
   art.style.backgroundImage='url("'+sheet+'")';
   art.style.backgroundPositionX=((id==='volkolak'?7:Object.keys(bestiaryData).indexOf(id))*100/7)+'%';
  }
  entry.append(art,label);entry.onclick=()=>select(id);grid.append(entry);
 }
 select(ids.find(id=>records[id]!==undefined)??'upyr');
}
