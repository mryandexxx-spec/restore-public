import type { Rect, Vec2, ZoneDef } from './content.js';

export interface MapPlace extends Vec2 { id:string; name:string; hint:string; encounterId?:string; optional?:boolean; color?:string }
export interface MapPath { id:string; from:string; to:string; via?:Vec2[]; width?:number; requires?:string; openAt?:string }
export interface PlayableMap { id:string; name:string; bounds:Rect; spawn:Vec2; places:MapPlace[]; paths:MapPath[] }
export const CELL=80, SECTION=512, SECTION_CAP=16;
const place=(id:string,name:string,x:number,y:number,hint:string,encounterId?:string,optional=false):MapPlace=>({id,name,x,y,hint,encounterId,optional});
export const WORLD_MAP:PlayableMap={id:'lesorechye',name:'Лесоречье',bounds:{x:0,y:0,width:4480,height:2880},spawn:{x:480,y:1440},places:[
 place('village','Поселение',480,1440,'Живой центр. Восток — околица; южное сокращение открывает баня.'),
 place('outskirts','Околица',1280,1440,'S1 · Верните жителям дорогу. Затем выбирайте S3 или S4.','q11-s1'),
 place('bath','Старая баня',1280,2240,'S2 · Необязательно. После победы откроется короткий путь в поселение.','q11-s2',true),
 place('ford','Речной брод',2240,2240,'Север — засека. Восток — двор и обход к холму.'),
 place('barricade','Лесная засека',2240,1440,'S3 · Откройте прямой проход к холму. S4 можно пройти раньше.','q11-s3'),
 place('crossroads','Развилка у дуба',2240,640,'Запад — поселение. Восток — вход в отдельное приключение.'),
 place('thicket','Заклятая чаща',3360,640,'S4 · Три тропы, тайник и руины. Разрушьте источник чар.','q11-s4'),
 place('yard','Заброшенный двор',3360,2240,'S5 · Необязательная мастерская. Не нужна для доступа к финалу.','q11-s5',true),
 place('hill','Обзорный холм',3360,1440,'К логову ведут две печати: засеки S3 и чащи S4.'),
 place('lair','Логово Горыныча',4160,1440,'S6 · Снимите обе печати в засеке и чаще. За аркой — перевал.','q11-s6')
],paths:[
 {id:'village-outskirts',from:'village',to:'outskirts'},
 {id:'outskirts-bath',from:'outskirts',to:'bath',via:[{x:1600,y:1440},{x:1600,y:2240}]},
 {id:'bath-ford',from:'bath',to:'ford'},
 {id:'ford-barricade',from:'ford',to:'barricade'},
 {id:'barricade-crossroads',from:'barricade',to:'crossroads'},
 {id:'crossroads-village',from:'crossroads',to:'village',via:[{x:480,y:640}]},
 {id:'crossroads-thicket',from:'crossroads',to:'thicket'},
 {id:'thicket-hill',from:'thicket',to:'hill'},
 {id:'hill-yard',from:'hill',to:'yard'},
 {id:'yard-ford',from:'yard',to:'ford'},
 {id:'bath-home',from:'village',to:'bath',via:[{x:480,y:2240}],requires:'q11-r2'},
 {id:'ridge-shortcut',from:'barricade',to:'hill',requires:'q11-r3'},
 {id:'final',from:'hill',to:'lair',requires:'q11-r3'},
 {id:'final-seal',from:'hill',to:'lair',requires:'q11-r4'}
]};
export const ADVENTURE_MAP:PlayableMap={id:'q11-adventure',name:'Заклятая чаща',bounds:{x:0,y:0,width:4480,height:3360},spawn:{x:480,y:1520},places:[
 place('entry','Лесные ворота',480,1520,'Отступление вернёт к месту входа. Одно приключение, один итог.'),
 place('fork','Три тропы',1120,1520,'Верх: открытый гребень. Центр: изба и укрытия. Низ: берег и обход.'),
 place('wolf','Звериная тропа',1120,560,'Широкая тропа: держите дистанцию от волколака.'),
 place('ridge','Лесной гребень',2400,560,'Открытая дальняя дорога. Восток — к перекрёстку.'),
 place('marsh','Заболоченный берег',1120,2480,'Скалы сужают проход. Северная тропа — другой риск.'),
 place('glade','Тихая поляна',2400,2480,'Снимите засов: открыт поперечный путь к избе.'),
 place('hut','Пустая изба',2000,1520,'Укрытие. Снимите засов к гребню. Севернее есть следы.'),
 place('junction','Старый перекрёсток',3040,1520,'Все три дороги сходятся здесь. Источник — восточнее.'),
 place('secret','Тайник под корнями',2000,1040,'Секрет найден. Осмотр необязателен, отдельной награды нет.',undefined,true),
 place('ruins','Заросшие руины',2400,3040,'Боковой участок. Возвращайтесь к поляне, если ищете источник.',undefined,true),
 place('threshold','Каменные врата',3520,1520,'Узкий подход к источнику. Остальные стражи необязательны.'),
 place('source','Источник чар',4160,1520,'Разрушьте источник чар. Не нужно зачищать всю чащу.')
],paths:[
 {id:'entry-fork',from:'entry',to:'fork'},
 {id:'upper-a',from:'fork',to:'wolf'},
 {id:'upper-b',from:'wolf',to:'ridge'},
 {id:'upper-c',from:'ridge',to:'junction',via:[{x:3040,y:560}]},
 {id:'middle-a',from:'fork',to:'hut'},
 {id:'middle-b',from:'hut',to:'junction'},
 {id:'lower-a',from:'fork',to:'marsh'},
 {id:'lower-b',from:'marsh',to:'glade'},
 {id:'lower-c',from:'glade',to:'junction',via:[{x:3040,y:2480}]},
 {id:'secret-path',from:'hut',to:'secret',width:160},
 {id:'ruins-path',from:'glade',to:'ruins',width:160},
 {id:'hut-latch',from:'wolf',to:'hut',via:[{x:1600,y:560},{x:1600,y:1520}],openAt:'hut'},
 {id:'glade-latch',from:'glade',to:'hut',via:[{x:2000,y:2480}],openAt:'glade'},
 {id:'last-a',from:'junction',to:'threshold'},
 {id:'last-b',from:'threshold',to:'source'}
]};
export const THICKET='enchanted-thicket';
export const MAPS=[WORLD_MAP,ADVENTURE_MAP];
export const getMap=(id:string|undefined|null)=>id===THICKET?ADVENTURE_MAP:MAPS.find(map=>map.id===id);
export function pathPoints(map:PlayableMap,path:MapPath):Vec2[] {return [map.places.find(p=>p.id===path.from)!,...(path.via??[]),map.places.find(p=>p.id===path.to)!];}
export function pathGate(map:PlayableMap,path:MapPath):Rect {
 const points=pathPoints(map,path),a=points[path.openAt?1:0]!,b=points[path.openAt?2:1]!,width=(path.width??240)+CELL;
 // Two independent final seals occupy different positions on the same road.
 const t=path.id==='final-seal'?.72:.5,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
 return a.x===b.x?{x:x-width/2,y:y-40,width,height:80}:{x:x-40,y:y-width/2,width:80,height:width};
}
function onSegment(p:Vec2,a:Vec2,b:Vec2,width:number):boolean {
 const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
 // Square caps prevent thin discontinuities at corridor bends.
 return Math.abs(p.x-(a.x+t*dx))<=width/2&&Math.abs(p.y-(a.y+t*dy))<=width/2;
}
export function walkableCell(map:PlayableMap,x:number,y:number):boolean {
 const p={x:x+CELL/2,y:y+CELL/2};
 return map.places.some(n=>Math.abs(p.x-n.x)<=200&&Math.abs(p.y-n.y)<=200)||map.paths.some(path=>{const points=pathPoints(map,path);return points.slice(1).some((b,i)=>onSegment(p,points[i]!,b,path.width??240));});
}
/** Deterministic complement of actual floor cells. Merge runs to bound Arcade bodies. */
export function mapZone(map:PlayableMap):ZoneDef {
 const walls:Rect[]=[],previous=new Map<string,Rect>();
 for(let y=0;y<map.bounds.height;y+=CELL){const current=new Map<string,Rect>();let start=-1;
  for(let x=0;x<=map.bounds.width;x+=CELL){const blocked=x<map.bounds.width&&!walkableCell(map,x,y);
   if(blocked&&start<0)start=x;
   if(!blocked&&start>=0){const key=start+':'+(x-start),old=previous.get(key);let wall:Rect;
    if(old&&old.y+old.height===y){old.height+=CELL;wall=old;}else{wall={x:start,y,width:x-start,height:CELL};walls.push(wall);}current.set(key,wall);start=-1;}
  }previous.clear();for(const [key,wall]of current)previous.set(key,wall);
 }return{bounds:map.bounds,spawn:map.spawn,walls};
}
export function sessionGates(map:PlayableMap,visited:readonly string[]):Rect[]{return map.paths.filter(p=>p.openAt&&!visited.includes(p.openAt)).map(p=>pathGate(map,p));}
/** Projected-screen chunk selection, independent of total map size. */
export function visibleSections(view:Rect):Array<{id:string;x:number;y:number}> {
 const out:Array<{id:string;x:number;y:number}>=[];
 for(let y=Math.floor((view.y-32)/SECTION);y<=Math.floor((view.y+view.height+32)/SECTION);y++)
  for(let x=Math.floor((view.x-32)/SECTION);x<=Math.floor((view.x+view.width+32)/SECTION);x++)out.push({id:x+':'+y,x:x*SECTION,y:y*SECTION});
 if(out.length>SECTION_CAP)throw new Error('Map section residency exceeds qualified viewport');return out;
}
