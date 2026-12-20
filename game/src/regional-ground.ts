import {landmarks, type Landmark} from './regional-sites.js';
import type { Vec2 } from './content.js';
import { CELL, SECTION, pathPoints, walkableCell, type PlayableMap } from './graybox-layout.js';
import { project, ISO_X, ISO_Y } from './projection.js';
import { terrainNoise, trailDistance } from './terrain-layout.js';

export const inverseRegionProjection=(x:number,y:number):Vec2=>({
 x:(x/ISO_X+y/ISO_Y)/2,y:(y/ISO_Y-x/ISO_X)/2
});
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
type PreparedTrail={points:Vec2[];half:number;left:number;right:number;top:number;bottom:number};
export type RegionalPropKind='oak'|'pine'|'rock'|'sapling'|'thicket'|'stump';
export interface RegionalProp extends Vec2 {id:string;kind:RegionalPropKind;width:number}
export interface RegionalBuilding extends Vec2 {id:'village'|'outskirts'|'yard';restorationId:string}
export interface RegionalGroundPlan {
 map:PlayableMap;floor:ReadonlySet<string>;trails:readonly PreparedTrail[];
 sites:readonly Landmark[];buildings:readonly RegionalBuilding[];
}
const cellKey=(x:number,y:number)=>x+':'+y;
export function isRegionalFloor(plan:RegionalGroundPlan,p:Vec2):boolean {
 return plan.floor.has(cellKey(Math.floor(p.x/CELL)*CELL,Math.floor(p.y/CELL)*CELL));
}
export function prepareRegionalGround(map:PlayableMap):RegionalGroundPlan {
 const floor=new Set<string>();
 for(let y=map.bounds.y;y<map.bounds.y+map.bounds.height;y+=CELL)
  for(let x=map.bounds.x;x<map.bounds.x+map.bounds.width;x+=CELL)
   if(walkableCell(map,x,y))floor.add(cellKey(x,y));
 const trails=map.paths.map(path=>{
  const points=pathPoints(map,path),half=(path.width??240)*.43;
  return {points,half,left:Math.min(...points.map(p=>p.x))-half*1.2,right:Math.max(...points.map(p=>p.x))+half*1.2,
   top:Math.min(...points.map(p=>p.y))-half*1.2,bottom:Math.max(...points.map(p=>p.y))+half*1.2};
 });
 const sites=landmarks(map);
 const buildings:RegionalBuilding[]=sites.filter(s=>s.restorationId&&(s.frame==='abandoned'||s.frame==='forge-ruined'))
   .map(s=>({id:s.place as 'village'|'outskirts'|'yard',x:s.x,y:s.y,restorationId:s.restorationId!}));
 return{map,floor,trails,sites,buildings};
}
export function regionalBuildingReady(building:RegionalBuilding,restored:readonly string[]):boolean{
 return restored.includes(building.restorationId);
}
export interface RegionalMaterial {earth:number;litter:number;moss:number;light:number;grain:number;floor:boolean}
/** Continuous world-space masks; no simulation RNG or camera-dependent seeds. */
export function regionalMaterial(plan:RegionalGroundPlan,p:Vec2,restored:readonly string[]):RegionalMaterial{
 const n=terrainNoise(p.x,p.y,95),grain=terrainNoise(p.x+219,p.y-311,31);
 const floor=isRegionalFloor(plan,p);let earth=0;
 if(floor){
  for(const trail of plan.trails){
   if(p.x<trail.left||p.x>trail.right||p.y<trail.top||p.y>trail.bottom)continue;
   earth=Math.max(earth,1-smooth(trail.half*.44,trail.half*(.94+n*.16),trailDistance(p,trail.points)));
  }
  for(const place of plan.map.places){
   const d=Math.hypot(p.x-place.x,p.y-place.y);
   if(d<155)earth=Math.max(earth,.68*(1-smooth(65,145+n*10,d)));
  }
 }
 const grove=smooth(.3,.82,terrainNoise(p.x-720,p.y+400,230));
 const litter=(floor?.10+grove*.27:.36+grove*.47)*(1-earth);
 let light=0;
 for(const building of plan.buildings){
  if(!regionalBuildingReady(building,restored))continue;
  light=Math.max(light,1-smooth(65,350,Math.hypot(p.x-building.x,p.y-building.y)));
 }
 return{earth,litter,moss:Math.max(0,1-earth-litter),light,grain,floor};
}
const sectionContains=(p:Vec2,left:number,top:number)=>p.x>=left&&p.x<left+SECTION&&p.y>=top&&p.y<top+SECTION;
/** Global lattice and half-open projected ownership: no duplicate roots at chunk seams. */
export function regionalProps(plan:RegionalGroundPlan,left:number,top:number):RegionalProp[]{
 const {map}=plan,corners=[inverseRegionProjection(left,top),inverseRegionProjection(left+SECTION,top),
 inverseRegionProjection(left+SECTION,top+SECTION),inverseRegionProjection(left,top+SECTION)];
 const step=CELL*1.5, x0=Math.max(-step*14,Math.floor(Math.min(...corners.map(p=>p.x))/step)*step-step),
 x1=Math.min(map.bounds.width+1600,Math.ceil(Math.max(...corners.map(p=>p.x))/step)*step+step),
 y0=Math.max(-step*14,Math.floor(Math.min(...corners.map(p=>p.y))/step)*step-step),
 y1=Math.min(map.bounds.height+1600,Math.ceil(Math.max(...corners.map(p=>p.y))/step)*step+step);
 const out:RegionalProp[]=[];
 for(let y=y0;y<y1;y+=step)for(let x=x0;x<x1;x+=step){
  const n=terrainNoise(x+719,y-139,71),j=terrainNoise(x-251,y+619,91);
  const at={x:x+40+(terrainNoise(x-138,y+72,31)-.5)*104,y:y+40+(terrainNoise(x+391,y+37,23)-.5)*104};
  if(isRegionalFloor(plan,at)||!sectionContains(project(at.x,at.y),left,top))continue;
  if(plan.sites.some(b=>Math.hypot(at.x-b.x,at.y-b.y)<Math.max(170,b.width*.88)))continue;
  if(waterDistance(map,at)<80)continue;
  const edge=[[-CELL,0],[CELL,0],[0,-CELL],[0,CELL],[-CELL,-CELL],[-CELL,CELL],[CELL,-CELL],[CELL,CELL]].some(([dx,dy])=>isRegionalFloor(plan,{x:at.x+dx,y:at.y+dy}));
  const grove=terrainNoise(x,y,280);
  if(grove<.26&&n<.4)continue;
  const kind:RegionalPropKind=edge?(n<.32?'rock':n<.75?'thicket':'stump'):(n<.18?'oak':n<.69?'pine':n<.88?'sapling':n<.94?'thicket':'rock');
  const nominal={oak:153,pine:155,rock:76,sapling:117,thicket:111,stump:70}[kind];
  out.push({...at,id:x+':'+y,kind,width:nominal*(.82+j*.33)});
 }
 return out;
}

// A shallow ford on the existing crossing. The source and deep reaches
// stay off the walkable floor. No new traversability or water physics.
// The marsh follows the south bank. Leave the ford and the spur to the ruins clear.
export function marshY(x:number){return 2710+34*Math.sin(x/107)+19*Math.sin(x/46);}
export function waterDistance(map:PlayableMap,p:Vec2){
 if(map.id!=='q11-adventure')return streamDistance(p);
 const x=Math.max(975,Math.min(2130,p.x));
 return Math.hypot(p.x-x,p.y-marshY(x));
}
export function streamX(y:number):number {
 return 1910+335*smooth(1800,2320,y)+42*Math.sin(y/83);
}
export function streamDistance(p:Vec2):number {
 if(p.y<1680||p.x<1600||p.x>2560)return Infinity;
 const y=Math.max(1770,p.y);
 const x=streamX(y);
 return Math.hypot(p.x-x,p.y-y);
}
