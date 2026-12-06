import {waterDistance,waterSection,waterOutline,type RiverShape} from './waterway.js';
import type { Rect, Vec2 } from './content.js';
import type { MeadowPlan } from './meadow-layout.js';

const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
function hash(x:number,y:number):number {
  let n=Math.imul(x,374761393)+Math.imul(y,668265263);n=Math.imul(n^(n>>>13),1274126177);
  return((n^(n>>>16))>>>0)/4294967295;
}
/** Fixed world-space fields, independent of camera, frame rate or simulation RNG. */
export function terrainNoise(x:number,y:number,scale:number):number {
  const u=x/scale,v=y/scale,ix=Math.floor(u),iy=Math.floor(v),fx=smooth(0,1,u-ix),fy=smooth(0,1,v-iy);
  const a=hash(ix,iy)*(1-fx)+hash(ix+1,iy)*fx,b=hash(ix,iy+1)*(1-fx)+hash(ix+1,iy+1)*fx;
  return a*(1-fy)+b*fy;
}
export function trailDistance(point:Vec2,points:readonly Vec2[]):number {
  let nearest=Infinity;
  for(let i=1;i<points.length;i++) {
    const a=points[i-1]!,b=points[i]!,dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    const t=length?clamp(((point.x-a.x)*dx+(point.y-a.y)*dy)/length):0;
    const px=point.x-a.x-dx*t,py=point.y-a.y-dy*t;nearest=Math.min(nearest,px*px+py*py);
  }
  return Math.sqrt(nearest);
}
export function rectDistance(p:Vec2,r:Rect):number {
  return Math.hypot(Math.max(r.x-p.x,0,p.x-r.x-r.width),Math.max(r.y-p.y,0,p.y-r.y-r.height));
}
export interface TerrainMaterial { earth:number; litter:number; moss:number; fade:number; water:boolean }
export function terrainMaterial(plan:MeadowPlan,p:Vec2,courtyard?:Vec2):TerrainMaterial {
  const b=plan.bounds,noise=terrainNoise(p.x,p.y,85);
  let earth=0;
  for(const trail of plan.trails) {
    // Soft ragged shoulders stay INSIDE the existing vegetation exclusion width.
    // Round distance caps also remove the old straight chopped trail endings.
    const distance=trailDistance(p,trail.points),half=trail.width*.46;
    earth=Math.max(earth,1-smooth(half*.56,half*(1.02+noise*.17),distance));
  }
  if(courtyard)earth=Math.max(earth,1-smooth(66,124+noise*14,Math.hypot(p.x-courtyard.x,(p.y-courtyard.y)*1.12)));
  if(plan.mode==='arena'&&plan.quiet) {
    const q=plan.quiet,wear=1-smooth(.5,1.3,Math.hypot((p.x-q.x)/q.radiusX,(p.y-q.y)/q.radiusY));
    earth=Math.max(earth,wear*.72);
  }
  const waterDistances=plan.water.map(r=>waterDistance(p,r));
  const bank=waterDistances.reduce((value,distance)=>Math.max(value,1-smooth(5,60,distance)),0);
  // Soil follows groves and the stream, not the rectangular movement guard.
  // Applying one brown material to every edge would turn the map into a plinth.
  const grove=smooth(.42,.82,terrainNoise(p.x+370,p.y,170));
  const litter=clamp(.06+grove*.5+bank*.46)*(1-earth);
  const radius=Math.hypot((p.x-b.x-b.width*.5)/(b.width*.72),(p.y-b.y-b.height*.5)/(b.height*.8));
  const clearing=1-smooth(.65+noise*.16,1.24+noise*.1,radius);
  // An organic meadow dissolves into forest soil well before its rectangular
  // corners. Trails/banks remain connected even near a protected bypass.
  const fade=Math.max(clearing,earth*.94,bank*.92)*(1-smooth(50,175,rectDistance(p,b)));
  return{earth,litter,moss:Math.max(0,1-earth-litter),fade,water:waterDistances.some(distance=>distance===0)};
}

/** Rendering uses the same authored banks as physical water. */
export const riverSection=waterSection;
export const riverOutline=waterOutline;
