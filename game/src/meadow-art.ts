import type Phaser from 'phaser';
import { project } from './assets.js';
import { GRASS_TEXTURE, GRASS_FRAMES, grassFrame, registerGrassFrames } from './grass-assets.js';
import { placeMeadow, meadowPlacementAllowed, type MeadowPlan, type MeadowPlacement } from './meadow-layout.js';

export interface MeadowSample {
  texture: string; frame: string; x: number; y: number; depth: number;
  originX: number; originY: number; displayWidth: number; displayHeight: number;
  active: boolean; visible: boolean;
}
export interface MeadowDiagnostics {
  ready: boolean; texture: string; zoneId: string; count: number;
  byFrame: Record<string,number>; samples: MeadowSample[];
  wind: { time:number; samples: { x:number; y:number; rotation:number }[] };
}
export interface MeadowArtLayer {
  objects: Phaser.GameObjects.GameObject[];
  diagnostics(): MeadowDiagnostics;
  update(time:number):void;
}

/** Static shared-atlas Images. Scene owners destroy these with their other scenery. */
export function buildMeadowArt(scene:Phaser.Scene,plan:MeadowPlan):MeadowArtLayer {
  registerGrassFrames(scene);
  const objects:Phaser.GameObjects.GameObject[]=[],images:Phaser.GameObjects.Image[]=[];
  const placements=placeMeadow(plan),groups=new Map<string,MeadowPlacement[]>();
  const beds=scene.add.graphics().setDepth(-6200).setName('meadow-root-beds');objects.push(beds);
  for(const plant of placements) {
    const group=groups.get(plant.patchId)??[];group.push(plant);groups.set(plant.patchId,group);
  }
  // Root colour belongs to the existing accepted clusters. Conservative circular
  // footprints reuse the same exclusion predicate as blades, including bypasses,
  // bridge approaches, courtyard, spawns and the quiet arena floor.
  for(const group of groups.values()) {
    if(group.length<2)continue;
    const centre={x:group.reduce((sum,p)=>sum+p.x,0)/group.length,y:group.reduce((sum,p)=>sum+p.y,0)/group.length};
    const anchor=group.reduce((best,p)=>Math.hypot(p.x-centre.x,p.y-centre.y)<Math.hypot(best.x-centre.x,best.y-centre.y)?p:best,group[0]!);
    let radius=Math.min(62,23+group.length*5);
    while(radius>15&&!meadowPlacementAllowed(plan,anchor,radius))radius-=5;
    if(!meadowPlacementAllowed(plan,anchor,radius))continue;
    for(let layer=0;layer<3;layer++) {
      const points=Array.from({length:16},(_,i)=>{
        const angle=i*Math.PI/8,r=radius*(1-layer*.18)*(.88+.08*Math.sin(i*2.7+anchor.x));
        return project(anchor.x+Math.cos(angle)*r,anchor.y+Math.sin(angle)*r);
      });
      beds.fillStyle(layer===2?0x355d37:0x274b34,plan.mode==='arena'?.075:.1).beginPath().moveTo(points[0]!.x,points[0]!.y);
      for(const point of points.slice(1))beds.lineTo(point.x,point.y);
      beds.closePath().fillPath();
    }
  }
  const tints=plan.mode==='arena'?[0x83a886,0x93af86,0xa0b18c]:[0x93b38c,0xa5bc91,0x85a581,0xb7c39a];
  for(const [index,plant] of placements.entries()) {
    const frame=grassFrame(plant.frame),p=project(plant.x,plant.y);
    const image=scene.add.image(p.x,p.y,GRASS_TEXTURE,frame.id)
      .setOrigin(frame.anchorX,frame.anchorY).setDepth(-6000)
      .setAlpha(plant.alpha)
      .setTint(tints[index%tints.length]!)
      .setName('meadow-'+index+'-'+frame.id);
    image.setScale(frame.width*plant.scale/image.width);
    objects.push(image);images.push(image);
  }
  let windTime=0;
  return{objects,update(time) {
    windTime=time;
    // Measured authored root pivots stay fixed. Only the blade silhouette leans;
    // no scale, placement, collider, texture refresh or real-time tween changes.
    images.forEach((image,i)=>image.setRotation(.014*Math.sin(time*1.35+image.x*.009+image.y*.004)+.006*Math.sin(time*2.1+i*.7)));
  },diagnostics() {
    const byFrame:Record<string,number>={},samples:MeadowSample[]=[];
    let count=0;
    for(const image of images) {
      if(!image.active)continue;
      count++;
      const frame=String(image.frame.name);byFrame[frame]=(byFrame[frame]??0)+1;
      if(samples.length<6&&!samples.some(sample=>sample.frame===frame))samples.push({
        texture:image.texture.key,frame,x:image.x,y:image.y,depth:image.depth,
        originX:image.originX,originY:image.originY,displayWidth:image.displayWidth,displayHeight:image.displayHeight,
        active:image.active,visible:image.visible
      });
    }
    const loaded=scene.textures.exists(GRASS_TEXTURE);
    const ready=loaded&&GRASS_FRAMES.every(frame=>scene.textures.get(GRASS_TEXTURE).has(frame.id));
    return{ready,texture:GRASS_TEXTURE,zoneId:plan.zoneId,count,byFrame,samples,wind:{time:windTime,samples:images.slice(0,3).map(image=>({x:image.x,y:image.y,rotation:image.rotation}))}};
  }};
}
