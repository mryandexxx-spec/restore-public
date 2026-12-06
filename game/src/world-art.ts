import Phaser from 'phaser';
import type { GameState } from './core.js';
import { getDefinition, type Rect, type Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';

/** Presentation only. The existing zone and committed progress remain authoritative. */
export interface WorldArtLayer {
  objects: Phaser.GameObjects.GameObject[];
  bridge: 'ruined' | 'restored' | null;
  workshop: 'ruined' | 'restored' | null;
  update(state: GameState): void;
}

const corners = (r: Rect): Vec2[] => [project(r.x,r.y),project(r.x+r.width,r.y),project(r.x+r.width,r.y+r.height),project(r.x,r.y+r.height)];
function polygon(g: Phaser.GameObjects.Graphics, points: readonly Vec2[], color: number, alpha = 1): void {
  if (!points.length) return;
  g.fillStyle(color,alpha).beginPath().moveTo(points[0]!.x,points[0]!.y);
  for (const p of points.slice(1)) g.lineTo(p.x,p.y);
  g.closePath().fillPath();
}
function worldPolygon(g: Phaser.GameObjects.Graphics, points: readonly Vec2[], color: number, alpha = 1): void {
  polygon(g,points.map(p=>project(p.x,p.y)),color,alpha);
}
function ribbon(g: Phaser.GameObjects.Graphics, points: readonly Vec2[], width: number, color: number, alpha = 1): void {
  for (let i=1;i<points.length;i++) {
    const a=points[i-1]!,b=points[i]!,distance=Math.hypot(b.x-a.x,b.y-a.y);
    if (!distance) continue;
    const dx=-(b.y-a.y)/distance*width/2,dy=(b.x-a.x)/distance*width/2;
    worldPolygon(g,[{x:a.x+dx,y:a.y+dy},{x:b.x+dx,y:b.y+dy},{x:b.x-dx,y:b.y-dy},{x:a.x-dx,y:a.y-dy}],color,alpha);
    const p=project(b.x,b.y);g.fillStyle(color,alpha).fillEllipse(p.x,p.y,width,width*.5);
  }
}
function seeded(seed: number): () => number {
  let value=seed>>>0;
  return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}

export function buildWorldArt(scene: Phaser.Scene, ground: Phaser.GameObjects.Graphics, state: GameState): WorldArtLayer {
  const region=getDefinition(state.content.regions,state.regionId),bounds=region.zone.bounds;
  const encounters=state.content.encounters.filter(e=>e.regionId===region.id);
  const restorations=state.content.restorations.filter(r=>r.regionId===region.id);
  const gate=region.gates.find(g=>restorations.some(r=>r.id===g.restorationId&&r.kind==='route'));
  const forge=restorations.find(r=>r.kind==='workshop');
  const bridgeRestored=!!gate&&state.progress.restoredIds.includes(gate.restorationId);
  const forgeRestored=!!forge&&state.progress.restoredIds.includes(forge.id);
  const objects: Phaser.GameObjects.GameObject[]=[];
  const own=<T extends Phaser.GameObjects.GameObject>(object:T):T=>{objects.push(object);return object;};
  const sprite=(id:string,at:Vec2,depth:number,scale=1):Phaser.GameObjects.Image=>{
    const asset=getWorldAsset(id),p=project(at.x,at.y);
    const image=own(scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(depth).setName('world-art-'+id));
    image.setScale(asset.width*scale/image.width);
    return image;
  };

  // Soft, irregular colour fields give the reusable sprites a quiet ground plane.
  // Every brush lies inside the real world boundary; there is no decorative grid.
  const outline=corners(bounds);
  polygon(ground,outline.map(p=>({x:p.x,y:p.y+12})),0x112725);
  polygon(ground,outline,0x53634b);
  const random=seeded(70931);
  for (let i=0;i<170;i++) {
    const x=bounds.x+12+random()*(bounds.width-24),y=bounds.y+12+random()*(bounds.height-24);
    const size=20+random()*76,points:Vec2[]=[];
    for(let n=0;n<7;n++) {
      const angle=n*Math.PI*2/7,radius=size*(.55+random()*.45);
      points.push({x:Math.max(bounds.x,Math.min(bounds.x+bounds.width,x+Math.cos(angle)*radius)),y:Math.max(bounds.y,Math.min(bounds.y+bounds.height,y+Math.sin(angle)*radius))});
    }
    worldPolygon(ground,points,[0x72805a,0x9b936b,0x354f42,0x687751][i%4]!,i%4===2?.18:.12);
  }
  ground.lineStyle(3,0x9a9b70,.28);
  outline.forEach((p,i)=>{const next=outline[(i+1)%outline.length]!;ground.lineBetween(p.x,p.y,next.x,next.y);});

  const crossing=gate?encounters.find(e=>e.restorationId===gate.restorationId):undefined;
  const bridgePoint=gate?{x:gate.wall.x+gate.wall.width/2,y:gate.wall.y+gate.wall.height/2}:null;
  const path:Vec2[]=[{x:Math.max(bounds.x+40,region.zone.spawn.x-140),y:region.zone.spawn.y+35},region.zone.spawn];
  if(crossing)path.push(crossing);
  if(bridgePoint)path.push(bridgePoint);
  if(forge)path.push({x:forge.point.x-110,y:forge.point.y},forge.point);
  ribbon(ground,path,105,0x3e5141,.38);
  ribbon(ground,path,86,0x938967,.7);
  ribbon(ground,path,61,0xb0a17a,.36);

  // Water occupies the existing collision barrier, not a new unwalkable region.
  // Its ends stop exactly where the original upper/lower bypasses start.
  let river:Rect|null=null;
  if(gate) {
    const aligned=region.zone.walls.filter(r=>r.x===gate.wall.x&&r.width===gate.wall.width);
    const start=Math.min(gate.wall.y,...aligned.map(r=>r.y));
    const end=Math.max(gate.wall.y+gate.wall.height,...aligned.map(r=>r.y+r.height));
    river={x:gate.wall.x,y:start,width:gate.wall.width,height:end-start};
    for(const y of [bounds.y+(river.y-bounds.y)/2,river.y+river.height+(bounds.y+bounds.height-river.y-river.height)/2]) {
      const trail=[{x:river.x-145,y:Math.min(bounds.y+bounds.height-45,Math.max(bounds.y+45,y+(y<bridgePoint!.y?85:-85)))},{x:river.x-45,y},{x:river.x+river.width+45,y},{x:river.x+river.width+145,y:Math.min(bounds.y+bounds.height-45,Math.max(bounds.y+45,y+(y<bridgePoint!.y?85:-85)))}];
      ribbon(ground,trail,34,0xa99a76,.38);
    }
    polygon(ground,corners(river),0x1f3a3b);
    const inset={x:river.x+7,y:river.y+6,width:river.width-14,height:river.height-12};
    polygon(ground,corners(inset),0x365958);
    for(const x of [river.x,river.x+river.width]) {
      const a=project(x,river.y),b=project(x,river.y+river.height);
      ground.lineStyle(8,0x293d36,.9).lineBetween(a.x,a.y,b.x,b.y);
      ground.lineStyle(2,0xa5ad87,.45).lineBetween(a.x,a.y,b.x,b.y);
    }
    // Bank reeds are decorative only and remain inside the blocked strips.
    for(let i=0;i<20;i++) {
      const y=river.y+18+i*(river.height-36)/19;
      if(y>gate.wall.y-12&&y<gate.wall.y+gate.wall.height+12)continue;
      const p=project(i%2?river.x+5:river.x+river.width-5,y);
      ground.lineStyle(1.5,bridgeRestored?0xa4ad6a:0x958868,.75).lineBetween(p.x,p.y,p.x-4,p.y-10).lineBetween(p.x,p.y,p.x+3,p.y-14);
    }
  }

  // Scattered small flat stones decorate the ground without advertising blockers.
  for(let i=0;i<65;i++) {
    const x=bounds.x+20+random()*(bounds.width-40),y=bounds.y+20+random()*(bounds.height-40);
    if(river&&x>river.x-12&&x<river.x+river.width+12&&y>river.y-12&&y<river.y+river.height+12)continue;
    const p=project(x,y);ground.fillStyle(i%2?0xa0a087:0x3f5546,.36).fillEllipse(p.x,p.y,3+random()*8,2+random()*3);
  }
  const water=own(scene.add.graphics().setDepth(-7000).setName('world-art-water'));
  if(bridgePoint) {
    // The full low bridge deck stays below feet. No tall baked rails hide the hero.
    sprite(bridgeRestored?'bridge-ready':'bridge-ruined',bridgePoint,-5000);
  }

  // Solid-looking scenery lives outside bounds or over existing blocked water banks.
  const border:Vec2[]=[
    {x:bounds.x+70,y:bounds.y-38},{x:bounds.x+270,y:bounds.y-45},{x:bounds.x+760,y:bounds.y-40},
    {x:bounds.x+bounds.width+40,y:bounds.y+150},{x:bounds.x+bounds.width+42,y:bounds.y+410},
    {x:bounds.x+130,y:bounds.y+bounds.height+48},{x:bounds.x+405,y:bounds.y+bounds.height+50},
    {x:bounds.x+850,y:bounds.y+bounds.height+45},{x:bounds.x-42,y:bounds.y+140},{x:bounds.x-45,y:bounds.y+485}
  ];
  border.forEach((at,index)=>{const p=project(at.x,at.y);sprite('pine',at,p.y,.85+(index%3)*.1);});
  for(const [index,at] of [
    {x:bounds.x-28,y:bounds.y+330},{x:bounds.x+bounds.width+30,y:bounds.y+290},
    {x:bounds.x+660,y:bounds.y-25},{x:bounds.x+650,y:bounds.y+bounds.height+30}
  ].entries()) {const p=project(at.x,at.y);sprite('rock',at,p.y,.8+index*.07);}
  if(river&&gate) {
    for(const y of [river.y+45,river.y+river.height-45]) {
      const at={x:river.x+river.width/2,y},p=project(at.x,at.y);sprite('rock',at,p.y,.65);
    }
  }

  let forgeSprite:Phaser.GameObjects.Image|null=null;
  let forgePoint:Vec2|null=null;
  if(forge) {
    forgePoint=project(forge.point.x,forge.point.y);
    // An open working courtyard uses the existing passable interaction area.
    worldPolygon(ground,[{x:forge.point.x-100,y:forge.point.y-80},{x:forge.point.x+100,y:forge.point.y-80},{x:forge.point.x+100,y:forge.point.y+80},{x:forge.point.x-100,y:forge.point.y+80}],forgeRestored?0x9b8c68:0x7d7e69,.65);
    forgeSprite=sprite(forgeRestored?'forge-ready':'forge-ruined',forge.point,forgePoint.y+14);
  }
  const warmth=own(scene.add.graphics().setDepth(-4500).setName('world-art-forge-light'));

  // Keep the actual scouting positions readable. The physical bridge is separate.
  for(const encounter of encounters) {
    const restored=state.progress.restoredIds.includes(encounter.restorationId),p=project(encounter.x,encounter.y);
    const signal=own(scene.add.graphics().setDepth(p.y-2).setName('place-'+encounter.id));
    signal.lineStyle(2,restored?0xb7d79a:0xe6bf79,.8).strokeEllipse(p.x,p.y,65,30);
    if(getDefinition(state.content.restorations,encounter.restorationId).kind==='route') {
      signal.lineStyle(4,0x544d37).lineBetween(p.x-17,p.y-3,p.x-17,p.y-32);
      polygon(signal,[{x:p.x-16,y:p.y-32},{x:p.x+2,y:p.y-28},{x:p.x-16,y:p.y-20}],restored?0x80a888:0xd9ac68);
    }
    own(scene.add.text(p.x,p.y+28,encounter.name+(restored?'  ✓':''),{fontFamily:'Georgia, serif',fontSize:'17px',color:restored?'#d9e7bc':'#f1deb3',stroke:'#27372e',strokeThickness:4,align:'center'}).setOrigin(.5,0).setDepth(p.y+80));
  }

  const layer:WorldArtLayer={objects,bridge:gate?(bridgeRestored?'restored':'ruined'):null,workshop:forge?(forgeRestored?'restored':'ruined'):null,
    update(s) {
      // Cosmetic motion uses simulation time: modal/visibility pauses cannot advance it.
      water.clear();
      if(river)for(let i=0;i<12;i++) {
        const y=river.y+12+((i*43+s.time*9)%(river.height-24));
        const x=river.x+16+(i%3)*11,a=project(x,y),b=project(x+13,y+3);
        water.lineStyle(1.3,0xb9d1b3,.16+.08*Math.sin(s.time+i)).lineBetween(a.x,a.y,b.x,b.y);
      }
      warmth.clear();
      if(forgeRestored&&forgePoint) {
        const glow=.13+Math.sin(s.time*2.7)*.025;
        warmth.fillStyle(0xf1ba61,glow).fillEllipse(forgePoint.x+12,forgePoint.y-7,112,50).fillStyle(0xffda82,glow*.8).fillEllipse(forgePoint.x+12,forgePoint.y-7,61,27);
      }
      if(forgeSprite&&forgePoint) {
        const p=project(s.player.x,s.player.y),rect=forgeSprite.getBounds();
        const behind=p.x>rect.left+rect.width*.12&&p.x<rect.right-rect.width*.12&&p.y>rect.top+rect.height*.22&&p.y<forgePoint.y+22;
        forgeSprite.setAlpha(behind?.42:1);
      }
    }
  };
  layer.update(state);
  return layer;
}
