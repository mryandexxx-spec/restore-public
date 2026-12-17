import {canStand,getDefinition,type Content,type Rect,type Vec2} from './content.js';
import {project,ISO_X,ISO_Y} from './projection.js';
import {CELL,pathGate,type PlayableMap} from './graybox-layout.js';
import {navigationPath} from './map-navigation.js';
import {segmentRect} from './projectiles.js';

export function valley(content:Content):PlayableMap {
 const {id,name,zone}=getDefinition(content.regions,'borderland');
 const places=content.encounters.filter(e=>e.regionId===id&&!e.activity).map(e=>{
  const site=getDefinition(content.restorations,e.restorationId);
  return {x:e.x,y:e.y,id:e.id,name:site.name,hint:site.description,encounterId:e.id};
 });
 return {id,name,spawn:zone.spawn,bounds:zone.bounds,places,paths:[]};
}

export function revealed(map:PlayableMap,visited:readonly string[]) {
 if(visited.includes('secret')||!map.places.some(p=>p.id==='secret'))return map;
 return {...map,places:map.places.filter(p=>p.id!=='secret'),paths:map.paths.filter(p=>p.from!=='secret'&&p.to!=='secret')};
}

export function passages(map:PlayableMap,content:Content,walls:readonly Rect[]){
 const gates=map.id==='borderland'?getDefinition(content.regions,map.id).gates:
  map.paths.filter(p=>p.requires||p.openAt).map(p=>({id:p.id,wall:pathGate(map,p)}));
 return gates.map(({id,wall:g})=>({id,x:g.x+g.width/2,y:g.y+g.height/2,
  locked:walls.some(w=>w.x===g.x&&w.y===g.y&&w.width===g.width&&w.height===g.height)}));
}

// The camera, textures, pins, touch targets and route all share the game's axes.
export function extent(b:Rect) {
 return {x:project(b.x,b.y+b.height).x,y:project(b.x,b.y).y,
  width:(b.width+b.height)*ISO_X,height:(b.width+b.height)*ISO_Y};
}
export function camera(center:Vec2,width:number,height:number,scale:number){
 const origin={x:width/2-center.x*scale,y:height/2-center.y*scale};
 const at=({x,y}:Vec2)=>{const p=project(x,y);return {x:origin.x+p.x*scale,y:origin.y+p.y*scale};};
 return {origin,scale,at};
}

export function clearPassage(a:Vec2,b:Vec2,walls:readonly Rect[],radius=18){
 const r=radius-1e-5;
 return !walls.some(w=>Math.max(a.x,b.x)+r>w.x&&Math.min(a.x,b.x)-r<w.x+w.width&&
  Math.max(a.y,b.y)+r>w.y&&Math.min(a.y,b.y)-r<w.y+w.height&&segmentRect(a,b,w,r)!==null);
}

// Only the player's guide is smoothed. Enemy movement keeps its original grid.
// The valley needs 20-unit cells to resolve its two narrow river bypasses.
export function itinerary(map:PlayableMap,walls:readonly Rect[],from:Vec2,to:Vec2):Vec2[]{
 const end={x:to.x,y:to.y};
 if(clearPassage(from,to,walls))return [end];
 const {x,y,width,height}=map.bounds,k=map.id==='borderland'?4:1;
 const local=(p:Vec2)=>({x:(p.x-x)*k,y:(p.y-y)*k});
 const path=trace(from);
 if(path.length)return path;
 // The hero may stand at a rounded corner with a blocked cell centre.
 // Join an adjacent floor cell only when the entire approach is clear.
 const cell=CELL/k,cx=x+(Math.floor((from.x-x)/cell)+.5)*cell,cy=y+(Math.floor((from.y-y)/cell)+.5)*cell;
 for(const dx of [0,-cell,cell])for(const dy of [0,-cell,cell]){
  const p={x:cx+dx,y:cy+dy};
  if(!canStand(p,18,walls,map.bounds)||!clearPassage(from,p,walls))continue;
  const path=trace(p);
  if(path.length)return [p,...path];
 }
 return [];
 function trace(start:Vec2){
 const points=navigationPath({...map,bounds:{x:0,y:0,width:width*k,height:height*k}},
  k===1?walls:walls.map(w=>({...local(w),width:w.width*k,height:w.height*k})),local(start),local(to),18*k)
  .map(p=>({x:p.x/k+x,y:p.y/k+y}));
 const path:Vec2[]=[];
 if(!points.length)return [];
 points.push(end);
 while(points.length){
  let i=points.length-1;
  while(i>=0&&!clearPassage(start,points[i]!,walls))i--;
  if(i<0)return [];
  start=points[i]!;path.push(start);points.splice(0,i+1);
 }
 return path;
 }
}
