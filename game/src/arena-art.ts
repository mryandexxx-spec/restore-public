import type Phaser from 'phaser';
import { getZone, type GameState } from './core.js';
import { getDefinition, type Rect, type Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';
import { paintGroundPatch, paintNaturalGround, paintTrail } from './world-art.js';
import { arenaMeadowPlan } from './meadow-layout.js';
import { buildMeadowArt, type MeadowDiagnostics } from './meadow-art.js';

export interface ArenaArtLayer {
  objects: Phaser.GameObjects.GameObject[];
  arenaId: string;
  meadowDiagnostics(): MeadowDiagnostics;
  update(state: GameState): void;
}
const corners=(r:Rect):Vec2[]=>[project(r.x,r.y),project(r.x+r.width,r.y),project(r.x+r.width,r.y+r.height),project(r.x,r.y+r.height)];
function polygon(g:Phaser.GameObjects.Graphics,points:readonly Vec2[],color:number,alpha=1):void {
  if(!points.length)return;
  g.fillStyle(color,alpha).beginPath().moveTo(points[0]!.x,points[0]!.y);
  for(const p of points.slice(1))g.lineTo(p.x,p.y);
  g.closePath().fillPath();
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
  const seed=route?7181:7182,random=seeded(seed);
  const objects:Phaser.GameObjects.GameObject[]=[],trees:Phaser.GameObjects.Image[]=[];
  const own=<T extends Phaser.GameObjects.GameObject>(object:T):T=>{objects.push(object);return object;};
  const sprite=(id:string,at:Vec2,scale:number,depth?:number):Phaser.GameObjects.Image=>{
    const asset=getWorldAsset(id),p=project(at.x,at.y);
    const image=own(scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(depth??p.y).setName('arena-art-'+id));
    image.setScale(asset.width*scale/image.width);return image;
  };

  // The river is outside the playable bounds. No new water blocker is invented.
  const river=meadowPlan.water[0]??null;
  if(river) {
    polygon(ground,corners(river),0x203e3e);
    polygon(ground,corners({x:river.x+30,y:river.y,width:river.width-30,height:river.height}),0x264a49,.8);
  }
  paintNaturalGround(ground,bounds,seed);
  const centre={x:bounds.x+bounds.width*.54,y:bounds.y+bounds.height*.55};
  // A quiet irregular clearing leaves room for silhouettes and danger telegraphs.
  // There is no decorative target ring competing with actual attack warnings.
  paintGroundPatch(ground,centre,bounds.width*.46,bounds.height*.46,route?0x9b8e6d:0xa09174,seed+7,.65,bounds);
  paintGroundPatch(ground,{x:centre.x+100,y:centre.y+35},bounds.width*.29,bounds.height*.29,0xb5a481,seed+9,.2,bounds);
  meadowPlan.trails.forEach((trail,index)=>paintTrail(ground,trail,seed+10+index));

  // Flat gravel and leaf litter imply material, never additional obstacles.
  for(let i=0;i<190;i++) {
    const x=bounds.x+18+random()*(bounds.width-36),y=bounds.y+18+random()*(bounds.height-36);
    const clear=Math.hypot((x-centre.x)/(bounds.width*.35),(y-centre.y)/(bounds.height*.35))<1;
    if(clear&&i%5!==0)continue;
    const p=project(x,y);
    ground.fillStyle(i%3===0?0xc1b390:i%3===1?0x465d43:0x938564,clear?.18:.3).fillEllipse(p.x,p.y,3+random()*8,1.5+random()*3);
  }

  // Every existing wall receives the same exact footprint, with low painted rocks.
  // Only the presentation height changes; Arcade still receives the original rects.
  for(const [index,wall] of zone.walls.entries()) {
    const feet=corners(wall),roof=feet.map(p=>({x:p.x,y:p.y-8})),depth=feet[2]!.y;
    const ledge=own(scene.add.graphics().setDepth(depth).setName('arena-art-wall-'+index));
    polygon(ledge,[feet[1]!,feet[2]!,roof[2]!,roof[1]!],0x4c5d4c);
    polygon(ledge,[feet[2]!,feet[3]!,roof[3]!,roof[2]!],0x354b3c);
    polygon(ledge,roof,0x60705a);
    // Broken stone/moss marks soften the former raised rectangular plinth while
    // the whole original blocker footprint remains visibly rock-covered.
    for(let i=0;i<15;i++) {
      const p=project(wall.x+5+random()*(wall.width-10),wall.y+5+random()*(wall.height-10));
      ledge.fillStyle(i%3?0x899277:0x3a523b,.4).fillEllipse(p.x,p.y-8,5+random()*6,3+random()*3);
    }
    const columns=Math.max(1,Math.ceil(wall.width/72)),rows=Math.max(1,Math.ceil(wall.height/65));
    for(let row=0;row<rows;row++)for(let column=0;column<columns;column++) {
      const at={x:wall.x+wall.width*(column+.5)/columns,y:wall.y+wall.height*(row+.5)/rows};
      const rock=sprite('rock',at,.7+(row+column)%2*.05,depth+.5);
      rock.y-=5;
    }
  }

  // Forest clusters stand outside the arena. The traversable fighting floor is clear.
  const outside:Vec2[]=[
    {x:bounds.x+75,y:bounds.y-42},{x:bounds.x+290,y:bounds.y-48},{x:bounds.x+535,y:bounds.y-40},{x:bounds.x+800,y:bounds.y-44},
    {x:bounds.x-45,y:bounds.y+100},{x:bounds.x-46,y:bounds.y+300},{x:bounds.x-42,y:bounds.y+535},
    {x:bounds.x+130,y:bounds.y+bounds.height+48},{x:bounds.x+450,y:bounds.y+bounds.height+48},{x:bounds.x+810,y:bounds.y+bounds.height+45}
  ];
  if(!river)outside.push({x:bounds.x+bounds.width+45,y:bounds.y+160},{x:bounds.x+bounds.width+45,y:bounds.y+430});
  outside.forEach((at,index)=>{
    trees.push(sprite('pine',at,.72+(index%3)*.1));
    if(index<4&&index%2===0)trees.push(sprite('pine',{x:at.x+60,y:at.y-45},.5));
  });
  for(let i=0;i<5;i++) {
    const at={x:bounds.x+bounds.width+15+(i%2)*9,y:bounds.y+35+i*(bounds.height-70)/4};
    sprite('rock',at,.62+(i%3)*.08);
  }
  for(const at of [{x:bounds.x-20,y:bounds.y+405},{x:bounds.x+640,y:bounds.y-22},{x:bounds.x+645,y:bounds.y+bounds.height+23}])sprite('rock',at,.65);

  const water=own(scene.add.graphics().setDepth(-8500).setName('arena-art-water'));
  const meadow=buildMeadowArt(scene,meadowPlan);objects.push(...meadow.objects);
  const layer:ArenaArtLayer={objects,arenaId:encounter.arenaId,
    meadowDiagnostics:()=>meadow.diagnostics(),
    update(s) {
      water.clear();
      if(river)for(let i=0;i<10;i++) {
        const x=river.x+37+(i%3)*24,y=river.y+10+((i*71+s.time*10)%(river.height-20));
        const a=project(x,y),b=project(x+22,y+4);
        water.lineStyle(1.3,0xa6c1ae,.13+.04*Math.sin(i+s.time)).lineBetween(a.x,a.y,b.x,b.y);
      }
      const feet=[s.player,...s.enemies.filter(enemy=>enemy.hp>0)].map(actor=>project(actor.x,actor.y));
      for(const tree of trees) {
        const rect=tree.getBounds(),covered=feet.some(p=>p.y<tree.depth+10&&p.y>rect.top+rect.height*.25&&p.x>rect.left+rect.width*.2&&p.x<rect.right-rect.width*.2);
        tree.setAlpha(covered?.48:1);
      }
    }
  };
  layer.update(state);return layer;
}
