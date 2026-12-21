import {canStand,type Rect,type Vec2,type Content} from './content.js';
import {CELL,WORLD_MAP,type PlayableMap} from './graybox-layout.js';
/** Route on the same cardinal floor and gates as actual movement. */
export function navigationPath(map:PlayableMap,walls:readonly Rect[],from:Vec2,to:Vec2,radius=18):Vec2[] {
 const columns=map.bounds.width/CELL,rows=map.bounds.height/CELL;
 const index=(p:Vec2)=>Math.floor(p.y/CELL)*columns+Math.floor(p.x/CELL);
 const at=(i:number)=>({x:(i%columns)*CELL+CELL/2,y:Math.floor(i/columns)*CELL+CELL/2});
 const start=index(from),end=index(to),queue=[start],parent=new Map<number,number>([[start,-1]]);
 for(let head=0;head<queue.length;head++){
  const i=queue[head]!;if(i===end)break;const x=i%columns,y=Math.floor(i/columns);
  for(const [nx,ny]of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
   if(nx!<0||ny!<0||nx!>=columns||ny!>=rows)continue;const n=ny!*columns+nx!;
   if(parent.has(n)||!canStand(at(n),radius,walls,map.bounds))continue;parent.set(n,i);queue.push(n);
  }
 }
 if(!parent.has(end))return[];const points:Vec2[]=[];let i=end;
 while(i!==start){points.push(at(i));i=parent.get(i)!;}points.reverse();
 const compact:Vec2[]=[];for(let j=0;j<points.length;j++){const a=j?points[j-1]!:from,b=points[j]!,c=points[j+1];if(!c||Math.sign(b.x-a.x)!==Math.sign(c.x-b.x)||Math.sign(b.y-a.y)!==Math.sign(c.y-b.y))compact.push(b);}
 return compact.length?compact:[to];
}

/** The guide advances main objectives, leaving optional restoration to the player. */
export function worldDestination(content:Content,restored:readonly string[]) {
 return WORLD_MAP.places.find(place=>!place.optional&&place.encounterId&&content.encounters.some(e=>e.id===place.encounterId&&!restored.includes(e.restorationId)))??WORLD_MAP.places.find(place=>place.id==='lair')!;
}

// Derive every world label from the same committed restoration IDs used by the gates.
export function chapterGuide(restored:readonly string[]){
 const done=(n:number)=>restored.includes('q11-r'+n);
 const seals=Number(done(3))+Number(done(4));
 const ready=seals===2;
 const next=!done(1)?'Освободите Околицу.':!seals?'Освободите засеку и чащу в любом порядке.':
   !done(3)?'Осталась Лесная засека.':!done(4)?'Осталась Заклятая чаща.':
   !done(6)?'Путь к логову открыт. От холма вправо и вниз.':'Перевал свободен. Пленники вернулись домой.';
 const cleared=new Set(WORLD_MAP.places.filter(p=>p.encounterId&&restored.includes(p.encounterId.replace('-s','-r'))).map(p=>p.id));
 const hints:Record<string,string>={
  village:'Здесь можно вернуться в Забытую долину.',
  outskirts:done(1)?'Дозор · две волны. Пополните знания для навыков.':'Отбейте две волны и откройте путь дальше.',
  bath:done(2)?'Открыт короткий путь в поселение.':'Разбейте источник ради короткого пути домой.',
  barricade:done(3)?'Охота · материалы для мастерской. Следы меняются после победы.':'Победите Соловья. К вам присоединится Добрыня.',
  thicket:done(4)?'Чары сняты. Можно вновь исследовать тропы.':'Разрушьте источник чар. К вам присоединится Василиса.',
  yard:done(5)?'Мастерская открыта. Улучшайте и создавайте снаряжение.':'Победите Лихо, чтобы открыть мастерскую.',
  hill:ready?'Дорога к логову открыта.':next,
  lair:ready?next:'Снято печатей · '+seals+'/2. '+next
 };
 if(!done(1))for(const id of ['bath','barricade','thicket','yard'])hints[id]='Сначала освободите Околицу.';
 return {cleared,hints,next,ready,summary:'Лесоречье · '+cleared.size+'/6. '+next+' '+(done(6)?'Дозор на Околице и Охота в засеке доступны через разведку.':'Баня и двор необязательны.')};
}
