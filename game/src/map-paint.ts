import type Phaser from 'phaser';
import type {Content,Vec2} from './content.js';
import {extent,camera} from './cartography.js';
import {pathPoints,type PlayableMap,walkableCell,CELL} from './graybox-layout.js';
import {worldMeadowPlan} from './meadow-layout.js';
import {waterOutline} from './waterway.js';
import {marshY,streamX} from './regional-ground.js';
import {getWorldAsset} from './world-assets.js';
import {siteFrames,landmarks,visibleLandmarks} from './regional-sites.js';

type Pen=CanvasRenderingContext2D;
export function stroke(c:Pen,points:Vec2[],width:number,ink:string,fill=false){
 c.beginPath();for(const p of points)c.lineTo(p.x,p.y);
 if(fill){c.closePath();c.fillStyle=ink;c.fill();}
 else{c.strokeStyle=ink;c.lineWidth=width;c.stroke();}
}
export function oval(c:Pen,x:number,y:number,w:number,h:number,ink:string){
 c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=ink;c.fill();
}

// One relief per active region. Never create a second Phaser camera or fetch art.
export function paintLand(sheet:HTMLCanvasElement,map:PlayableMap,content:Content,restored:readonly string[],textures:Phaser.Textures.TextureManager){
 const b=map.bounds,e=extent(b),k=1080/e.width;
 sheet.width=1240;sheet.height=700;
 // This surface is a source for thousands of small readbacks. Keep its
 // raster local to the 2D compositor instead of stalling the WebGL scene.
 const c=sheet.getContext('2d',{willReadFrequently:true})!,{at}=camera({x:e.x+e.width/2,y:e.y+e.height/2},sheet.width,sheet.height,k);
 const valley=map.id==='borderland',adventure=map.id==='q11-adventure';
 const meadow=valley?worldMeadowPlan(content,map.id):null;
 let seed=34177;
 const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 c.lineJoin=c.lineCap='round';
 const stamp=(id:string,x:number,y:number,width:number,foot=.85)=>{
  const frame=siteFrames[id as keyof typeof siteFrames];
  const key=getWorldAsset(frame?'lesorechye':id).key;
  if(!textures.exists(key))return;
  const image=textures.get(key).getSourceImage() as HTMLImageElement;
  const [sx,sy,w,h]=frame??[0,0,image.width,image.height];
  const height=width*h/w;
  c.drawImage(image,sx,sy,w,h,x-width/2,y-foot*height,width,height);
 };
 const corners=[at(b),at({x:b.x+b.width,y:b.y}),at({x:b.x+b.width,y:b.y+b.height}),at({x:b.x,y:b.y+b.height})];
 c.save();stroke(c,corners,0,adventure?'#44664d':valley?'#aab560':'#728848',true);c.clip();
 // Broken washes and small hatch marks distinguish meadow, deep wood and scree.
 for(let i=0;i<4200;i++){
  const w=rng()*42+3;
  oval(c,rng()*sheet.width,rng()*sheet.height,w,w*.52,rng()<.57?'#ffdb7519':'#113e3826');
 }
 const trails=meadow?.trails.map(t=>({p:t.points.map(at),w:t.width*k*.34}))??
  map.paths.filter(t=>t.id!=='final-seal').map(t=>({p:pathPoints(map,t).map(at),w:(t.width??240)*k*.36}));
 for(const [ratio,ink] of [[3.3,'#e4ce6f66'],[1.46,'#523d2b'],[1.26,'#d7a563'],[.82,'#ffe5a0']] as const)
  for(const t of trails)stroke(c,t.p,t.w*ratio,ink);
 for(let i=0;i<5700;i++){
  const x=rng()*1240,y=rng()*700;
  oval(c,x,y,1+rng()*4,1,rng()<.6?'#3c2a2433':'#fff7b65c');
 }
 const pools=meadow?meadow.water.map(w=>waterOutline(w).map(at)):[];
 if(!valley){
  const bank=(side:number)=>Array.from({length:101},(_,i)=>{
   const d=(adventure?975:1770)+i*(adventure?11.55:11.1);
   const shift=side*(adventure?90+55*Math.sin(i*Math.PI/100):67)+rng()*27;
   return at(adventure?{x:d,y:marshY(d)+shift}:{x:streamX(d)+shift,y:d});
  });
  pools.push([...bank(-1),...bank(1).reverse()]);
 }
 for(const pool of pools){
  stroke(c,[...pool,pool[0]!],10,'#e9cd83');stroke(c,[...pool,pool[0]!],5,'#384b39');
  c.save();stroke(c,pool,0,adventure?'#467e72':'#428d9a',true);c.clip();
  const xs=pool.map(p=>p.x),ys=pool.map(p=>p.y);
  const x0=Math.min(...xs),y0=Math.min(...ys);
  for(let i=0;i<1900;i++)oval(c,x0+rng()*(Math.max(...xs)-x0),y0+rng()*(Math.max(...ys)-y0),rng()*10+1,rng()*1.7,i%2?'#e7ffdb94':'#113c5744');
  c.restore();
 }
 c.restore();
 stroke(c,[...corners,corners[0]!],3,'#674b31');
 const trees:Array<Vec2&{id:string;w:number}>=[];
 // No rendering of the concealed branch until it has actually been found.
 for(let x=0;x<b.width;x+=valley?36:CELL)for(let y=0;y<b.height;y+=valley?36:CELL){
  if(valley?Math.min(x,b.width-x,y,b.height-y)>42||Math.abs(y-b.height/2)<74||Math.abs(x-b.width/2)<172:
     walkableCell(map,x,y))continue;
  const cell=valley?36:CELL,point={x:b.x+x+rng()*cell,y:b.y+y+rng()*cell};
  if(!valley&&(adventure?point.x>900&&point.x<2230&&Math.abs(point.y-marshY(point.x))<170:
     point.y>1670&&Math.abs(point.x-streamX(point.y))<123))continue;
  const p=at(point),scree=!valley&&point.x>3600;
  if(rng()<.22)continue;
  const id=scree&&rng()<.66?'rock':rng()<.60?'pine':'oak';
  trees.push({...p,id,w:(valley?1.6:1)*(id==='pine'?18+rng()*18:25+rng()*21)});
 }
 for(const p of trees.sort((a,b)=>a.y-b.y)){
  oval(c,p.x,p.y,p.w*.5,6,'#21311da6');stamp(p.id,p.x,p.y,p.w);
 }
 if(valley){
  for(const site of content.restorations.filter(r=>r.regionId===map.id)){
   const a=at(site.point),bridge=site.kind==='route';
   stamp((bridge?'bridge':'forge')+(restored.includes(site.id)?'-ready':'-ruined'),a.x,a.y,bridge?165:152,bridge?.485:.82);
  }
 }else{
  const sites=visibleLandmarks(landmarks(map),restored);
  for(const place of map.places){
   const {x,y}=at(place),id=place.id;
   const frames=sites.filter(s=>s.place===id&&s.frame!=='farmer'&&s.frame!=='weaver');
   oval(c,x,y,38,17,'#d9b86699');
   if(id==='ford'){
    for(let i=-2;i<=2;i++)oval(c,x+i*8,y+i*4,5,3,'#ffe7ba');
    continue;
   }
   if(id==='lair')stamp('arch',x+8,y-7,91);
   if(id==='village')stamp('home',x+23,y-13,65);
   if(id==='source')oval(c,x,y,30,11,'#57d6dc');
   if(frames[1])stamp(frames[1].frame,x-25,y-4,46);
   if(frames[0])stamp(frames[0].frame,x,y-1,id==='yard'?93:74);
  }
 }
 return k;
}

export function rose(c:Pen,x:number,y:number){
 c.save();c.translate(x,y);
 c.strokeStyle='#795126';c.lineWidth=1;
 for(const r of [14,18]){c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();}
 c.rotate(-Math.atan(.5));
 for(let i=0;i<8;i++){
  const h=i%2?13:23;
  stroke(c,[{x:0,y:-4},{x:h,y:0},{x:0,y:4}],0,i?'#61452d':'#ac3524',true);
  stroke(c,[{x:0,y:0},{x:h-2,y:0},{x:0,y:3}],0,'#ffecaa',true);
  c.rotate(Math.PI/4);
 }
 c.restore();c.fillStyle='#74291a';c.font='bold 13px Georgia';c.fillText('С',x+23,y-13);
}

export function marker(c:Pen,p:Vec2,angle:number){
 c.save();c.translate(p.x,p.y);c.rotate(angle);
 oval(c,0,0,9,9,'#122c36');oval(c,0,0,7.5,7.5,'white');
 const arrow=[{x:14,y:0},{x:-5,y:6},{x:-2,y:0},{x:-5,y:-6},{x:14,y:0}];
 stroke(c,arrow,3,'#083646');stroke(c,arrow,0,'#00e7ed',true);
 c.restore();
}
export function lock(c:Pen,p:Vec2,closed:boolean,mini:boolean){
 c.save();c.translate(p.x,p.y);if(mini)c.scale(.77,.77);
 oval(c,0,0,8,8,'#ffeebc');oval(c,0,0,7,7,closed?'#842527':'#126455');
 c.strokeStyle=c.fillStyle='#fff5cb';c.lineWidth=1.6;
 if(closed){
  c.beginPath();c.arc(0,0,3,Math.PI,0);c.stroke();c.fillRect(-3.7,-.5,7.4,4.7);
 }else stroke(c,[{x:-3,y:0},{x:-1,y:3},{x:4,y:-3}],2,'#fff5cb');
 c.restore();
}
