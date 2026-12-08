import type {GameState} from './core.js';
import {getZone} from './core.js';
import {WORLD_MAP,pathPoints,type PlayableMap} from './graybox-layout.js';
import {stateMap} from './graybox-art.js';
import {navigationPath} from './map-navigation.js';
import {project} from './projection.js';
export class MapUI {
 target='';private signature='';private path:Array<{x:number;y:number}>=[];private routeSignature='';
 constructor(private canvas:HTMLElement,private list:HTMLElement,private hint:HTMLElement,private compass:HTMLElement){
  list.addEventListener('click',event=>{const target=(event.target as Element).closest<HTMLElement>('[data-place]');if(target){this.target=target.dataset.place!;this.signature='';}});
 }
 private route(state:GameState,map:PlayableMap){
  const place=map.places.find(p=>p.id===this.target)??map.places.find(p=>p.encounterId&&state.content.encounters.some(e=>e.id===p.encounterId&&!state.progress.restoredIds.includes(e.restorationId)))??map.places.at(-1)!;
  const signature=[map.id,place.id,Math.floor(state.player.x/80),Math.floor(state.player.y/80),state.progress.restoredIds.join(),(state.visitedPlaces??[]).join()].join('|');
  if(signature!==this.routeSignature){this.routeSignature=signature;this.path=navigationPath(map,getZone(state).walls,state.player,place);}
  return place;
 }
 update(state:GameState,visible:boolean):void {
  const map=stateMap(state);this.compass.hidden=!map||!['world','arena'].includes(state.phase);if(!map)return;
  const place=this.route(state,map),near=Math.hypot(state.player.x-place.x,state.player.y-place.y)<190,waypoint=this.path[0],p=project(state.player.x,state.player.y),q=waypoint?project(waypoint.x,waypoint.y):p;
  const angle=Math.atan2(q.y-p.y,q.x-p.x);this.compass.style.setProperty('--bearing',angle+'rad');
  this.compass.textContent=near?place.name+' · '+place.hint:this.path.length?place.name+' · Карта: выбрать путь':'Проход закрыт · нужны засека S3 и чаща S4';
  if(!visible)return;
  this.hint.textContent=map===WORLD_MAP?'Мир: S1 → S3/S4 в любом порядке → путь к логову. S2, S5 необязательны. Выберите ориентир для указателя.':'Приключение: три пути к восточному источнику. Тайник и руины необязательны. Засовы избы и поляны открывают сокращения только в этой попытке.';
  const signature=[this.routeSignature,Math.round(state.player.x/25),Math.round(state.player.y/25)].join(':');if(signature===this.signature)return;this.signature=signature;
  const revealed=(id:string)=>id!=='secret'||(state.visitedPlaces??[]).includes('secret');
  const lines=map.paths.filter(path=>revealed(path.from)&&revealed(path.to)).map(path=>{const open=(!path.requires||state.progress.restoredIds.includes(path.requires))&&(!path.openAt||(state.visitedPlaces??[]).includes(path.openAt));return '<polyline points="'+pathPoints(map,path).map(p=>p.x+','+p.y).join(' ')+'" fill="none" stroke="'+(open?'#aab884':'#a66f5b')+'" stroke-width="55"'+(open?'':' stroke-dasharray="65 45"')+'/>';}).join('');
  const nodes=map.places.map((p,i)=>revealed(p.id)?'<circle cx="'+p.x+'" cy="'+p.y+'" r="110" fill="'+(this.target===p.id?'#d9b768':p.optional?'#737f68':'#536b4b')+'"/><text x="'+p.x+'" y="'+(p.y+40)+'" text-anchor="middle" fill="#fff1cd" font-size="120">'+(i+1)+'</text>':'').join('');
  const route='<polyline points="'+[state.player,...this.path].map(p=>p.x+','+p.y).join(' ')+'" fill="none" stroke="#e9d49a" stroke-width="20"/>';
  this.canvas.innerHTML='<svg role="img" aria-label="Схема маршрутов и положение героя" viewBox="0 0 '+map.bounds.width+' '+map.bounds.height+'">'+lines+route+nodes+'<circle cx="'+state.player.x+'" cy="'+state.player.y+'" r="70" fill="#e9faf8" stroke="#203b35" stroke-width="25"/></svg>';
  const listSignature=[map.id,this.target,state.progress.restoredIds.join(),revealed('secret')].join(':');
  if(this.list.dataset.signature!==listSignature){this.list.dataset.signature=listSignature;this.list.innerHTML=map.places.map((p,i)=>revealed(p.id)?'<button data-place="'+p.id+'" aria-pressed="'+(p.id===this.target)+'"><b>'+(i+1)+'. '+p.name+'</b><small>'+p.hint+'</small></button>':'').join('');}
 }
 reset():void{this.target='';this.signature=this.routeSignature='';}
}
