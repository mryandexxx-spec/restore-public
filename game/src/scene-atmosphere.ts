import type Phaser from 'phaser';
import type { Rect, Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';

export interface AtmosphereDiagnostics {
  active: boolean; textureCount: number; time: number; mode: 'world' | 'arena';
  motes: number; forgeActive: boolean; samples: { x:number; y:number; alpha:number }[];
}
const KEY='scene-atmosphere-soft';

/** Local daylight is baked into the existing bounded floor, once per rebuild.
 * Source-atop preserves the authored feathered silhouette and every water bank.
 * The upper-left lighting of the painted modules is never mirrored or replaced.
 */
export function bakeDaylight(ctx:CanvasRenderingContext2D,b:Rect,left:number,top:number,mode:'world'|'arena'):void {
  ctx.save();
  ctx.setTransform(.72,.36,-.72,.36,-left,-top);
  ctx.globalCompositeOperation='source-atop';
  const field=(x:number,y:number,rx:number,ry:number,color:string,opacity:number)=>{
    ctx.save();ctx.translate(b.x+b.width*x,b.y+b.height*y);ctx.scale(rx,ry);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,color.replace('ALPHA',String(opacity)));
    gradient.addColorStop(.4,color.replace('ALPHA',String(opacity*.65)));
    gradient.addColorStop(1,color.replace('ALPHA','0'));
    ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
  };
  // Warm open ground and cool woodland pockets, rather than a full-screen tint.
  field(.3,.48,300,220,'rgba(250,220,140,ALPHA)',mode==='arena'?.2:.24);
  field(.72,.4,260,170,'rgba(247,207,131,ALPHA)',.15);
  field(.54,.18,220,110,'rgba(255,230,161,ALPHA)',.15);
  field(.06,.68,150,240,'rgba(28,66,65,ALPHA)',.29);
  field(.8,.88,240,160,'rgba(31,67,65,ALPHA)',.28);
  ctx.restore();
}

/** One tiny gradient shared by bounded air flecks, hearth spill and chimney puffs.
 * No screen filter, per-frame canvas upload, tweens, timers or random gameplay use.
 */
export function buildSceneAtmosphere(scene:Phaser.Scene,bounds:Rect,mode:'world'|'arena',forge?:Vec2):{
  objects:Phaser.GameObjects.GameObject[]; update(time:number):void; diagnostics():AtmosphereDiagnostics;
} {
  if(scene.textures.exists(KEY))throw new Error('Previous atmosphere texture was not released');
  const texture=scene.textures.createCanvas(KEY,64,64);
  if(!texture)throw new Error('Cannot create atmosphere brush');
  const ctx=texture.getContext(),gradient=ctx.createRadialGradient(32,32,0,32,32,30);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');gradient.addColorStop(.35,'rgba(255,255,255,.55)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);texture.refresh();
  const objects:Phaser.GameObjects.GameObject[]=[],count=mode==='arena'?5:12;
  const add=(name:string,depth:number)=>{
    const image=scene.add.image(0,0,KEY).setName(name).setDepth(depth);objects.push(image);return image;
  };
  const motes=Array.from({length:count},(_,i)=>add('sunlit-air-'+i,-5900).setTint(0xffedb5).setDisplaySize(3+i%3,3+i%3));
  const hearth=forge?add('committed-hearth-spill',-5700).setTint(0xffba57).setDisplaySize(170,76):null;
  const hot=forge?add('committed-hearth-contact',-5699).setTint(0xffda8b).setDisplaySize(65,24):null;
  const hearthPoint=forge?project(forge.x,forge.y):null;
  const forgeAsset=getWorldAsset('forge-ready'),forgeSource=scene.textures.get(forgeAsset.key).getSourceImage();
  const scale=forgeAsset.width/forgeSource.width;
  // Measured mouth centre (870,95) in the unchanged 1254px source. Use its
  // actual authored pivot and render width, not an estimated screen offset.
  const chimney=hearthPoint?{x:hearthPoint.x+(870-forgeSource.width*forgeAsset.anchorX)*scale,y:hearthPoint.y+(95-forgeSource.height*forgeAsset.anchorY)*scale}:null;
  const smoke=hearthPoint?Array.from({length:4},(_,i)=>add('committed-chimney-'+i,hearthPoint.y+13).setTint(0xb7b4a1)):[];
  const owner=scene.add.zone(0,0,1,1).setName('atmosphere-texture-owner');objects.push(owner);
  owner.once('destroy',()=>{if(scene.textures.exists(KEY))scene.textures.remove(KEY);});
  let time=0;
  return{objects,update(t) {
    time=t;
    motes.forEach((image,i)=>{
      const base=project(bounds.x+bounds.width*(.17+(i*.173)% .65),bounds.y+bounds.height*(.18+(i*.271)%.61));
      const phase=t*.17+i*2.39;
      image.setPosition(base.x+Math.sin(phase)*22,base.y-18+Math.sin(phase*.67+i)*11)
        .setAlpha((mode==='arena'?.22:.4)*(.45+.55*Math.sin(phase*.8+i)**2));
    });
    if(chimney&&hearthPoint&&hearth&&hot) {
      hearth.setPosition(hearthPoint.x+12,hearthPoint.y+1).setAlpha(.2+.018*Math.sin(t*2.7));
      hot.setPosition(hearthPoint.x+12,hearthPoint.y-1).setAlpha(.3+.025*Math.sin(t*2.7+.3));
      smoke.forEach((image,i)=>{
        const age=(t*.105+i/4)%1;
        image.setPosition(chimney.x+age*18+Math.sin(age*5+i)*3,chimney.y-age*55)
          .setDisplaySize(15+age*23,10+age*19).setAlpha(Math.sin(age*Math.PI)*.17);
      });
    }
  },diagnostics:()=>({active:owner.active&&scene.textures.exists(KEY),textureCount:scene.textures.getTextureKeys().filter(k=>k===KEY).length,
    time,mode,motes:count,forgeActive:!!forge,samples:motes.slice(0,3).map(image=>({x:image.x,y:image.y,alpha:image.alpha}))})};
}
