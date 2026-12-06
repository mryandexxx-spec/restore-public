import Phaser from 'phaser';
import type { GameState } from './core.js';
import { getDefinition, type Rect, type Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';
import { worldMeadowPlan, type MeadowTrail } from './meadow-layout.js';
import { buildMeadowArt, type MeadowDiagnostics } from './meadow-art.js';

/** Presentation only. The existing zone and committed progress remain authoritative. */
export interface WorldArtLayer {
  objects: Phaser.GameObjects.GameObject[];
  bridge: 'ruined' | 'restored' | null;
  workshop: 'ruined' | 'restored' | null;
  meadowDiagnostics(): MeadowDiagnostics;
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
function seeded(seed: number): () => number {
  let value=seed>>>0;
  return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}

/** Fixed world-space brushes. There is no full-scene backdrop or generated texture. */
export function paintGroundPatch(g: Phaser.GameObjects.Graphics, centre: Vec2, radiusX: number, radiusY: number, color: number, seed: number, alpha=.25, bounds?: Rect): void {
  const random=seeded(seed),radii=Array.from({length:18},()=>.83+random()*.17);
  for(let layer=0;layer<3;layer++) {
    const scale=1-layer*.12;
    const points=radii.map((radius,i)=>{
      const angle=i*Math.PI*2/radii.length;
      let x=centre.x+Math.cos(angle)*radiusX*radius*scale,y=centre.y+Math.sin(angle)*radiusY*radius*scale;
      if(bounds){x=Math.max(bounds.x,Math.min(bounds.x+bounds.width,x));y=Math.max(bounds.y,Math.min(bounds.y+bounds.height,y));}
      return{x,y};
    });
    worldPolygon(g,points,color,alpha/3);
  }
}

/** Shared material vocabulary for the traversable meadow and fighting clearing. */
export function paintNaturalGround(g: Phaser.GameObjects.Graphics, bounds: Rect, seed: number): void {
  const random=seeded(seed),outline=corners(bounds);
  polygon(g,outline.map(p=>({x:p.x,y:p.y+9})),0x1b3027);
  polygon(g,outline,0x53634b);
  // Soft overlapping fields replace the earlier angular camouflage pattern.
  for(let i=0;i<58;i++) {
    const centre={x:bounds.x+random()*bounds.width,y:bounds.y+random()*bounds.height};
    const radius=50+random()*110;
    paintGroundPatch(g,centre,radius,radius*.7,[0x8e9769,0x2d4938,0xafa174,0x667c51][i%4]!,seed+i*173,.12+random()*.1,bounds);
  }
  // Fine ground grain supports the separate painted tufts rather than imitating them.
  for(let i=0;i<140;i++) {
    const x=bounds.x+8+random()*(bounds.width-16),y=bounds.y+8+random()*(bounds.height-16),p=project(x,y);
    const edge=Math.min(x-bounds.x,bounds.x+bounds.width-x,y-bounds.y,bounds.y+bounds.height-y);
    if(edge>145&&random()>.32)continue;
    const shade=i%3===0?0xa9b17a:i%3===1?0x3e593c:0x73845b;
    g.fillStyle(shade,.2+random()*.12).fillEllipse(p.x,p.y,3+random()*4,1+random());
  }
  // Uneven exposed turf along the physical edge; no extra walkable-looking land.
  for(let side=0;side<4;side++) {
    const a=outline[side]!,b=outline[(side+1)%4]!,length=Math.hypot(b.x-a.x,b.y-a.y),count=Math.ceil(length/15);
    for(let i=0;i<count;i++) {
      const t=i/count,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
      g.lineStyle(1.5,i%3?0x8a9567:0x3c563c,.3).lineBetween(x,y,x+(b.x-a.x)/count*.7,y+(b.y-a.y)/count*.7-1);
      if(side===1||side===2)g.lineStyle(1,0x2d4230,.28).lineBetween(x,y+2,x+1,y+4+random()*4);
    }
  }
}

function ribbon(g:Phaser.GameObjects.Graphics,points:readonly Vec2[],width:number,color:number,alpha:number):void {
  const left:Vec2[]=[],right:Vec2[]=[];
  points.forEach((point,i)=>{
    const previous=points[Math.max(0,i-1)]!,next=points[Math.min(points.length-1,i+1)]!;
    const length=Math.hypot(next.x-previous.x,next.y-previous.y)||1;
    const half=width*(.5+.035*Math.sin(i*.47)+.02*Math.sin(i*1.1));
    const dx=-(next.y-previous.y)/length*half,dy=(next.x-previous.x)/length*half;
    left.push({x:point.x+dx,y:point.y+dy});right.push({x:point.x-dx,y:point.y-dy});
  });
  worldPolygon(g,[...left,...right.reverse()],color,alpha);
}
export function paintTrail(g:Phaser.GameObjects.Graphics,trail:MeadowTrail,seed:number):void {
  if(trail.points.length<2)return;
  const {points:path,width}=trail,random=seeded(seed);
  ribbon(g,path,width*1.2,0x7d7a55,.22);
  ribbon(g,path,width,0x9d8b63,.42);
  ribbon(g,path,width*.72,0xb5a17a,.18);
  // Small worn patches break up the road without creating a repeated centre seam.
  for(let i=1;i<path.length;i+=2) {
    const a=path[i-1]!,b=path[i]!,length=Math.hypot(b.x-a.x,b.y-a.y)||1,offset=(random()-.5)*width*.7;
    const at={x:b.x-(b.y-a.y)/length*offset,y:b.y+(b.x-a.x)/length*offset};
    const p=project(at.x,at.y);
    g.fillStyle(i%3?0xc0ad85:0x5b674d,.23).fillEllipse(p.x,p.y,5+random()*8,2+random()*3);
  }
}

export function buildWorldArt(scene: Phaser.Scene, ground: Phaser.GameObjects.Graphics, state: GameState): WorldArtLayer {
  const region=getDefinition(state.content.regions,state.regionId),bounds=region.zone.bounds;
  const meadowPlan=worldMeadowPlan(state.content,state.regionId);
  const encounters=state.content.encounters.filter(e=>e.regionId===region.id);
  const restorations=state.content.restorations.filter(r=>r.regionId===region.id);
  const gate=region.gates.find(g=>restorations.some(r=>r.id===g.restorationId&&r.kind==='route'));
  const forge=restorations.find(r=>r.kind==='workshop');
  const bridgeRestored=!!gate&&state.progress.restoredIds.includes(gate.restorationId);
  const forgeRestored=!!forge&&state.progress.restoredIds.includes(forge.id);
  const objects: Phaser.GameObjects.GameObject[]=[];
  const treeOccluders:Phaser.GameObjects.Image[]=[];
  const own=<T extends Phaser.GameObjects.GameObject>(object:T):T=>{objects.push(object);return object;};
  const sprite=(id:string,at:Vec2,depth:number,scale=1):Phaser.GameObjects.Image=>{
    const asset=getWorldAsset(id),p=project(at.x,at.y);
    const image=own(scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(depth).setName('world-art-'+id));
    image.setScale(asset.width*scale/image.width);
    return image;
  };

  paintNaturalGround(ground,bounds,70931);
  const random=seeded(70931);

  const bridgePoint=gate?{x:gate.wall.x+gate.wall.width/2,y:gate.wall.y+gate.wall.height/2}:null;
  meadowPlan.trails.forEach((trail,index)=>paintTrail(ground,trail,701+index*17));

  // Water occupies the existing collision barrier, not a new unwalkable region.
  // Its ends stop exactly where the original upper/lower bypasses start.
  const river=meadowPlan.water[0]??null;
  if(gate&&river) {
    polygon(ground,corners(river),0x1f3a3b);
    const inset={x:river.x+7,y:river.y+6,width:river.width-14,height:river.height-12};
    polygon(ground,corners(inset),0x365958);
    for(const x of [river.x,river.x+river.width]) {
      // Short irregular rock lips stay within the blocked rectangle.
      for(let y=river.y;y<river.y+river.height;y+=18) {
        const inward=x===river.x?1:-1;
        const a=project(x+inward*(2+random()*3),y),b=project(x+inward*(2+random()*3),Math.min(y+19,river.y+river.height));
        ground.lineStyle(6,0x293d36,.88).lineBetween(a.x,a.y,b.x,b.y);
        ground.lineStyle(1.5,0xa4a681,.42).lineBetween(a.x,a.y-1,b.x,b.y-1);
      }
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
  border.forEach((at,index)=>{
    const p=project(at.x,at.y);treeOccluders.push(sprite('pine',at,p.y,.76+(index%3)*.11));
    if(index%2===0) {
      const companion={x:at.x+(at.x<bounds.x?-40:at.x>bounds.x+bounds.width?40:48),y:at.y+(at.y<bounds.y?-42:at.y>bounds.y+bounds.height?42:-34)};
      const q=project(companion.x,companion.y);treeOccluders.push(sprite('pine',companion,q.y,.52+(index%3)*.06));
    }
  });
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
    paintGroundPatch(ground,forge.point,125,105,forgeRestored?0xb09b70:0x8c8d75,715,.7,bounds);
    for(let i=0;i<18;i++) {
      const angle=i*2.3999,radius=38+random()*60,p=project(forge.point.x+Math.cos(angle)*radius,forge.point.y+Math.sin(angle)*radius*.7);
      ground.fillStyle(forgeRestored?0xb7aa86:0x9b9b80,.4).fillEllipse(p.x,p.y,8+random()*10,4+random()*4);
    }
    forgeSprite=sprite(forgeRestored?'forge-ready':'forge-ruined',forge.point,forgePoint.y+14);
  }
  const warmth=own(scene.add.graphics().setDepth(-4500).setName('world-art-forge-light'));
  const meadow=buildMeadowArt(scene,meadowPlan);objects.push(...meadow.objects);

  // Keep the actual scouting positions readable. The physical bridge is separate.
  for(const encounter of encounters) {
    const restored=state.progress.restoredIds.includes(encounter.restorationId),p=project(encounter.x,encounter.y);
    const restoration=getDefinition(state.content.restorations,encounter.restorationId);
    const signal=own(scene.add.graphics().setDepth(p.y-2).setName('place-'+encounter.id));
    signal.lineStyle(2,restored?0xb7d79a:0xe6bf79,.8).strokeEllipse(p.x,p.y,65,30);
    if(restoration.kind==='route') {
      signal.lineStyle(4,0x544d37).lineBetween(p.x-17,p.y-3,p.x-17,p.y-32);
      polygon(signal,[{x:p.x-16,y:p.y-32},{x:p.x+2,y:p.y-28},{x:p.x-16,y:p.y-20}],restored?0x80a888:0xd9ac68);
    }
    own(scene.add.text(p.x,p.y+28,(restored?restoration.name:encounter.name)+(restored?'  ✓':''),{fontFamily:'Georgia, serif',fontSize:'17px',color:restored?'#d9e7bc':'#f1deb3',stroke:'#27372e',strokeThickness:4,align:'center'}).setOrigin(.5,0).setDepth(p.y+80));
  }

  const layer:WorldArtLayer={objects,bridge:gate?(bridgeRestored?'restored':'ruined'):null,workshop:forge?(forgeRestored?'restored':'ruined'):null,
    meadowDiagnostics:()=>meadow.diagnostics(),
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
      const feet=project(s.player.x,s.player.y);
      for(const tree of treeOccluders) {
        const rect=tree.getBounds(),covered=feet.y<tree.depth+10&&feet.y>rect.top+rect.height*.25&&feet.x>rect.left+rect.width*.2&&feet.x<rect.right-rect.width*.2;
        tree.setAlpha(covered?.5:1);
      }
    }
  };
  layer.update(state);
  return layer;
}

