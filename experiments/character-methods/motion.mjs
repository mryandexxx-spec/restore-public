export const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
export const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
export function ik(root,tip,a,b,bend=-1){
 const dx=tip.x-root.x,dy=tip.y-root.y,d=Math.hypot(dx,dy),reach=clamp(d,Math.abs(a-b)+.001,a+b-.001),ux=d?dx/d:1,uy=d?dy/d:0;
 const along=(a*a-b*b+reach*reach)/(2*reach),height=Math.sqrt(Math.max(0,a*a-along*along));
 return {joint:{x:root.x+ux*along-uy*height*bend,y:root.y+uy*along+ux*height*bend},tip:{x:root.x+ux*reach,y:root.y+uy*reach}};
}
export function walkFoot(time,offset=0){const phase=(time*1.05+offset)%1,stance=.62,stride=34;
 if(phase<stance)return{x:stride/2-phase/stance*stride,y:0,planted:true};
 const t=(phase-stance)/(1-stance);return{x:-stride/2+smooth(t)*stride,y:-Math.sin(t*Math.PI)*12,planted:false};}
export function circleContact(a,b,c,r){const dx=b.x-a.x,dy=b.y-a.y,fx=a.x-c.x,fy=a.y-c.y,A=dx*dx+dy*dy,C=fx*fx+fy*fy-r*r;if(C<=0)return 0;if(A<1e-12)return null;const B=2*(fx*dx+fy*dy),D=B*B-4*A*C;if(D<0)return null;const t=(-B-Math.sqrt(D))/(2*A);return t>=0&&t<=1?t:null;}
export function rectContact(a,b,r){let enter=0,exit=1;for(const axis of ['x','y']){const d=b[axis]-a[axis],min=r[axis],max=min+(axis==='x'?r.width:r.height);if(Math.abs(d)<1e-9){if(a[axis]<min||a[axis]>max)return null;continue;}let u=(min-a[axis])/d,v=(max-a[axis])/d;if(u>v)[u,v]=[v,u];enter=Math.max(enter,u);exit=Math.min(exit,v);if(enter>exit)return null;}return enter>=0&&enter<=1?enter:null;}
export function advanceProjectile(p,dt,target,wall){const next={x:p.x+p.vx*dt,y:p.y+p.vy*dt},hit=circleContact(p,next,target,19),block=wall?rectContact(p,next,wall):null;
 const result=block!==null&&(hit===null||block<=hit)?'wall':hit!==null?'hit':null;const t=result==='wall'?block:result==='hit'?hit:1;
 return{...p,x:p.x+(next.x-p.x)*t,y:p.y+(next.y-p.y)*t,age:p.age+dt,result:result??(p.age+dt>2.5?'miss':null)};
}
export function aimProjectile(kind,from,to){const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy)||1,speed=kind==='bow'?205:165;return{kind,...from,vx:dx/len*speed,vy:dy/len*speed,age:0};}
