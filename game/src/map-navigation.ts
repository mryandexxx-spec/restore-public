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
