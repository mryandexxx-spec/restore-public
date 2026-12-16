import type Phaser from 'phaser';
import { project } from './projection.js';
import type { Rect } from './content.js';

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
export function atmosphereBrush(scene:Phaser.Scene){
  if(scene.textures.exists(KEY))throw new Error('Previous atmosphere texture was not released');
  const texture=scene.textures.createCanvas(KEY,64,64);
  if(!texture)throw new Error('Cannot create atmosphere brush');
  const ctx=texture.getContext(),gradient=ctx.createRadialGradient(32,32,0,32,32,30);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');gradient.addColorStop(.35,'rgba(255,255,255,.55)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);texture.refresh();
  const owner=scene.add.zone(0,0,1,1).setName('atmosphere-texture-owner');
  owner.once('destroy',()=>{if(scene.textures.exists(KEY))scene.textures.remove(KEY);});
  return owner;
}

export function softLight(scene:Phaser.Scene,x:number,y:number,depth:number,width:number,height:number,color:number,alpha:number){
  return scene.add.image(x,y,KEY).setDepth(depth).setDisplaySize(width,height).setTint(color).setAlpha(alpha);
}

// Small bronze road lanterns at either end of the journey. Their
// silhouettes and spill are fixed, only the wick pulses with scene time.
export function roadLamp(scene:Phaser.Scene,objects:Phaser.GameObjects.GameObject[],
  x:number,y:number,depth:number,groundDepth:number){
  const post=scene.add.graphics().setPosition(x,y).setDepth(depth);
  post.fillStyle(0x392520).fillRect(-6,-46,12,46).fillEllipse(0,0,16,6)
    .fillStyle(0xa06639).fillRect(-5,-44,4,43)
    .fillStyle(0x543225).fillRect(-10,-51,20,22)
    .fillStyle(0xfb9e36).fillRect(-7,-50,14,18)
    .fillStyle(0xfff5a1).fillRect(-5,-49,8,16)
    .fillStyle(0x653423).fillTriangle(-14,-50,0,-62,14,-50)
    .fillStyle(0xc98944).fillTriangle(-14,-50,0,-62,-2,-50)
    .fillStyle(0xf0b161).fillCircle(0,-62,2.4)
    .lineStyle(2,0xeab458).lineBetween(-14,-50,0,-62)
    .lineBetween(-10,-30,10,-30).lineBetween(-6,-9,6,-9)
    .lineStyle(2,0x88532c).lineBetween(2,-50,2,-31);
  const flame=softLight(scene,x,y-41,depth+1,94,92,0xffae35,.55);
  objects.push(post,softLight(scene,x,y,groundDepth,214,124,0xffbb4e,.5),flame);
  return (time:number)=>flame.setAlpha(.51+.06*Math.sin(time*4+y));
}

// Sample the delivery frames themselves. A smaller forge in the yard uses
// the same chimney and hearth pixels as the one beside the valley road.
export function houseLights(scene:Phaser.Scene,objects:Phaser.GameObjects.GameObject[],
  sprite:Phaser.GameObjects.Image,kind:'forge-ready'|'home'|'bath'){
  const forge=kind==='forge-ready',bath=kind==='bath';
  const at=(x:number,y:number)=>({
    x:sprite.x+(x-sprite.displayOriginX)*sprite.scaleX,
    y:sprite.y+(y-sprite.displayOriginY)*sprite.scaleY
  });
  const stack=forge?at(530,65):bath?at(120,54):at(84,26);
  const smoke=Array.from({length:4},()=>softLight(scene,stack.x,stack.y,sprite.depth-1,24,16,0xe5decd,0));
  const fire=forge?at(488,493):at(70,149);
  const light=bath?null:softLight(scene,fire.x,fire.y,sprite.depth+.1,forge?116:152,94,0xff932d,0);
  objects.push(...smoke);
  if(light)objects.push(light);
  return (time:number)=>{
    if(light)light.setAlpha(sprite.alpha*(.42+.05*Math.sin(time*4)+.04*Math.sin(time*7.7)));
    smoke.forEach((image,i)=>{
      const age=(time*.125+i/4)%1;
      image.setPosition(stack.x+age*29+Math.sin(age*5+i)*4,stack.y-age*72)
        .setDisplaySize(27+age*55,20+age*38).setAlpha(sprite.alpha*Math.sin(age*Math.PI)*.34);
    });
  };
}

export function buildSceneAtmosphere(scene:Phaser.Scene,bounds:Rect,mode:'world'|'arena',forge?:Phaser.GameObjects.Image):{
  objects:Phaser.GameObjects.GameObject[]; update(time:number):void; diagnostics():AtmosphereDiagnostics;
} {
  const owner=atmosphereBrush(scene);
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const objects:Phaser.GameObjects.GameObject[]=[],count=mode==='arena'?5:12;
  const add=(name:string,depth:number)=>{
    const image=scene.add.image(0,0,KEY).setName(name).setDepth(depth);objects.push(image);return image;
  };
  const motes=Array.from({length:count},(_,i)=>add('sunlit-air-'+i,-5900).setTint(0xffedb5).setDisplaySize(3+i%3,3+i%3));
  const lit=forge&&houseLights(scene,objects,forge,'forge-ready');
  if(forge)objects.push(softLight(scene,forge.x+12,forge.y+4,-5700,396,173,0xffba57,.52));
  objects.push(owner);
  let time=0;
  return{objects,update(t) {
    time=t;
    if(reduce.matches)t=0;
    motes.forEach((image,i)=>{
      const base=project(bounds.x+bounds.width*(.17+(i*.173)% .65),bounds.y+bounds.height*(.18+(i*.271)%.61));
      const phase=t*.17+i*2.39;
      image.setPosition(base.x+Math.sin(phase)*22,base.y-18+Math.sin(phase*.67+i)*11)
        .setAlpha((mode==='arena'?.22:.4)*(.45+.55*Math.sin(phase*.8+i)**2));
    });
    lit?.(t);
  },diagnostics:()=>({active:owner.active&&scene.textures.exists(KEY),textureCount:scene.textures.getTextureKeys().filter(k=>k===KEY).length,
    time,mode,motes:count,forgeActive:!!forge,samples:motes.slice(0,3).map(image=>({x:image.x,y:image.y,alpha:image.alpha}))})};
}
