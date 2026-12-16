import {THICKET,SEAL,CACHE} from './thicket.js';
import type {GameState} from './core.js';
import {getZone} from './core.js';
import {WORLD_MAP,pathPoints,type PlayableMap} from './graybox-layout.js';
import {stateMap} from './graybox-art.js';
import {chapterGuide,navigationPath,worldDestination} from './map-navigation.js';
import {project} from './projection.js';
const symbols:Record<string,string>={village:'M2 10L10 3L18 10V18H2Z',outskirts:'M4 19V2L17 6L4 10',bath:'M5 3Q9 6 5 9 M12 3Q16 6 12 9 M2 12H18L14 17H6Z',barricade:'M3 3L17 17M3 17L17 3M5 11L9 15M11 15L15 11',thicket:'M10 1L3 15H17ZM10 15V20',yard:'M5 18L12 8M7 3L10 1L18 9L15 12Z',lair:'M2 5L6 10L10 2L14 10L18 5L16 17H4Z',secret:'M2 7H18V17H2ZM2 10H18',ruins:'M3 18V4H17V18M7 18V8H13V18',source:'M10 2Q25 18 10 18Q-5 18 10 2Z'};
function symbol(id:string){
  return symbols[id]?'<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+symbols[id]+'"/></svg> ':'';
}
export class MapUI {
 private lastRestored?:readonly string[];
 private worldGuide=chapterGuide([]);
 target='';private signature='';private path:Array<{x:number;y:number}>=[];private routeSignature='';
 constructor(private canvas:HTMLElement,private list:HTMLElement,private hint:HTMLElement,private compass:HTMLElement){
  list.addEventListener('click',event=>{const target=(event.target as Element).closest<HTMLElement>('[data-place]');if(target){this.target=target.dataset.place!;this.signature='';}});
 }
 private route(state:GameState,map:PlayableMap){
  const place=map.places.find(p=>p.id===this.target)??(map===WORLD_MAP?worldDestination(state.content,state.progress.restoredIds):map.places.at(-1)!);
  const signature=[map.id,place.id,Math.floor(state.player.x/80),Math.floor(state.player.y/80),state.progress.restoredIds.join(),(state.visitedPlaces??[]).join()].join('|');
  if(signature!==this.routeSignature){this.routeSignature=signature;this.path=navigationPath(map,getZone(state).walls,state.player,place);}
  return place;
 }
 update(state:GameState,visible:boolean):void {
  const map=stateMap(state);this.compass.hidden=!map||!['world','arena'].includes(state.phase);if(!map){
   if(state.phase==='world'&&state.regionId==='borderland'&&state.progress.restoredIds.includes('old-forge')){
    this.compass.hidden=false;
    this.compass.classList.add('travel-link');
    this.compass.textContent='Отправьтесь в Лесоречье · Карта';
   }
   if(visible&&this.signature!=='intro-'+state.phase){
    this.list.replaceChildren();delete this.list.dataset.signature;
    const journey=chapterGuide(state.progress.restoredIds);
    this.hint.textContent=state.phase==='world'?
     (journey.cleared.size?journey.summary:'Через лес лежит путь к логову Горыныча. Начните с Околицы.')+
     ' Чтобы вернуться в долину, откройте карту в поселении.':
     'Завершите бой или отступите, чтобы путешествовать.';
    this.canvas.textContent=state.phase==='world'?'Лесоречье':'Бой на арене';
    this.canvas.classList.add('map-intro');
    this.signature='intro-'+state.phase;
   }
   return;
  }
  this.compass.classList.remove('travel-link');
  const world=map===WORLD_MAP;
  if(world&&this.lastRestored!==state.progress.restoredIds){
   this.lastRestored=state.progress.restoredIds;
   this.worldGuide=chapterGuide(this.lastRestored);
  }
  const guide=world?this.worldGuide:null;
  const place=this.route(state,map),near=Math.hypot(state.player.x-place.x,state.player.y-place.y)<190,waypoint=this.path[0],p=project(state.player.x,state.player.y),q=waypoint?project(waypoint.x,waypoint.y):p;
  const angle=Math.atan2(q.y-p.y,q.x-p.x);this.compass.style.setProperty('--bearing',angle+'rad');
  this.compass.textContent=near?place.name+' · '+(guide?.hints[place.id]??place.hint):this.path.length?place.name+' · Карта: выбрать путь':guide?.next??'Путь пока закрыт';
  const production=state.content.encounters.find(e=>e.id===state.encounterId)?.arenaId===THICKET;
  const opened=state.enemies.some(e=>e.definitionId===SEAL&&!e.hp);
  const known=state.progress.rewardedIds.includes(CACHE);
  const visited=(id:string)=>state.visitedPlaces?.includes(id)??false;
  const hints:Record<string,string>=production?{
    secret:known?'Припас уже получен.':'После победы получите 1 припас.',
    ruins:opened?'Эхо источника отключено.':'Разбейте печать, чтобы убрать эхо.',
    hut:visited('hut')?'Засов к гребню открыт. Севернее видны следы.':'У избы можно открыть путь к гребню.',
    glade:visited('glade')?'Открыт путь к избе. На юге — печать.':'На поляне можно открыть путь к избе.',
    source:opened?'Уходите из круга.':'За первым ударом следует эхо.'
  }:guide?.hints??{};
  if(production){
    const here=map.places.find(a=>Math.hypot(a.x-state.player.x,a.y-state.player.y)<170);
    if(here&&hints[here.id])this.compass.textContent=here.name+' · '+hints[here.id];
    else if(!near)this.compass.textContent=place.name;
    if(state.enemies.some(e=>e.telegraph)||state.tactics?.fields?.length||state.tactics?.incoming?.length)this.compass.hidden=true;
  }
  const number=map.places.filter(p=>p.id!=='secret'||visited('secret')).findIndex(p=>p.id===place.id)+1;
  if(!production||!near)this.compass.textContent=number+' · '+this.compass.textContent;
  if(!visible)return;
  this.canvas.classList.remove('map-intro');
  this.hint.textContent='Выберите место. Стрелка ведёт по тропе. '+(guide?.summary??'Гребень — простор для манёвра. Изба — короткий путь. Через болото можно добраться до печати. '+(opened?'Эхо снято.':'Разбейте печать, чтобы убрать повторный удар.'));
  const signature=[this.routeSignature,opened,known,Math.round(state.player.x/25),Math.round(state.player.y/25)].join(':');if(signature===this.signature)return;this.signature=signature;
  const revealed=(id:string)=>id!=='secret'||(state.visitedPlaces??[]).includes('secret');
  const lines=map.paths.filter(path=>path.id!=='final-seal'&&revealed(path.from)&&revealed(path.to)).map(path=>{const open=(!world||path.id!=='final'||guide?.ready)&&(!path.requires||state.progress.restoredIds.includes(path.requires))&&(!path.openAt||(state.visitedPlaces??[]).includes(path.openAt));return '<polyline points="'+pathPoints(map,path).map(p=>p.x+','+p.y).join(' ')+'" fill="none" stroke="'+(open?'#aab884':'#a66f5b')+'" stroke-width="55"'+(open?'':' stroke-dasharray="65 45"')+'/>';}).join('');
  const visiblePlaces=map.places.filter(p=>revealed(p.id));
  const marked=(id:string)=>guide?.cleared.has(id)??visited(id);
  const nodes=visiblePlaces.map((p,i)=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="110" fill="'+(this.target===p.id?'#926630':marked(p.id)?'#27736b':p.optional?'#737f68':'#536b4b')+'"/><text x="'+p.x+'" y="'+(p.y+40)+'" text-anchor="middle" fill="#fff1cd" font-size="120">'+(i+1)+'</text>').join('');
  const route='<polyline points="'+[state.player,...this.path].map(p=>p.x+','+p.y).join(' ')+'" fill="none" stroke="#e9d49a" stroke-width="20"/>';
  this.canvas.innerHTML='<svg role="img" aria-label="Схема маршрутов и положение героя" viewBox="0 0 '+map.bounds.width+' '+map.bounds.height+'">'+lines+route+nodes+'<circle cx="'+state.player.x+'" cy="'+state.player.y+'" r="70" fill="#e9faf8" stroke="#203b35" stroke-width="25"/></svg>';
  const listSignature=[map.id,opened,known,state.visitedPlaces?.join(),this.target,state.progress.restoredIds.join(),revealed('secret')].join(':');
  if(this.list.dataset.signature!==listSignature){this.list.dataset.signature=listSignature;this.list.innerHTML=visiblePlaces.map((p,i)=>'<button data-place="'+p.id+'" aria-pressed="'+(p.id===this.target)+'"><b>'+(i+1)+'. '+symbol(p.id)+p.name+(marked(p.id)?' ✓':'')+'</b><small>'+(hints[p.id]??p.hint)+'</small></button>').join('');}
 }
 reset():void{this.target='';this.signature=this.routeSignature='';}
}
