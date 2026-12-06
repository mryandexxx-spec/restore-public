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
    nearest=Math.min(nearest,Math.hypot(point.x-a.x-dx*t,point.y-a.y-dy*t));
  }
  return nearest;
}
export function rectDistance(p:Vec2,r:Rect):number {
  return Math.hypot(Math.max(r.x-p.x,0,p.x-r.x-r.width),Math.max(r.y-p.y,0,p.y-r.y-r.height));
}
export interface TerrainMaterial { earth:number; litter:number; moss:number; fade:number; water:boolean }
export function terrainMaterial(plan:MeadowPlan,p:Vec2,courtyard?:Vec2):TerrainMaterial {
  const b=plan.bounds,outside=rectDistance(p,b),noise=terrainNoise(p.x,p.y,85);
  let earth=0;
  for(const trail of plan.trails) {
    // Soft ragged shoulders stay INSIDE the existing vegetation exclusion width.
    // Round distance caps also remove the old straight chopped trail endings.
    const distance=trailDistance(p,trail.points),half=trail.width*.46;
    earth=Math.max(earth,1-smooth(half*.56,half*(1.02+noise*.17),distance));
  }
  if(courtyard)earth=Math.max(earth,1-smooth(66,124+noise*14,Math.hypot(p.x-courtyard.x,(p.y-courtyard.y)*1.12)));
  const edge=Math.min(p.x-b.x,b.x+b.width-p.x,p.y-b.y,b.y+b.height-p.y);
  const bank=plan.water.reduce((value,r)=>Math.max(value,1-smooth(5,60,rectDistance(p,r))),0);
  const litter=clamp((1-smooth(0,145,edge))*.7+bank*.5+terrainNoise(p.x+370,p.y,170)*.26)*(1-earth);
  return{earth,litter,moss:Math.max(0,1-earth-litter),fade:1-smooth(30,170,outside),water:plan.water.some(r=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height)};
}

/** Both shores stay inside the EXISTING blocked river. Ends preserve both bypasses. */
export function riverSection(r:Rect,y:number):{left:number;right:number} {
  const t=clamp((y-r.y)/r.height),end=Math.sin(Math.PI*t),margin=Math.min(r.width*.19,5+Math.sin(y*.037)*2+Math.cos(y*.019)*1.4+(1-end)*5);
  return{left:r.x+margin,right:r.x+r.width-margin*.85};
}
export function riverOutline(r:Rect):Vec2[] {
  const count=Math.max(2,Math.ceil(r.height/9)),left:Vec2[]=[],right:Vec2[]=[];
  for(let i=0;i<=count;i++){const y=r.y+r.height*i/count,section=riverSection(r,y);left.push({x:section.left,y});right.push({x:section.right,y});}
  return[...left,...right.reverse()];
}
