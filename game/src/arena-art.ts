import {waterSection} from './waterway.js';
import {arenaLayout} from './chapter-arenas.js';
import {dressArena} from './arena-scenery.js';
import type Phaser from 'phaser';
import { getZone, type GameState } from './core.js';
import { getDefinition, type Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';
import { paintGroundPatch } from './world-art.js';
import { buildWorldTerrain, type TerrainDiagnostics } from './terrain-art.js';
import { buildSceneAtmosphere, type AtmosphereDiagnostics } from './scene-atmosphere.js';
import { arenaMeadowPlan } from './meadow-layout.js';
import { buildMeadowArt, type MeadowDiagnostics } from './meadow-art.js';
import { createSceneryShadow } from './scenery-light.js';
import { paintLandscapeBackdrop, buildLandscapeMargin, buildLandscapeDepth } from './landscape-edge.js';

export interface ArenaArtLayer {
  objects: Phaser.GameObjects.GameObject[];
  arenaId: string;
  meadowDiagnostics(): MeadowDiagnostics;
  terrainDiagnostics(): TerrainDiagnostics;
  atmosphereDiagnostics(): AtmosphereDiagnostics;
  update(state: GameState): void;
}
function seeded(seed:number):()=>number {
  let value=seed>>>0;
  return()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}

/** A dressed version of the existing arena; this module never supplies collision. */
export function buildArenaArt(scene:Phaser.Scene,ground:Phaser.GameObjects.Graphics,state:GameState):ArenaArtLayer {
  const encounter=getDefinition(state.content.encounters,state.encounterId??'');
  const zone=getZone(state),bounds=zone.bounds;
  const meadowPlan=arenaMeadowPlan(state.content,encounter.id);
  const route=getDefinition(state.content.restorations,encounter.restorationId).kind==='route';
  const layout=arenaLayout(encounter.arenaId);
  const seed=layout?.seed??(route?7181:7182),random=seeded(seed);
  const objects:Phaser.GameObjects.GameObject[]=[],trees:Phaser.GameObjects.Image[]=[];
  const own=<T extends Phaser.GameObjects.GameObject>(object:T):T=>{objects.push(object);return object;};
  const shadows=own(scene.add.graphics().setDepth(-5800).setName('arena-ground-shadows'));
  const sprite=(id:string,at:Vec2,scale:number,depth?:number):Phaser.GameObjects.Image=>{
    const asset=getWorldAsset(id),p=project(at.x,at.y);
    const image=own(scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(depth??p.y).setName('arena-art-'+id));
    image.setScale(asset.width*scale/image.width);
    own(createSceneryShadow(scene,shadows,image,id==='pine'?'pine':'rock'));
    return image;
  };

  // The river is outside the playable bounds. No new water blocker is invented.
  const river=meadowPlan.water[0]??null;
  paintLandscapeBackdrop(ground,bounds,seed-1);
  const terrain=buildWorldTerrain(scene,meadowPlan);objects.push(...terrain.objects);
  objects.push(...buildLandscapeDepth(scene,bounds,seed-2,meadowPlan.water));
  // The same authored materials and daylight as the valley; quiet worn ground
  // frames the existing battle without a decorative target ring or extra props.

  // Every existing wall receives the same exact footprint, with low painted rocks.
  // Only the presentation height changes; Arcade still receives the original rects.
  for(const [index,wall] of zone.walls.entries()) {
    const depth=project(wall.x+wall.width,wall.y+wall.height).y;
    // Low rubble covers the exact existing blocker footprint. No geometric raised
    // plinth; edge fragments and the source stone silhouettes supply its shape.
    const ledge=own(scene.add.graphics().setDepth(-5801).setName('arena-art-wall-'+index));
    for(let i=0;i<18;i++) {
      const p=project(wall.x+3+random()*(wall.width-6),wall.y+3+random()*(wall.height-6));
      ledge.fillStyle(i%3?0x92937a:0x435f48,.48).fillEllipse(p.x,p.y,5+random()*6,2+random()*3);
    }
    if(layout?.id==='timber-pass'||layout?.id==='smith-yard')continue;
    const columns=Math.max(1,Math.ceil(wall.width/72)),rows=Math.max(1,Math.ceil(wall.height/65));
    for(let row=0;row<rows;row++)for(let column=0;column<columns;column++) {
      const at={x:wall.x+wall.width*(column+.5)/columns,y:wall.y+wall.height*(row+.5)/rows};
      const rock=sprite('rock',at,.7+(row+column)%2*.05,depth+.5);
      rock.setTint(0xe4e4cc);
    }
  }

  // Forest clusters stand outside the arena. The traversable fighting floor is clear.
  const outside:Array<{at:Vec2;scale:number;tint:number}>=[
    {at:{x:bounds.x+bounds.width*.12,y:bounds.y-64},scale:1.55,tint:0xd9e6d3},
    {at:{x:bounds.x+bounds.width*.23,y:bounds.y-105},scale:1.22,tint:0xb6cfb9},
    {at:{x:bounds.x+bounds.width*.58,y:bounds.y-66},scale:1.62,tint:0xdfe9d2},
    {at:{x:bounds.x+bounds.width*.7,y:bounds.y-112},scale:1.31,tint:0xb4ccb6},
    {at:{x:bounds.x+bounds.width*.87,y:bounds.y-62},scale:1.45,tint:0xd5e1c8},
    {at:{x:bounds.x-62,y:bounds.y+bounds.height*.19},scale:1.45,tint:0xd9e5cd},
    {at:{x:bounds.x-106,y:bounds.y+bounds.height*.34},scale:1.16,tint:0xafc9b2},
    {at:{x:bounds.x-76,y:bounds.y+bounds.height*.78},scale:1.38,tint:0xd7e3c9},
    {at:{x:bounds.x+bounds.width*.18,y:bounds.y+bounds.height+125},scale:1.16,tint:0xb9cdb1},
    {at:{x:bounds.x+bounds.width*.72,y:bounds.y+bounds.height+148},scale:1.22,tint:0xc2d4b8}
  ];
  if(!river)outside.push(
    {at:{x:bounds.x+bounds.width+70,y:bounds.y+bounds.height*.21},scale:1.49,tint:0xd5e2c9},
    {at:{x:bounds.x+bounds.width+113,y:bounds.y+bounds.height*.34},scale:1.12,tint:0xadc5af});
  if(layout){
    dressArena(scene,layout.id,bounds,zone.walls,shadows,objects,trees);
    // Keep an open skyline behind the landmarks.
    outside.splice(0,8,...outside.slice(0,8).filter((_,i)=>[1,3,6].includes(i)));
  }
  outside.forEach(({at,scale,tint},index)=>{
    paintGroundPatch(ground,at,95*scale,63*scale,0x263e2e,seed+310+index*17,.52);
    trees.push(sprite('pine',at,scale).setTint(tint));
  });
  for(let i=0;i<5;i++) {
    const at={x:bounds.x+bounds.width+15+(i%2)*9,y:bounds.y+35+i*(bounds.height-70)/4};
    sprite('rock',at,.62+(i%3)*.08);
  }
  if(!layout)for(const at of [{x:bounds.x-20,y:bounds.y+405},{x:bounds.x+640,y:bounds.y-22},{x:bounds.x+645,y:bounds.y+bounds.height+23}])sprite('rock',at,.65);

  objects.push(...buildLandscapeMargin(scene,bounds,seed+500,{waterRight:!!river,paintedSurface:true,rock(at,scale){sprite('rock',at,scale);}}));

  const water=own(scene.add.graphics().setDepth(-8500).setName('arena-art-water'));
  const meadow=buildMeadowArt(scene,meadowPlan);objects.push(...meadow.objects);
  const atmosphere=buildSceneAtmosphere(scene,bounds,'arena');objects.push(...atmosphere.objects);
  const layer:ArenaArtLayer={objects,arenaId:encounter.arenaId,
    meadowDiagnostics:()=>meadow.diagnostics(),terrainDiagnostics:()=>terrain.diagnostics(),atmosphereDiagnostics:()=>atmosphere.diagnostics(),
    update(s) {
      meadow.update(s.time);atmosphere.update(s.time);
      water.clear();
      if(river)for(let i=0;i<10;i++) {
        const y=river.y+10+((i*71+s.time*10)%(river.height-20));
        const {left,right}=waterSection(river,y);
        if(right-left<52)continue;
        const x=left+(right-left-22)*(.22+(i%3)*.25);
        const a=project(x,y),b=project(x+22,y+4);
        water.lineStyle(1.3,0xa6c1ae,.13+.04*Math.sin(i+s.time)).lineBetween(a.x,a.y,b.x,b.y);
      }
      const feet=[s.player,...s.enemies.filter(enemy=>enemy.hp>0)].map(actor=>project(actor.x,actor.y));
      for(const tree of trees) {
        const rect=tree.getBounds(),covered=feet.some(p=>p.y<tree.depth+12&&p.y>rect.top+rect.height*.18&&p.x>rect.left+rect.width*.15&&p.x<rect.right-rect.width*.15);
        tree.setAlpha(covered?.3:1);
      }
    }
  };
  layer.update(state);return layer;
}
