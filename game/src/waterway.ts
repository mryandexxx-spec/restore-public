import type {Rect,Vec2} from './content.js';

export interface RiverShape extends Rect { knots?:Array<{y:number;centre:number;width:number}> }
/** Monotone smooth interpolation avoids overshooting a bridge or a dry bypass. */
export function waterSection(r:RiverShape,y:number):{left:number;right:number} {
  if(!r.knots?.length)return{left:r.x,right:r.x+r.width};
  const knots=r.knots;
  let a=knots[0]!,b=a;
  for(let i=1;i<knots.length;i++){b=knots[i]!;if(y<=b.y)break;a=b;}
  const t=Math.max(0,Math.min(1,(y-a.y)/(b.y-a.y||1))),s=t*t*(3-2*t);
  const centre=a.centre+(b.centre-a.centre)*s,width=a.width+(b.width-a.width)*s;
  return{left:centre-width/2,right:centre+width/2};
}
export function waterOutline(r:RiverShape):Vec2[] {
  const steps=Math.ceil(r.height/4),left:Vec2[]=[],right:Vec2[]=[];
  for(let i=0;i<=steps;i++){const y=r.y+r.height*i/steps,s=waterSection(r,y);left.push({x:s.left,y});right.push({x:s.right,y});}
  return[...left,...right.reverse()];
}
export function waterDistance(p:Vec2,r:RiverShape):number {
  const y=Math.max(r.y,Math.min(r.y+r.height,p.y)),s=waterSection(r,y);
  return Math.hypot(Math.max(s.left-p.x,0,p.x-s.right),p.y-y);
}
/** Conservative low steps share the painted profile; no passable water slivers. */
export function waterWalls(r:RiverShape,crossing:Rect):Rect[] {
  const walls:Rect[]=[];
  const cuts=[r.y,r.y+r.height,...(r.knots??[]).map(k=>k.y),crossing.y,crossing.y+crossing.height].filter(y=>y>=r.y&&y<=r.y+r.height);
  for(let y=r.y;y<r.y+r.height;y+=8)cuts.push(y);
  const ys=[...new Set(cuts)].sort((a,b)=>a-b);
  for(let i=1;i<ys.length;i++) {
    const y=ys[i-1]!,end=ys[i]!,samples=[waterSection(r,y),waterSection(r,(y+end)/2),waterSection(r,end)];
    const left=Math.min(...samples.map(s=>s.left)),right=Math.max(...samples.map(s=>s.right));
    if(y>=crossing.y&&end<=crossing.y+crossing.height) {
      if(left<crossing.x)walls.push({x:left,y,width:crossing.x-left,height:end-y});
      if(right>crossing.x+crossing.width)walls.push({x:crossing.x+crossing.width,y,width:right-crossing.x-crossing.width,height:end-y});
    }else walls.push({x:left,y,width:right-left,height:end-y});
  }
  return walls;
}
