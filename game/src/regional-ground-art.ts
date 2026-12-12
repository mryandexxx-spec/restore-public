import type Phaser from 'phaser';
import { SECTION } from './graybox-layout.js';
import { LANDSCAPE_TEXTURE, landscapeFrame } from './landscape-assets.js';
import { terrainNoise } from './terrain-layout.js';
import { inverseRegionProjection, streamDistance, regionalMaterial, type RegionalGroundPlan } from './regional-ground.js';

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
   const d=streamDistance(p)+9*(m.grain-.5);
   const wet=Math.min(1,Math.max(0,(67-d)/18));
   const water=m.floor?[87+32*m.grain,143+31*shade,137+24*shade]:
     [28+35*m.grain,79+49*shade,89+40*shade];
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
  // Ripples and a gravel shoal, clipped in the same projected space as the road.
  ctx.save();ctx.translate(-left,-top);
  for(let y=1780;y<3200;y+=13) {
   const x=1910+335*ease((y-1800)/520)+42*Math.sin(y/83);
   const n=terrainNoise(x,y,13),px=(x-y)*.72+(n-.5)*68,py=(x+y)*.36;
   ctx.fillStyle='rgba(201,238,211,.44)';
   ctx.fillRect(px,py,6+n*17,1.4);
   if(y>2070&&y<2380){
    ctx.beginPath();ctx.ellipse(px,py+5,4+n*8,2+n*3,0,0,Math.PI*2);
    ctx.fillStyle='#606854';ctx.fill();
    ctx.fillStyle='#d3c59d';ctx.fillRect(px-4,py+2,4+n*6,2);
   }
  }
  ctx.restore();
 }finally{low.width=detail.width=mask.width=0;low.height=detail.height=mask.height=0;}
}

function ease(value:number){const t=Math.min(1,Math.max(0,value));return t*t*(3-2*t);}
