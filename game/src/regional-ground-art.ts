import type Phaser from 'phaser';
import { SECTION } from './graybox-layout.js';
import { LANDSCAPE_TEXTURE, landscapeFrame } from './landscape-assets.js';
import { terrainNoise } from './terrain-layout.js';
import { inverseRegionProjection, regionalMaterial, type RegionalGroundPlan } from './regional-ground.js';

/** Reuse the existing painted material atlas inside each bounded section.
 * The low-resolution masks have a one-sample apron so interpolation is
 * consistent across neighbours. The brush lattice is globally aligned.
 * Only the final 512px canvas is resident in Phaser; scratch canvases are released.
 */
export function bakeRegionalGround(scene:Phaser.Scene,ctx:CanvasRenderingContext2D,
 plan:RegionalGroundPlan,left:number,top:number,restored:readonly string[]):void {
 const pitch=4, apron=pitch, side=SECTION/pitch+2;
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
   const warm=[24,17,5];
   for(let c=0;c<3;c++)base.data[k*4+c]=Math.round(moss[c]*m.moss+litter[c]*m.litter+earth[c]*m.earth+warm[c]*m.light);
   base.data[k*4+3]=255;
   alpha[0][k]=Math.round(m.moss*178);alpha[1][k]=Math.round(m.litter*178);alpha[2][k]=Math.round(m.earth*178);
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
 }finally{low.width=detail.width=mask.width=0;low.height=detail.height=mask.height=0;}
}
