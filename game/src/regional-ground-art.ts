import {grassFrame, GRASS_TEXTURE} from './grass-assets.js';
import {getWorldAsset} from './world-assets.js';
import {project} from './projection.js';
import type Phaser from 'phaser';
import { SECTION } from './graybox-layout.js';
import { LANDSCAPE_TEXTURE, landscapeFrame } from './landscape-assets.js';
import { terrainNoise } from './terrain-layout.js';
import { inverseRegionProjection, isRegionalFloor, waterDistance, marshY, streamX, regionalMaterial, type RegionalGroundPlan } from './regional-ground.js';

/** Reuse the existing painted material atlas inside each bounded section.
 * The low-resolution masks have a one-sample apron so interpolation is
 * consistent across neighbours. The brush lattice is globally aligned.
 * Only the final 512px canvas is resident in Phaser; scratch canvases are released.
 */
export function bakeRegionalGround(scene:Phaser.Scene,ctx:CanvasRenderingContext2D,
 plan:RegionalGroundPlan,left:number,top:number,restored:readonly string[]):void {
 const pitch=8, apron=pitch, side=SECTION/pitch+2;
 const low=document.createElement('canvas'),detail=document.createElement('canvas'),mask=document.createElement('canvas');
 low.width=mask.width=side;low.height=mask.height=side;
 detail.width=detail.height=SECTION;
 try{
  const lc=low.getContext('2d')!,dc=detail.getContext('2d')!,mc=mask.getContext('2d')!;
  const base=lc.createImageData(side,side),alpha=[new Uint8ClampedArray(side*side),new Uint8ClampedArray(side*side),new Uint8ClampedArray(side*side)];
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
   const p=inverseRegionProjection(left-apron+(i+.5)*pitch,top-apron+(j+.5)*pitch),m=regionalMaterial(plan,p,restored),k=j*side+i;
   const shade=terrainNoise(p.x,p.y,175);
   const moss=[53+22*shade,73+24*shade,47+17*shade],litter=[79+12*m.grain,70+9*m.grain,47+9*m.grain],earth=[136+17*m.grain,118+14*m.grain,82+12*m.grain];
   const warm=[34,24,5];
   const forest=plan.map.id==='q11-adventure';
   if(forest){
     const marsh=Math.max(0,1-Math.abs(p.y-2530)/540),violet=Math.min(1,Math.max(0,(p.x-3380)/700));
     moss[0]!-=15; moss[2]!+=8+24*marsh;
     earth[0]!-=21*marsh; earth[2]!+=22*marsh+28*violet;earth[1]!-=19*violet;
     litter[2]!+=18+18*violet;
   }
   const d=waterDistance(plan.map,p)+9*(m.grain-.5);
   const wet=Math.min(1,Math.max(0,(67-d)/18));
   const shoal=m.floor?Math.max(0,1-Math.abs(p.y-2240)/172):0;
   const water=[32+33*m.grain+56*shoal,82+43*shade+53*shoal,86+40*shade+37*shoal];
   for(let c=0;c<3;c++)base.data[k*4+c]=Math.round(wet*water[c]+(1-wet)*(moss[c]*m.moss+litter[c]*m.litter+earth[c]*m.earth+warm[c]*m.light));
   base.data[k*4+3]=255;
   alpha[0][k]=Math.round(m.moss*178*(1-.82*wet));alpha[1][k]=Math.round(m.litter*178*(1-.82*wet));alpha[2][k]=Math.round(m.earth*178*(1-.82*wet));
  }
  lc.putImageData(base,0,0);
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(low,-apron,-apron,SECTION+2*apron,SECTION+2*apron);
  const source=scene.textures.get(LANDSCAPE_TEXTURE).getSourceImage() as HTMLImageElement;
  const pixels=mc.createImageData(side,side);pixels.data.fill(255);
  for(const [index,id] of (['moss','litter','earth'] as const).entries()){
   const frame=landscapeFrame(id);
   dc.globalCompositeOperation='source-over';dc.clearRect(0,0,SECTION,SECTION);
   for(let k=0;k<side*side;k++)pixels.data[k*4+3]=alpha[index][k];
   mc.putImageData(pixels,0,0);
   // Max brush width below is 182; a 160px apron covers every intersecting footprint.
   // Fixed order and positions make clipping independent of the current camera.
   const spacing=82,margin=160;
   for(let wy=Math.floor((top-margin)/spacing)*spacing;wy<top+SECTION+margin;wy+=spacing)
    for(let wx=Math.floor((left-margin)/spacing)*spacing;wx<left+SECTION+margin;wx+=spacing){
     const n=terrainNoise(wx+index*211,wy,39),j=terrainNoise(wx,wy+319,43),w=138+n*44,h=w*frame.height/frame.width;
     const x=wx+(n-.5)*48,y=wy+(j-.5)*38;
     dc.globalAlpha=.67;
     dc.drawImage(source,frame.x,frame.y,frame.width,frame.height,x-left-w/2,y-top-h/2,w,h);
    }
   dc.globalAlpha=1;dc.globalCompositeOperation='destination-in';
   dc.drawImage(mask,-apron,-apron,SECTION+2*apron,SECTION+2*apron);
   ctx.drawImage(detail,0,0);
  }
  // Shore plants and small tufts use the same padded coordinates in both
  // neighbours. They are part of the floor, never extra display objects.
  const grass=scene.textures.get(GRASS_TEXTURE).getSourceImage() as HTMLImageElement;
  const rock=scene.textures.get(getWorldAsset('rock').key).getSourceImage() as HTMLImageElement;
  ctx.save();ctx.translate(-left,-top);
  function tuft(x:number,y:number,id:string,width:number){
   const f=grassFrame(id),r=f.rect,h=width*r.height/r.width;
   ctx.drawImage(grass,r.x,r.y,r.width,r.height,x-width*f.anchorX,y-h*f.anchorY,width,h);
  }
  ctx.globalAlpha=.78;
  for(let y=Math.floor((top-60)/44)*44;y<top+SECTION+60;y+=44){
   for(let x=Math.floor((left-60)/44)*44;x<left+SECTION+60;x+=44){
    const n=terrainNoise(x-28,y,31),j=terrainNoise(x+79,y-120,35);
    if(n<.58)continue;
    const px=x+32*(j-.5),py=y+29*(n-.5),p=inverseRegionProjection(px,py);
    const m=regionalMaterial(plan,p,restored);
    if(m.earth>.32||waterDistance(plan.map,p)<78)continue;
    tuft(px,py,j<.45?'tuft-wide':'tuft-low',18+16*j);
   }
  }
  ctx.globalAlpha=1;
  if(plan.map.id==='q11-adventure'){
   for(let x=975;x<=2130;x+=14){
    const y=marshY(x),n=terrainNoise(x,y,24),p=project(x,y);
    ctx.fillStyle='rgba(190,243,216,.45)';ctx.fillRect(p.x+18*n,p.y,5+n*17,1+n);
    for(const side of [-1,1]){
     const bank=project(x,y+side*(52+8*n));
     if(n>.49)tuft(bank.x,bank.y,'bank-grass',23+n*26);
    }
   }
  }else for(let y=1760;y<3200;y+=13) {
   const x=streamX(y),center=project(x,y);
   if(center.x<left-130||center.x>left+SECTION+130||center.y<top-100||center.y>top+SECTION+100)continue;
   const n=terrainNoise(x,y,13),px=center.x+(n-.5)*53,py=center.y;
   ctx.fillStyle='rgba(201,238,211,.46)';
   ctx.fillRect(px,py,4+n*15,1+n);
   // Flat cobbles sit in the ford. Taller reeds grow only on blocked banks.
   if(y>2070&&y<2380)ctx.drawImage(rock,px-11,py-5,16+n*12,7+7*n);
   for(const side of [-1,1]){
    const edge=x+side*(65+12*n),p=project(edge,y);
    if(isRegionalFloor(plan,{x:edge,y}))continue;
    if(n>.62)tuft(p.x,p.y,'bank-grass',26+22*n);
    else if(n<.36)ctx.drawImage(rock,p.x-10,p.y-8,20+n*26,12+n*12);
   }
  }
  ctx.restore();
 }finally{low.width=detail.width=mask.width=0;low.height=detail.height=mask.height=0;}
}
