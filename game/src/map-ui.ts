import {cacheSupplies} from './rewards.js';
const symbols:Record<string,string>={village:'M2 10L10 3L18 10V18H2Z',outskirts:'M4 19V2L17 6L4 10',bath:'M5 3Q9 6 5 9 M12 3Q16 6 12 9 M2 12H18L14 17H6Z',barricade:'M3 3L17 17M3 17L17 3M5 11L9 15M11 15L15 11',thicket:'M10 1L3 15H17ZM10 15V20',yard:'M5 18L12 8M7 3L10 1L18 9L15 12Z',lair:'M2 5L6 10L10 2L14 10L18 5L16 17H4Z',secret:'M2 7H18V17H2ZM2 10H18',ruins:'M3 18V4H17V18M7 18V8H13V18',source:'M10 2Q25 18 10 18Q-5 18 10 2Z'};
function symbol(id:string){
  return symbols[id]?'<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+symbols[id]+'"/></svg> ':'';
}
import type Phaser from 'phaser';
import {SEAL,CACHE} from './thicket.js';
import {getZone,type GameState} from './core.js';
import {canApproachEncounter,type Rect,type Vec2} from './content.js';
import {WORLD_MAP,type PlayableMap,type MapPlace} from './graybox-layout.js';
import {stateMap} from './graybox-art.js';
import {chapterGuide,worldDestination} from './map-navigation.js';
import {project} from './projection.js';
import {camera,extent,passages,valley,revealed,itinerary,clearPassage} from './cartography.js';
import {paintLand,marker,rose,lock,stroke,oval} from './map-paint.js';

const el=(id:string)=>document.getElementById(id)!;
const limit=(n:number,d:number)=>Math.max(-d,Math.min(d,n));
const angle=(p:Vec2)=>Math.atan2(p.y,p.x);
const short:Record<string,string>={outskirts:'Околица',bath:'Баня',ford:'Брод',barricade:'Засека',crossroads:'Дуб',thicket:'Чаща',
 yard:'Двор',hill:'Холм',lair:'Логово',entry:'Вход',wolf:'Тропа',ridge:'Гребень',marsh:'Берег',glade:'Поляна',hut:'Изба',junction:'Развилка',secret:'Тайник',ruins:'Руины',threshold:'Врата',source:'Источник'};
export class MapUI {
 private atlas=el('atlas') as HTMLCanvasElement;
 private mini=el('minimap') as HTMLCanvasElement;
 private sheet=document.createElement('canvas');
 private reliefScale=1;
 private reliefKey='';
 private map?:PlayableMap;
 private home?:PlayableMap;
 private walls:Rect[]=[];
 private gates:ReturnType<typeof passages>=[];
 private marked=new Set<string>();
 private locked=new Set<string>();
 private guide=chapterGuide([]);
 private player={x:0,y:0};
 private heading=0;
 private target?:MapPlace;
 private route:Vec2[]=[];
 private key='';
 private lastDraw='';
 private lastRoute='';
 private visible=false;
 private zoom=1;
 private pan={x:0,y:0};
 private overviewScale=1;
 private pins:Array<Vec2&{id:string}>=[];
 private metrics={builds:0,draws:0,paintMs:0,bakeMs:0,scale:0,origin:{x:0,y:0},marker:{x:0,y:0}};
 private refresh=()=>{};
 manual='';
 constructor(private list:HTMLElement,private hint:HTMLElement,private compass:HTMLElement){
  list.addEventListener('click',event=>{
   const t=(event.target as Element).closest<HTMLElement>('[data-place],[data-valley]');
   if(t)this.select(t.dataset.place??t.dataset.valley!);
  });
  el('mini-toggle').onclick=()=>{
   const collapsed=el('mini-map').hidden=!el('mini-map').hidden;
   el('mini-toggle').setAttribute('aria-expanded',String(!collapsed));
   el('mini-toggle').setAttribute('aria-label',collapsed?'Развернуть мини-карту':'Свернуть мини-карту');
   el('mini-toggle').textContent=collapsed?'◈':'−';
   this.lastDraw='';this.refresh();
  };
  const zoomBy=(factor:number)=>{
   const next=Math.max(1,Math.min(3,this.zoom*factor));
   this.pan.x*=next/this.zoom;this.pan.y*=next/this.zoom;
   this.zoom=next;this.drawAtlas();
  };
  el('zoom-in').onclick=()=>zoomBy(1.6);
  el('zoom-out').onclick=()=>zoomBy(1/1.6);
  const a=this.atlas;
  let drag:{x:number;y:number;start:Vec2;id:number;moved:boolean}|undefined;
  a.onpointerdown=e=>{
   if(drag)return;
   drag={x:e.clientX,y:e.clientY,start:{...this.pan},id:e.pointerId,moved:false};a.setPointerCapture(e.pointerId);
  };
  a.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(!drag.moved&&Math.hypot(dx,dy)<6)return;
   drag.moved=true;this.pan={x:drag.start.x+dx,y:drag.start.y+dy};this.drawAtlas();
  };
  a.onlostpointercapture=()=>{drag=undefined;};
  a.onpointerup=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const tap=!drag.moved;drag=undefined;
   if(!tap)return;
   const b=a.getBoundingClientRect(),distance=(p:Vec2)=>Math.hypot(p.x+b.left-e.clientX,p.y+b.top-e.clientY);
   const pin=this.pins.filter(p=>distance(p)<=24).sort((p,q)=>distance(p)-distance(q))[0];
   if(pin)this.select(pin.id);
  };
  new ResizeObserver(()=>this.drawAtlas()).observe(a);
 }
 private select(id:string){
  this.manual=id;this.refresh();
  const item=this.list.querySelector<HTMLElement>('[aria-pressed=true]');
  if(item){
   const container=this.list.parentElement!;
   if(item.getBoundingClientRect().bottom<=container.getBoundingClientRect().bottom&&item.getBoundingClientRect().top>=container.getBoundingClientRect().top)return;
   container.scrollTop+=item.getBoundingClientRect().top-container.getBoundingClientRect().top-2;
  }
 }
 private drawAtlas(){
  if(!this.visible||!this.map||!this.atlas.clientWidth)return;
  this.draw(this.atlas,false);
  (el('zoom-in') as HTMLButtonElement).disabled=this.zoom>=3;
  (el('zoom-out') as HTMLButtonElement).disabled=this.zoom<=1;
 }
 private draw(surface:HTMLCanvasElement,mini:boolean){
  const map=this.map!,start=performance.now(),w=mini?112:surface.clientWidth,h=mini?84:surface.clientHeight;
  const ratio=mini?2:Math.min(2,1280/w,800/h);
  if(surface.width!==Math.round(w*ratio))surface.width=Math.round(w*ratio);
  if(surface.height!==Math.round(h*ratio))surface.height=Math.round(h*ratio);
  const c=surface.getContext('2d',{willReadFrequently:mini})!;
  c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
  c.lineCap=c.lineJoin='round';
  const e=extent(map.bounds),center={x:e.x+e.width/2,y:e.y+e.height/2};
  this.overviewScale=Math.min((w-18)/e.width,(h-20)/e.height);
  const scale=mini?(map.id==='borderland'?.165:.059):this.overviewScale*this.zoom;
  if(!mini){
   this.pan.x=limit(this.pan.x,Math.max(0,(e.width*scale-w)/2+9));
   this.pan.y=limit(this.pan.y,Math.max(0,(e.height*scale-h)/2+10));this.pins=[];
  }
  const cam=camera(mini?project(this.player.x,this.player.y):{x:center.x-this.pan.x/scale,y:center.y-this.pan.y/scale},w,h,scale);
  const at=cam.at,hero=at(this.player);
  const sw=this.sheet.width*scale/this.reliefScale,sh=this.sheet.height*scale/this.reliefScale;
  c.drawImage(this.sheet,cam.origin.x+center.x*scale-sw/2,cam.origin.y+center.y*scale-sh/2,sw,sh);
  if(mini){
   const backing=(p:Vec2)=>({x:p.x*ratio,y:p.y*ratio});
   Object.assign(this.metrics,{marker:backing(hero),origin:backing(cam.origin),scale:scale*ratio});
  }else if(this.zoom===1)rose(c,32,39);
  if(this.route.length){
   const line=[hero,...this.route.map(at)];
   stroke(c,line,mini?4:5,'#692816');c.setLineDash([4,5]);stroke(c,line,mini?2:3,'#ffec6e');c.setLineDash([]);
  }
  const labels=[{...hero,width:24,height:22},...map.places.map(p=>({...at(p),width:10,height:8}))];
  for(const g of this.gates){
   const p=at(g);lock(c,p,g.locked,mini);labels.push({...p,width:14,height:14});
  }
  const places=[...map.places].sort((a,b)=>Number(b===this.target)-Number(a===this.target)||Number(!!b.encounterId)-Number(!!a.encounterId));
  for(const place of places){
   const p=at(place),id=place.id,chosen=place===this.target,done=this.marked.has(id),blocked=this.locked.has(id);
   const color=chosen?'#9d2f19':done?'#10594f':blocked?'#4b403c':'#3e2c1e';
   const event=done&&(id==='outskirts'?'Дозор':id==='barricade'?'Охота':'');
   if(mini){
    if(chosen){
     const x=Math.max(6,Math.min(w-6,p.x)),y=Math.max(6,Math.min(h-6,p.y));
     oval(c,x,y,6,6,'#fff4c2');oval(c,x,y,4.5,4.5,color);oval(c,x,y,2,2,'#ffde57');
    }else if(blocked)lock(c,p,true,true);
    else{oval(c,p.x,p.y,4,4,'#fff5ce');oval(c,p.x,p.y,3,3,color);}
    if(event){oval(c,p.x+4,p.y-4,4,4,'#592a17');oval(c,p.x+4,p.y-4,2.7,2.7,'#ffb949');}
    continue;
   }
   this.pins.push({...p,id});
   const name=(done?'✓ ':'')+((short[id]??place.name)+(event?' · '+event:''));
   c.font='bold '+(chosen?13:12)+'px Georgia,serif';c.textAlign='center';
   const width=Math.ceil(c.measureText(name).width)+10;
   const x=Math.max(width/2+2,Math.min(w-width/2-2,p.x));
   if(p.x<0||p.y<0||p.x>w||p.y>h)continue;
   oval(c,p.x,p.y,chosen?6:3,chosen?6:3,'#ffedaa');oval(c,p.x,p.y,chosen?4:2,chosen?4:2,color);
   if(w<420&&this.zoom===1&&!chosen&&['hill','ford','junction','threshold','wolf'].includes(id))continue;
   for(const dy of [14,-27,33,-47]){
    const y=p.y+dy;
    if(y<10||y>h-10||x>w-96-width/2&&y>h-60||
     labels.some(a=>Math.abs(a.x-x)<(a.width+width)/2&&Math.abs(a.y-y)<(a.height+19)/2))continue;
    if(Math.abs(dy)>18)stroke(c,[p,{x,y}],1.4,'#fff2c0');
    labels.push({x,y,width,height:19});this.pins.push({x,y,id});
    c.beginPath();c.roundRect(x-width/2,y-9,width,18,4);
    c.fillStyle=color;c.fill();c.lineWidth=1;c.strokeStyle='#ffdc8c';c.stroke();
    c.fillStyle='#fff5cf';c.fillText(name,x,y+4);break;
   }
  }
  marker(c,hero,this.heading);
  this.metrics.draws++;this.metrics.paintMs+=performance.now()-start;
 }
 moved(state:GameState){
  const {x,y,facing}=state.player;
  return !el('mini-dock').hidden&&(this.player.x!==x||this.player.y!==y||this.heading!==angle(project(facing.x,facing.y)));
 }
 update(state:GameState,visible:boolean,textures:Phaser.Textures.TextureManager|undefined,table:number|undefined){
  const world=state.phase==='world',home=world&&state.regionId==='borderland';
  const base=home?(this.home??=valley(state.content)):stateMap(state);
  this.visible=visible;
  const active=!!base&&(world||state.phase==='arena');
  el('mini-dock').hidden=!active;
  this.compass.hidden=!active;
  if(!active||!textures){
   if(visible){
    el('map-title').textContent='Бой на арене';el('map-choice').textContent='';
    el('map-canvas').hidden=true;this.list.replaceChildren();this.hint.textContent='Завершите бой или отступите, чтобы путешествовать.';
   }
   this.lastDraw='';return;
  }
  const done=state.progress.restoredIds,visited=state.visitedPlaces??[],opened=!world&&state.enemies.some(e=>e.definitionId===SEAL&&!e.hp);
  const reliefKey=[base.id,done.join(),visited.includes('secret'),textures.exists('world-pine')].join('|');
  const key=[reliefKey,visited.includes('hut'),visited.includes('glade')].join('|');
  if(this.key!==key){
   if(this.map!==undefined&&this.map.id!==base.id)this.manual='';
   this.key=key;this.map=revealed(base,visited);
   if(world&&!home)this.map={...this.map,places:this.map.places.map(place=>{
     const stage=state.content.encounters.find(e=>e.id===place.encounterId);
     return stage?.oldEntry?{...place,x:stage.x,y:stage.y}:place;
   })};this.walls=getZone(state).walls;
   this.gates=passages(world?base:this.map,state.content,this.walls);
   this.guide=chapterGuide(done);
   this.locked=new Set(this.map.places.filter(p=>{
    const enc=state.content.encounters.find(e=>e.id===p.encounterId);
    return enc?.requiredRestoredIds?.some(id=>!done.includes(id));
   }).map(p=>p.id));
   // The two session latches change only the gate symbols and route.
   if(this.reliefKey!==reliefKey){
    const start=performance.now();
    this.reliefScale=paintLand(this.sheet,world?base:this.map,state.content,done,textures);
    this.reliefKey=reliefKey;
    this.metrics.bakeMs+=performance.now()-start;this.metrics.builds++;
   }
   this.lastRoute=this.lastDraw='';
  }
  const map=this.map!,guide=this.guide;
  this.marked=world?home?new Set(map.places.filter(p=>done.includes('old-'+(p.id==='crossing'?'bridge':'forge'))).map(p=>p.id)):guide.cleared:new Set(visited);
  const place=this.target=map.places.find(p=>p.id===this.manual)??(home?map.places.find(p=>!this.marked.has(p.id)):
   !world?map.places.at(-1):done.includes('q11-r6')?undefined:map.places.find(p=>p.id===worldDestination(state.content,done).id));
  const {x,y,facing}=state.player;
  this.player={x,y};this.heading=angle(project(facing.x,facing.y));
  const routeKey=[place?.id,Math.floor(x/40),Math.floor(y/40)].join('|');
  if(routeKey!==this.lastRoute||this.route[0]&&(!clearPassage(this.player,this.route[0],this.walls)||
    this.route.length>1&&Math.hypot(this.route[0].x-x,this.route[0].y-y)<18)){
   this.route=place?itinerary(map,this.walls,this.player,place):[];
   this.lastRoute=routeKey;
  }
  const site=place?.encounterId&&state.content.encounters.find(e=>e.id===place.encounterId);
  const next=this.route[0],near=place&&(site?canApproachEncounter(this.player,site):Math.hypot(place.x-x,place.y-y)<(home?75:world?83:128));
  const arrow=next&&!near;
  if(arrow)this.compass.style.setProperty('--bearing',angle(project(next.x-x,next.y-y))+'rad');
  this.compass.classList.toggle('travel-link',!arrow);
  const label=!place?home?'В Лесоречье · Карта':'Перевал свободен · Выберите занятие':
   (short[place.id]??place.name)+(this.locked.has(place.id)?' · закрыто':near?' · здесь':!next?' · нет пути':'');
  if(this.compass.textContent!==label)this.compass.textContent=label;
  const draw=[key,x,y,this.heading,place?.id,visited.join(),visible,opened].join('|');
  if(draw===this.lastDraw)return;
  this.lastDraw=draw;
  this.refresh=()=>this.update(state,this.visible,textures,table);
  if(!el('mini-map').hidden)this.draw(this.mini,true);
  if(!visible){this.zoom=1;this.pan={x:0,y:0};return;}
  el('map-title').textContent=map.name;
  el('map-canvas').hidden=false;
  const hints:Record<string,string>=home?{
   crossing:done.includes('old-bridge')?'Мост восстановлен. Дорога открыта.':'Победите стража, чтобы починить мост.',
   workshop:done.includes('old-forge')?'Мастерская открыта. Улучшайте оружие.':'Восстановите мастерскую за рекой.'
  }:world?guide.hints:{
    secret:state.practice?'Тренировка · тайник не выдаёт припасов.':state.progress.rewardedIds.includes(CACHE)?'Припасы уже получены.':'После победы · припасы +'+cacheSupplies(state.content,table)+'.',
    ruins:opened?'Эхо источника отключено.':'Разбейте печать, чтобы убрать эхо.',
    hut:visited.includes('hut')?'Засов к гребню открыт.':'Засов к гребню. Ищите следы среди корней севернее избы.',
    glade:visited.includes('glade')?'Открыт путь к избе.':'На поляне можно открыть путь к избе.',
    source:opened?'Уходите из круга.':'За первым ударом следует эхо.'
  };
  const brief=home?(guide.cleared.size?guide.summary:'Путь в Лесоречье открыт. Начните с Околицы.'):world?guide.summary:
    'Гребень · Волколак. Изба · Кикимора и Злыдень. Берег · Русалка и руины. '+(opened?'Эхо снято.':'Можно идти прямо. Печать в руинах снимает только эхо.');
  this.hint.textContent=brief;
  el('map-choice').textContent=place?place.name+' · '+(hints[place.id]??place.hint):'Выберите место на карте или в списке.';
  this.list.innerHTML=map.places.map(p=>'<button data-'+(home?'valley':'place')+'="'+p.id+'" aria-pressed="'+(place===p)+'"><b>'+symbol(p.id)+p.name+
   (this.marked.has(p.id)?' ✓':this.locked.has(p.id)?' · Закрыто':'')+'</b><small>'+(hints[p.id]??p.hint)+'</small></button>').join('');
  this.drawAtlas();
 }
 diagnostics(){
  return {...this.metrics,mapId:this.map?.id,target:this.target?.id??null,heading:this.heading,
   bytes:4*(this.sheet.width*this.sheet.height+this.mini.width*this.mini.height+this.atlas.width*this.atlas.height),
   route:this.route,gates:this.gates.filter(g=>g.locked).map(g=>g.id),zoom:this.zoom,pan:this.pan,pins:this.pins};
 }
 reset(){this.manual=this.lastDraw=this.lastRoute='';this.target=undefined;this.route=[];}
}
