import type Phaser from 'phaser';
import { project } from './assets.js';
import type { Rect, Vec2 } from './content.js';
import type { MeadowPlan } from './meadow-layout.js';
import { LANDSCAPE_TEXTURE, landscapeFrame, registerLandscapeFrames, type LandscapeFrameId } from './landscape-assets.js';
import { terrainMaterial, terrainNoise, riverOutline, riverSection } from './terrain-layout.js';
import { bakeDaylight } from './scene-atmosphere.js';

export interface TerrainDiagnostics {
  texture:string; width:number; height:number; active:boolean; river:Vec2[][];
  materials:readonly string[]; textureCount:number; buildCpuMs:number;
}
const mix=(a:readonly number[],b:readonly number[],t:number)=>a.map((v,i)=>v*(1-t)+b[i]!*t);
const css=(c:readonly number[])=>'rgb('+c.map(Math.round).join(',')+')';
const inverse=(x:number,y:number):Vec2=>({x:x/1.44+y/.72,y:y/.72-x/1.44});

/** Bake the existing meadow geography once. Never a per-frame render target. */
export function buildWorldTerrain(scene:Phaser.Scene,plan:MeadowPlan,courtyard?:Vec2):{
  objects:Phaser.GameObjects.GameObject[]; diagnostics():TerrainDiagnostics;
} {
  const started=performance.now();
  const surfaceKey=plan.mode==='arena'?'arena-landscape-surface':'world-landscape-surface';
  registerLandscapeFrames(scene);
  const b=plan.bounds,map=[project(b.x,b.y),project(b.x+b.width,b.y),project(b.x+b.width,b.y+b.height),project(b.x,b.y+b.height)];
  const left=Math.floor(Math.min(...map.map(p=>p.x))-200),top=Math.floor(Math.min(...map.map(p=>p.y))-130);
  const width=Math.ceil(Math.max(...map.map(p=>p.x))-left+200),height=Math.ceil(Math.max(...map.map(p=>p.y))-top+130);
  // Future larger regions must use chunks, not silently allocate a giant canvas.
  if(width>2048||height>2048)throw new Error('Landscape surface requires a bounded chunk');
  if(scene.textures.exists(surfaceKey))throw new Error('Previous landscape surface was not released');
  const texture=scene.textures.createCanvas(surfaceKey,width,height);
  if(!texture)throw new Error('Cannot create landscape surface');
  const ctx=texture.getContext(),coarse=document.createElement('canvas');
  coarse.width=Math.ceil(width/4);coarse.height=Math.ceil(height/4);
  const low=coarse.getContext('2d')!;
  const basePixels = low.createImageData(coarse.width, coarse.height);
  const materials = ['moss', 'litter', 'earth'] as const;
  const masks = materials.map(() => new Uint8ClampedArray(coarse.width * coarse.height));
  for(let y=0;y<coarse.height;y++)for(let x=0;x<coarse.width;x++) {
    const at=inverse(left+(x+.5)*4,top+(y+.5)*4),m=terrainMaterial(plan,at,courtyard);
    const n=terrainNoise(at.x,at.y,130),fine=terrainNoise(at.x,at.y,35);
    let c=mix([66,86,53],[88,105,66],n);
    c=mix(c,[84+fine*10,74+fine*8,49+fine*7],m.litter);
    c=mix(c,[141+fine*14,123+fine*12,89+fine*9],m.earth);
    const i = y * coarse.width + x, offset = i * 4;
    basePixels.data[offset] = Math.round(c[0]!);
    basePixels.data[offset+1] = Math.round(c[1]!);
    basePixels.data[offset+2] = Math.round(c[2]!);
    basePixels.data[offset+3] = Math.round(255 * m.fade);
    for (let layer = 0; layer < materials.length; layer++) {
      masks[layer]![i] = m.water ? 0 : Math.round(m[materials[layer]!] * m.fade * 190);
    }
  }
  low.putImageData(basePixels, 0, 0);
  ctx.imageSmoothingEnabled=true;ctx.drawImage(coarse,0,0,width,height);
  const source=scene.textures.get(LANDSCAPE_TEXTURE).getSourceImage() as HTMLImageElement;
  // Reuse three authored materials through overlapping small footprints. A shared
  // continuous material mask prevents an array of isolated round "carpet tiles".
  const detail=document.createElement('canvas'), mask=document.createElement('canvas');
  detail.width=width; detail.height=height; mask.width=coarse.width; mask.height=coarse.height;
  const dc=detail.getContext('2d')!, mc=mask.getContext('2d')!, pixels=mc.createImageData(mask.width,mask.height);
  pixels.data.fill(255);
  for(const [index,id] of materials.entries()) {
    const frame=landscapeFrame(id);
    dc.globalCompositeOperation='source-over'; dc.clearRect(0,0,width,height);
    const alpha=masks[index]!;
    for(let i=0;i<alpha.length;i++) pixels.data[i*4+3]=alpha[i]!;
    mc.putImageData(pixels,0,0);
    for(let wy=b.y-220;wy<b.y+b.height+220;wy+=78)for(let wx=b.x-220;wx<b.x+b.width+220;wx+=90) {
      const n=terrainNoise(wx+index*211,wy,39),at=project(wx+(n-.5)*95,wy+(terrainNoise(wx,wy+319,43)-.5)*75);
      const w=170+n*100,h=w*frame.height/frame.width;
      dc.globalAlpha=.68;
      dc.drawImage(source,frame.x,frame.y,frame.width,frame.height,at.x-left-w/2,at.y-top-h/2,w,h);
    }
    dc.globalAlpha=1;dc.globalCompositeOperation='destination-in';dc.drawImage(mask,0,0,width,height);
    ctx.drawImage(detail,0,0);
  }
  detail.width=mask.width=coarse.width=0;
  const rivers=plan.water.map(r=>riverOutline(r));
  const path=(points:readonly Vec2[])=>{
    ctx.beginPath();points.forEach((point,i)=>{const p=project(point.x,point.y);if(i)ctx.lineTo(p.x-left,p.y-top);else ctx.moveTo(p.x-left,p.y-top);});ctx.closePath();
  };
  for(const [index,r] of plan.water.entries()) {
    // Soil continues across the outer bank; only the recessed water is a solid
    // shape. An opaque outer rectangle would reintroduce a geometric canal.
    path(rivers[index]!);ctx.fillStyle='#315451';ctx.fill();
    ctx.save();path(rivers[index]!);ctx.clip();
    for(let y=r.y;y<r.y+r.height;y+=6) {
      const s=riverSection(r,y),a=project(s.left,y),c=project(s.right,y+7),v=terrainNoise(41,y,90);
      ctx.strokeStyle=css(mix([36,66,65],[68,102,87],v));ctx.lineWidth=7;
      ctx.beginPath();ctx.moveTo(a.x-left,a.y-top);ctx.lineTo(c.x-left,c.y-top);ctx.stroke();
    }
    // Broad quiet flow lanes follow the bend, rather than a row of transverse
    // bands that makes a natural stream read like a lined artificial canal.
    for(let lane=1;lane<5;lane++) {
      ctx.beginPath();
      for(let y=r.y;y<=r.y+r.height;y+=4){const s=riverSection(r,y),fraction=lane/5+.025*Math.sin(y*.027+lane),p=project(s.left+(s.right-s.left)*fraction,y);if(y===r.y)ctx.moveTo(p.x-left,p.y-top);else ctx.lineTo(p.x-left,p.y-top);}
      ctx.strokeStyle=lane%2?'rgba(130,163,145,.13)':'rgba(18,46,49,.16)';ctx.lineWidth=lane%2?7:11;ctx.stroke();
    }
    // Muted irregular shallows at both banks; centre stays distinctly deeper.
    for(const side of ['left','right'] as const)for(let y=r.y+3;y<r.y+r.height-3;y+=5) {
      const s=riverSection(r,y),p=project(s[side],y),q=project(s[side]+(side==='left'?7:-7),y+6);
      ctx.strokeStyle=side==='left'?'rgba(130,149,101,.36)':'rgba(20,46,43,.5)';ctx.lineWidth=4;
      ctx.beginPath();ctx.moveTo(p.x-left,p.y-top);ctx.lineTo(q.x-left,q.y-top);ctx.stroke();
    }
    ctx.restore();
    // Broken rock/soil faces at the real stop; no bright continuous rectangle.
    for(let y=r.y+6;y<r.y+r.height-5;y+=13)for(const side of ['left','right'] as const) {
      const s=riverSection(r,y),p=project(s[side]+(side==='left'?-3:3),y),q=project(s[side],y+9);
      ctx.strokeStyle=y%3?'#646449':'#434b36';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(p.x-left,p.y-top-2);ctx.lineTo(q.x-left,q.y-top+1);ctx.stroke();
    }
  }
  bakeDaylight(ctx,plan.bounds,left,top,plan.mode);
  const grade:Record<string,[string,string]>={
    'village-green':['#fbd57530','#73925919'],'bath-springs':['#85c9dc36','#1c29564d'],
    'timber-pass':['#a7d87920','#0f3e3a58'],'smith-yard':['#ffac5645','#552f3852']
  };
  const tones=grade[plan.zoneId];
  if(tones){
    ctx.save();ctx.globalCompositeOperation='source-atop';
    const light=ctx.createRadialGradient(width*.44,height*.4,48,width*.44,height*.4,width*.41);
    light.addColorStop(0,tones[0]);light.addColorStop(1,tones[1]);
    ctx.fillStyle=light;ctx.fillRect(0,0,width,height);ctx.restore();
  }
  texture.refresh();
  const buildCpuMs=performance.now()-started;
  const image=scene.add.image(left,top,surfaceKey).setOrigin(0,0).setDepth(-9600).setName(surfaceKey);
  image.once('destroy',()=>{if(scene.textures.exists(surfaceKey))scene.textures.remove(surfaceKey);});
  const objects:Phaser.GameObjects.GameObject[]=[image];
  return{objects,diagnostics:()=>({texture:surfaceKey,width,height,active:image.active&&scene.textures.exists(surfaceKey),river:rivers.map(points=>points.map(p=>({...p}))),materials:['moss','litter','earth'],buildCpuMs,textureCount:scene.textures.getTextureKeys().filter(key=>key===surfaceKey).length})};
}

/** Small secondary silhouettes live beyond the existing physical stop. */
export function buildForestDetails(scene:Phaser.Scene,bounds:Rect):Phaser.GameObjects.GameObject[] {
  registerLandscapeFrames(scene);
  const objects:Phaser.GameObjects.GameObject[]=[];
  const place=(id:LandscapeFrameId,at:Vec2,width:number)=>{
    const f=landscapeFrame(id),p=project(at.x,at.y);
    const image=scene.add.image(p.x,p.y,LANDSCAPE_TEXTURE,id).setOrigin(f.anchorX,f.anchorY)
      .setScale(width/f.width).setDepth(p.y).setTint(0xb9c59e).setName('landscape-detail-'+id);
    objects.push(image);
  };
  for(let side=0;side<4;side++) {
    const length=side%2?bounds.height:bounds.width,count=Math.ceil(length/122);
    for(let i=0;i<count;i++) {
      const along=(i+.45)*length/count,n=terrainNoise(i*87,side*229,41),out=38+n*24;
      const at=side===0?{x:bounds.x+along,y:bounds.y-out}:side===1?{x:bounds.x+bounds.width+out,y:bounds.y+along}:
        side===2?{x:bounds.x+bounds.width-along,y:bounds.y+bounds.height+out}:{x:bounds.x-out,y:bounds.y+bounds.height-along};
      // Low ground-cover, not a trunk standing in passable meadow. Foreground
      // plants stay short; the current actor depth order keeps the hero visible.
      const foreground=side===1||side===2;
      place(i%4===2?'stump':'thicket',at,foreground?55+n*24:72+n*34);
    }
  }
  return objects;
}
