import type Phaser from 'phaser';
import { project } from './assets.js';
import { GRASS_TEXTURE, GRASS_FRAMES, grassFrame, registerGrassFrames } from './grass-assets.js';
import { placeMeadow, type MeadowPlan } from './meadow-layout.js';

export interface MeadowSample {
  texture: string; frame: string; x: number; y: number; depth: number;
  originX: number; originY: number; displayWidth: number; displayHeight: number;
  active: boolean; visible: boolean;
}
export interface MeadowDiagnostics {
  ready: boolean; texture: string; zoneId: string; count: number;
  byFrame: Record<string,number>; samples: MeadowSample[];
}
export interface MeadowArtLayer {
  objects: Phaser.GameObjects.Image[];
  diagnostics(): MeadowDiagnostics;
}

/** Static shared-atlas Images. Scene owners destroy these with their other scenery. */
export function buildMeadowArt(scene:Phaser.Scene,plan:MeadowPlan):MeadowArtLayer {
  registerGrassFrames(scene);
  const objects:Phaser.GameObjects.Image[]=[];
  for(const [index,plant] of placeMeadow(plan).entries()) {
    const frame=grassFrame(plant.frame),p=project(plant.x,plant.y);
    const image=scene.add.image(p.x,p.y,GRASS_TEXTURE,frame.id)
      .setOrigin(frame.anchorX,frame.anchorY).setDepth(-6000)
      .setAlpha(plant.alpha)
      .setName('meadow-'+index+'-'+frame.id);
    image.setScale(frame.width*plant.scale/image.width);
    objects.push(image);
  }
  return{objects,diagnostics() {
    const byFrame:Record<string,number>={},samples:MeadowSample[]=[];
    let count=0;
    for(const image of objects) {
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
    return{ready,texture:GRASS_TEXTURE,zoneId:plan.zoneId,count,byFrame,samples};
  }};
}
