import {arenaLayout} from './chapter-arenas.js';
import {waterSection,waterWalls,type RiverShape} from './waterway.js';
import { getDefinition, type Content, type Rect, type Vec2 } from './content.js';

export type MeadowFrame = 'tuft-low' | 'tuft-wide' | 'tuft-tall' | 'tuft-wild' | 'tuft-dry' | 'bank-grass';
export interface MeadowTrail { id: string; points: Vec2[]; width: number }
export interface MeadowClearing extends Vec2 { radius: number }
export interface MeadowPatch extends Vec2 { id: string; kind: 'shoulder' | 'bank' | 'prop' | 'edge'; radiusX: number; radiusY: number }
export interface MeadowPlan {
  mode: 'world' | 'arena'; zoneId: string; seed: number; limit: number; bounds: Rect;
  trails: MeadowTrail[]; blocked: Rect[]; water: RiverShape[]; clearings: MeadowClearing[];
  quiet?: Vec2 & { radiusX: number; radiusY: number };
  patches: MeadowPatch[];
}
export interface MeadowPlacement extends Vec2 {
  frame: MeadowFrame; scale: number; alpha: number; radius: number; patchId: string;
}

function seeded(seed: number): () => number {
  let value=seed>>>0;
  return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}

/** Shared with the actual trail painter, so vegetation respects the rendered curve. */
export function sampleTrail(control: readonly Vec2[]): Vec2[] {
  const result:Vec2[]=[];
  for(let i=0;i<control.length-1;i++) {
    const p0=control[Math.max(0,i-1)]!,p1=control[i]!,p2=control[i+1]!,p3=control[Math.min(control.length-1,i+2)]!;
    for(let step=0;step<8;step++) {
      const t=step/8,t2=t*t,t3=t2*t;
      const axis=(key:'x'|'y')=>.5*((2*p1[key])+(-p0[key]+p2[key])*t+(2*p0[key]-5*p1[key]+4*p2[key]-p3[key])*t2+(-p0[key]+3*p1[key]-3*p2[key]+p3[key])*t3);
      result.push({x:axis('x'),y:axis('y')});
    }
  }
  if(control.length)result.push({...control[control.length-1]!});
  return result;
}
function segmentDistance(point:Vec2,a:Vec2,b:Vec2):number {
  const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/length)):0;
  return Math.hypot(point.x-a.x-dx*t,point.y-a.y-dy*t);
}
function rectDistance(point:Vec2,rect:Rect):number {
  return Math.hypot(Math.max(rect.x-point.x,0,point.x-rect.x-rect.width),Math.max(rect.y-point.y,0,point.y-rect.y-rect.height));
}

/** Radius is a conservative visual ground footprint, never a physics collider. */
export function meadowPlacementAllowed(plan:MeadowPlan,point:Vec2,radius:number):boolean {
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y)||!Number.isFinite(radius)||radius<0)return false;
  const b=plan.bounds;
  if(point.x-radius<b.x||point.y-radius<b.y||point.x+radius>b.x+b.width||point.y+radius>b.y+b.height)return false;
  if(plan.blocked.some(rect=>rectDistance(point,rect)<=radius))return false;
  if(plan.clearings.some(clear=>Math.hypot(point.x-clear.x,point.y-clear.y)<clear.radius+radius))return false;
  if(plan.quiet) {
    const q=plan.quiet;
    if(((point.x-q.x)/(q.radiusX+radius))**2+((point.y-q.y)/(q.radiusY+radius))**2<1)return false;
  }
  for(const trail of plan.trails)for(let i=1;i<trail.points.length;i++) {
    // The painter's maximum half-width is .555 × 1.2 = .666 of trail.width.
    if(segmentDistance(point,trail.points[i-1]!,trail.points[i]!)<trail.width*.67+radius)return false;
  }
  return true;
}

function edgePatches(bounds:Rect):MeadowPatch[] {
  const result:MeadowPatch[]=[];
  for(const [index,fraction] of [.1,.32,.61,.88].entries())for(const far of [false,true]) {
    result.push({id:'edge-y-'+index+'-'+Number(far),kind:'edge',x:bounds.x+bounds.width*fraction,y:bounds.y+(far?bounds.height-65:65),radiusX:83,radiusY:43});
  }
  for(const [index,fraction] of [.2,.56,.84].entries())for(const far of [false,true]) {
    result.push({id:'edge-x-'+index+'-'+Number(far),kind:'edge',x:bounds.x+(far?bounds.width-67:67),y:bounds.y+bounds.height*fraction,radiusX:43,radiusY:75});
  }
  return result;
}
function shoulderPatches(trails:readonly MeadowTrail[]):MeadowPatch[] {
  const patches:MeadowPatch[]=[];
  for(const trail of trails)for(let i=4;i<trail.points.length-3;i+=8) {
    const p=trail.points[i]!,a=trail.points[i-1]!,b=trail.points[i+1]!,length=Math.hypot(b.x-a.x,b.y-a.y)||1;
    const offset=trail.width*.67+67;
    for(const side of [-1,1])patches.push({id:'shoulder-'+trail.id+'-'+i+'-'+side,kind:'shoulder',x:p.x-(b.y-a.y)/length*offset*side,y:p.y+(b.x-a.x)/length*offset*side,radiusX:62,radiusY:52});
  }
  return patches;
}

/** Read-only presentation plan. Restoration never plants grass on a newly open deck. */
export function worldMeadowPlan(content:Content,regionId:string):MeadowPlan {
  const region=getDefinition(content.regions,regionId),bounds={...region.zone.bounds};
  const restorations=content.restorations.filter(r=>r.regionId===regionId),encounters=content.encounters.filter(e=>e.regionId===regionId);
  const gate=region.gates.find(g=>restorations.some(r=>r.id===g.restorationId&&r.kind==='route'));
  const forge=restorations.find(r=>r.kind==='workshop'),crossing=gate?encounters.find(e=>e.restorationId===gate.restorationId):undefined;
  const bridge=gate?{x:gate.wall.x+gate.wall.width/2,y:gate.wall.y+gate.wall.height/2}:null;
  const main:Vec2[]=[{x:Math.max(bounds.x+40,region.zone.spawn.x-140),y:region.zone.spawn.y+35},{...region.zone.spawn}];
  if(crossing)main.push({x:(region.zone.spawn.x+crossing.x)/2,y:crossing.y-24},{x:crossing.x,y:crossing.y});
  if(bridge&&gate)main.push({x:gate.wall.x-45,y:bridge.y},bridge,{x:gate.wall.x+gate.wall.width+45,y:bridge.y});
  if(forge)main.push({x:forge.point.x-130,y:forge.point.y+25},{...forge.point});
  const trails:MeadowTrail[]=[{id:'main',points:sampleTrail(main),width:84}],water:RiverShape[]=[];
  const blocked=[...region.zone.walls.map(r=>({...r})),...region.gates.map(g=>({...g.wall}))];
  if(gate&&bridge) {
    const aligned=region.zone.walls.filter(r=>r.x===gate.wall.x&&r.width===gate.wall.width);
    const y=Math.min(gate.wall.y,...aligned.map(r=>r.y)),end=Math.max(gate.wall.y+gate.wall.height,...aligned.map(r=>r.y+r.height));
    const river:RiverShape=region.river?structuredClone(region.river):{x:gate.wall.x,y,width:gate.wall.width,height:end-y};water.push(river);blocked.push(...(region.river?waterWalls(river,{x:0,y:-1,width:1,height:1}):[{...river}]));
    // Protect the complete visual bridge deck and its approaches in both states.
    blocked.push({x:gate.wall.x-75,y:gate.wall.y-8,width:gate.wall.width+150,height:gate.wall.height+16});
    for(const [index,atY] of [bounds.y+(river.y-bounds.y)/2,river.y+river.height+(bounds.y+bounds.height-river.y-river.height)/2].entries()) {
      const endY=Math.min(bounds.y+bounds.height-45,Math.max(bounds.y+45,atY+(atY<bridge.y?85:-85)));
      trails.push({id:'bypass-'+index,width:27,points:sampleTrail([{x:river.x-145,y:endY},{x:river.x-45,y:atY},{x:river.x+river.width+45,y:atY},{x:river.x+river.width+145,y:endY}])});
    }
  }
  if(forge)blocked.push({x:forge.point.x-115,y:forge.point.y-95,width:230,height:190});
  const patches=[...shoulderPatches(trails),...edgePatches(bounds)];
  for(const river of water)for(let i=0;i<7;i++)for(const far of [false,true]){const y=river.y+35+i*(river.height-70)/6,section=waterSection(river,y);patches.push({id:'bank-'+i+'-'+Number(far),kind:'bank',x:far?section.right+61:section.left-61,y,radiusX:28,radiusY:45});}
  if(forge)for(let i=0;i<6;i++) {
    const angle=i*Math.PI/3;
    patches.push({id:'forge-edge-'+i,kind:'prop',x:forge.point.x+Math.cos(angle)*178,y:forge.point.y+Math.sin(angle)*155,radiusX:50,radiusY:43});
  }
  return{mode:'world',zoneId:regionId,seed:70932,limit:220,bounds,trails,water,blocked,
    clearings:[{...region.zone.spawn,radius:80},...encounters.map(e=>({x:e.x,y:e.y,radius:82}))],patches};
}

export function arenaMeadowPlan(content:Content,encounterId:string):MeadowPlan {
  const encounter=getDefinition(content.encounters,encounterId),arena=getDefinition(content.arenas,encounter.arenaId),zone=arena.zone,bounds={...zone.bounds};
  const layout=arenaLayout(arena.id);
  const route=layout?.water??(getDefinition(content.restorations,encounter.restorationId).kind==='route');
  const centre={x:bounds.x+bounds.width*.54,y:bounds.y+bounds.height*.55};
  const entry=[{x:bounds.x+35,y:zone.spawn.y+35},{...zone.spawn},{x:centre.x-65,y:zone.spawn.y+22},{x:centre.x+130,y:centre.y+20}];
  const trails=layout?.trails.map(([width,coords],i)=>({
    width,id:'track-'+i,points:sampleTrail(Array.from({length:coords.length/2},(_,j)=>({x:coords[j*2]!,y:coords[j*2+1]!})))
  }))??[{id:'entry',points:sampleTrail(entry),width:72}];
  const east=bounds.x+bounds.width, north=bounds.y-40, south=bounds.y+bounds.height+40;
  const water:RiverShape[]=route?[{x:east,y:north,width:120,height:south-north}]:[];
  if(layout&&water[0]){
    // Recessed pool beyond the movement boundary. Both ends close among reeds.
    water[0].knots=[
      {y:north,centre:east+86,width:0},{y:north+102,centre:east+72,width:106},
      {y:north+310,centre:east+87,width:161},{y:south-208,centre:east+59,width:98},
      {y:south-85,centre:east+80,width:129},{y:south,centre:east+85,width:0}
    ];
  }
  const patches=[...edgePatches(bounds),...shoulderPatches(trails)];
  for(const [index,wall] of zone.walls.entries())for(const side of [-1,1])patches.push({id:'wall-edge-'+index+'-'+side,kind:'prop',x:wall.x+wall.width/2+side*(wall.width/2+65),y:wall.y+wall.height/2,radiusX:38,radiusY:65});
  if(route)for(let i=0;i<5;i++)patches.push({id:'river-edge-'+i,kind:'bank',x:bounds.x+bounds.width-62,y:bounds.y+65+i*(bounds.height-130)/4,radiusX:28,radiusY:52});
  return{mode:'arena',zoneId:arena.id,seed:layout?.seed??(route?7183:7184),limit:120,bounds,trails,water,blocked:[...zone.walls.map(r=>({...r})),...water.map(r=>({...r}))],
    clearings:[{...zone.spawn,radius:92},...encounter.enemySpawns.map(e=>({x:e.x,y:e.y,radius:100}))],
    quiet:{...centre,radiusX:bounds.width*.29,radiusY:bounds.height*.27},patches};
}

function frameFor(kind:MeadowPatch['kind'],random:()=>number,arena:boolean):MeadowFrame {
  const value=random();
  if(kind==='bank')return value<.5?'bank-grass':value<.73?'tuft-low':value<.9?'tuft-wide':'tuft-wild';
  // The wild silhouette is taller: keep it off ordinary route shoulders and
  // use it sparingly at arena edges/props, outside the quiet fighting space.
  if(kind==='shoulder')return value<.42?'tuft-low':value<.78?'tuft-wide':'tuft-dry';
  if(arena)return value<.18?'tuft-wild':value<.54?'tuft-wide':value<.85?'tuft-low':'tuft-dry';
  if(value<.24)return 'tuft-tall';
  return value<.44?'tuft-wild':value<.7?'tuft-wide':value<.88?'tuft-low':'tuft-dry';
}

/** Deterministic clusters with bounded work; congested plans return fewer plants. */
export function placeMeadow(plan:MeadowPlan):MeadowPlacement[] {
  if(!Number.isSafeInteger(plan.limit)||plan.limit<=0||!plan.patches.length)return[];
  const random=seeded(plan.seed),result:MeadowPlacement[]=[];
  for(let attempt=0;attempt<plan.limit*40&&result.length<plan.limit;attempt++) {
    const patch=plan.patches[attempt%plan.patches.length]!;
    const scale=plan.mode==='arena'?.72+random()*.22:.78+random()*.29;
    const radius=35*scale,angle=random()*Math.PI*2,distance=(random()+random())*.5;
    const point={x:patch.x+Math.cos(angle)*distance*patch.radiusX,y:patch.y+Math.sin(angle)*distance*patch.radiusY};
    if(!meadowPlacementAllowed(plan,point,radius))continue;
    if(result.some(other=>Math.hypot(other.x-point.x,other.y-point.y)<(other.radius+radius)*.34))continue;
    result.push({...point,frame:frameFor(patch.kind,random,plan.mode==='arena'),scale,alpha:.88+random()*.12,radius,patchId:patch.id});
  }
  return result;
}
