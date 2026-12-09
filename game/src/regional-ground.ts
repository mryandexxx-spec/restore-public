import type { Vec2 } from './content.js';
import { CELL, SECTION, pathPoints, walkableCell, type PlayableMap } from './graybox-layout.js';
import { project, ISO_X, ISO_Y } from './projection.js';
import { terrainNoise, trailDistance } from './terrain-layout.js';

export const inverseRegionProjection=(x:number,y:number):Vec2=>({
 x:(x/ISO_X+y/ISO_Y)/2,y:(y/ISO_Y-x/ISO_X)/2
});
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
type PreparedTrail={points:Vec2[];half:number;left:number;right:number;top:number;bottom:number};
export type RegionalPropKind='pine'|'rock'|'sapling'|'thicket'|'stump';
export interface RegionalProp extends Vec2 {id:string;kind:RegionalPropKind;width:number}
export interface RegionalBuilding extends Vec2 {id:'village'|'yard';restorationId:string}
export interface RegionalGroundPlan {
 map:PlayableMap;floor:ReadonlySet<string>;trails:readonly PreparedTrail[];
 buildings:readonly RegionalBuilding[];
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
 const buildings:RegionalBuilding[]=[];
 // Reuse the accepted ruined/restored building pair for a first state-driven
 // composition. Anchor on actual non-walkable cells outside the clearing.
 for(const id of ['village','yard'] as const){
  const at=map.places.find(p=>p.id===id);if(!at)continue;
  const candidates=[[-280,-280],[280,-280],[-280,280],[280,280],[-360,0],[360,0],[0,-360],[0,360]];
  for(const [dx,dy] of candidates){
   const x=at.x+dx,y=at.y+dy;
   if(x<map.bounds.x+CELL||y<map.bounds.y+CELL||x>=map.bounds.x+map.bounds.width-CELL||y>=map.bounds.y+map.bounds.height-CELL)continue;
   if(floor.has(cellKey(Math.floor(x/CELL)*CELL,Math.floor(y/CELL)*CELL)))continue;
   buildings.push({id,x,y,restorationId:id==='village'?'q11-r1':'q11-r5'});break;
  }
 }
 return{map,floor,trails,buildings};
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
 const step=CELL*2, x0=Math.max(map.bounds.x,Math.floor(Math.min(...corners.map(p=>p.x))/step)*step-step),
 x1=Math.min(map.bounds.x+map.bounds.width,Math.ceil(Math.max(...corners.map(p=>p.x))/step)*step+step),
 y0=Math.max(map.bounds.y,Math.floor(Math.min(...corners.map(p=>p.y))/step)*step-step),
 y1=Math.min(map.bounds.y+map.bounds.height,Math.ceil(Math.max(...corners.map(p=>p.y))/step)*step+step);
 const out:RegionalProp[]=[];
 for(let y=y0;y<y1;y+=step)for(let x=x0;x<x1;x+=step){
  const n=terrainNoise(x+719,y-139,71),j=terrainNoise(x-251,y+619,91);
  const at={x:x+40+(n-.5)*36,y:y+40+(j-.5)*36};
  if(isRegionalFloor(plan,at)||!sectionContains(project(at.x,at.y),left,top))continue;
  if(plan.buildings.some(b=>Math.hypot(at.x-b.x,at.y-b.y)<170))continue;
  const edge=[[-CELL,0],[CELL,0],[0,-CELL],[0,CELL],[-CELL,-CELL],[-CELL,CELL],[CELL,-CELL],[CELL,CELL]].some(([dx,dy])=>isRegionalFloor(plan,{x:at.x+dx,y:at.y+dy}));
  const grove=terrainNoise(x,y,280);
  if(grove<.28&&n<.45)continue;
  const kind:RegionalPropKind=edge?(n<.32?'rock':n<.75?'thicket':'stump'):(n<.56?'pine':n<.77?'sapling':n<.94?'thicket':'rock');
  const nominal={pine:145,rock:62,sapling:87,thicket:85,stump:65}[kind];
  out.push({...at,id:x+':'+y,kind,width:nominal*(.83+j*.34)});
 }
 return out;
}
