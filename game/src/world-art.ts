import Phaser from 'phaser';
import type { GameState } from './core.js';
import { getDefinition, type Rect, type Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';
import { worldMeadowPlan, type MeadowTrail } from './meadow-layout.js';
import { buildMeadowArt, type MeadowDiagnostics } from './meadow-art.js';
import { paintSceneryShadow } from './scenery-light.js';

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
function softLoop(points: readonly Vec2[]): Vec2[] {
  const result:Vec2[]=[];
  for(let i=0;i<points.length;i++) {
    const a=points[(i+points.length-1)%points.length]!,b=points[i]!,c=points[(i+1)%points.length]!,d=points[(i+2)%points.length]!;
    for(let step=0;step<4;step++) {
      const t=step/4,t2=t*t,t3=t2*t;
      const axis=(key:'x'|'y')=>.5*(2*b[key]+(-a[key]+c[key])*t+(2*a[key]-5*b[key]+4*c[key]-d[key])*t2+(-a[key]+3*b[key]-3*c[key]+d[key])*t3);
      result.push({x:axis('x'),y:axis('y')});
    }
  }
  return result;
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

/** Dark root/needle ground outside the movement boundary, never a new meadow. */
export function paintWoodlandEdge(g: Phaser.GameObjects.Graphics, bounds: Rect, seed: number, openRight = false): void {
  const random=seeded(seed),rings:Vec2[][]=[[],[],[]];
  // Unequal root shelves dissolve into the scene background instead of drawing
  // a second straight-sided island. No trail or low meadow extends into them.
  for(let side=0;side<4;side++)for(let i=0;i<14;i++) {
    const t=i/14,spread=75+Math.sin((side*14+i)*.63+seed)*23+random()*12;
    for(let layer=0;layer<rings.length;layer++) {
      const reach=spread*(1.55-layer*.38);
      const point=side===0?{x:bounds.x+t*bounds.width,y:bounds.y-reach}
        :side===1?{x:bounds.x+bounds.width+(openRight?0:reach),y:bounds.y+t*bounds.height}
        :side===2?{x:bounds.x+(1-t)*bounds.width,y:bounds.y+bounds.height+reach}
        :{x:bounds.x-reach,y:bounds.y+(1-t)*bounds.height};
      rings[layer]!.push(point);
    }
  }
  rings.forEach((points,index)=>worldPolygon(g,softLoop(points),[0x18312c,0x1d372e,0x263e2f][index]!,.56));
}

/** Shared material vocabulary for the traversable meadow and fighting clearing. */
export function paintNaturalGround(g: Phaser.GameObjects.Graphics, bounds: Rect, seed: number): void {
  const random=seeded(seed),outline=corners(bounds);
  polygon(g,outline,0x4d6348);
  // Broad quiet colour fields support the route and foreground silhouettes.
  for(let i=0;i<22;i++) {
    const centre={x:bounds.x+random()*bounds.width,y:bounds.y+random()*bounds.height};
    const radius=105+random()*125;
    paintGroundPatch(g,centre,radius,radius*.76,[0x85916c,0x2e4d39,0x838361,0x6a8058][i%4]!,seed+i*173,.12+random()*.06,bounds);
  }
  // The clearing meets cool forest soil; its actual traversable boundary stays
  // legible through value and roots, without a raised geometric slab.
  for(const [index,fraction] of [.08,.34,.65,.92].entries())for(const far of [false,true]) {
    paintGroundPatch(g,{x:bounds.x+bounds.width*fraction,y:bounds.y+(far?bounds.height:0)},155,58,0x213f30,seed+400+index*7+Number(far),.4,bounds);
    paintGroundPatch(g,{x:bounds.x+(far?bounds.width:0),y:bounds.y+bounds.height*fraction},58,130,0x213f30,seed+500+index*7+Number(far),.38,bounds);
  }
  // Fine ground grain supports the separate painted tufts rather than imitating them.
  for(let i=0;i<90;i++) {
    const x=bounds.x+8+random()*(bounds.width-16),y=bounds.y+8+random()*(bounds.height-16),p=project(x,y);
    const edge=Math.min(x-bounds.x,bounds.x+bounds.width-x,y-bounds.y,bounds.y+bounds.height-y);
    if(edge>145&&random()>.32)continue;
    const shade=i%3===0?0x8d9d72:i%3===1?0x3b583d:0x6c8159;
    g.fillStyle(shade,.16+random()*.08).fillEllipse(p.x,p.y,3+random()*4,1+random());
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
  ribbon(g,path,width*1.2,0x7c7d5c,.18);
  ribbon(g,path,width,0xa18f6d,.32);
  ribbon(g,path,width*.69,0xb4a080,.1);
  // Small worn patches break up the road without creating a repeated centre seam.
  for(let i=1;i<path.length;i+=2) {
    const a=path[i-1]!,b=path[i]!,length=Math.hypot(b.x-a.x,b.y-a.y)||1,offset=(random()-.5)*width*.7;
    const at={x:b.x-(b.y-a.y)/length*offset,y:b.y+(b.x-a.x)/length*offset};
    const p=project(at.x,at.y);
    g.fillStyle(i%3?0xb7a381:0x52654b,.17).fillEllipse(p.x,p.y,8+random()*10,3+random()*3);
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
  const shadows=own(scene.add.graphics().setDepth(-5800).setName('world-ground-shadows'));
  const sprite=(id:string,at:Vec2,depth:number,scale=1):Phaser.GameObjects.Image=>{
    const asset=getWorldAsset(id),p=project(at.x,at.y);
    const image=own(scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(depth).setName('world-art-'+id));
    image.setScale(asset.width*scale/image.width);
    paintSceneryShadow(shadows,p,image.displayWidth,image.displayHeight,id==='pine'?'pine':id==='rock'?'rock':id.startsWith('forge')?'forge':'bridge');
    return image;
  };

  paintWoodlandEdge(ground,bounds,70930);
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
  const border:Array<{at:Vec2;scale:number;tint:number}>=[
    {at:{x:bounds.x+bounds.width*.12,y:bounds.y-62},scale:1.55,tint:0xd9e6d3},
    {at:{x:bounds.x+bounds.width*.22,y:bounds.y-105},scale:1.25,tint:0xb6cfb9},
    {at:{x:bounds.x+bounds.width*.67,y:bounds.y-50},scale:1.64,tint:0xe4ecd8},
    {at:{x:bounds.x+bounds.width*.77,y:bounds.y-95},scale:1.29,tint:0xbad1bc},
    {at:{x:bounds.x-48,y:bounds.y+bounds.height*.21},scale:1.43,tint:0xd8e5d0},
    {at:{x:bounds.x-105,y:bounds.y+bounds.height*.33},scale:1.14,tint:0xafc9b2},
    {at:{x:bounds.x-67,y:bounds.y+bounds.height*.76},scale:1.48,tint:0xe0e8ce},
    {at:{x:bounds.x+bounds.width+65,y:bounds.y+bounds.height*.17},scale:1.55,tint:0xdde8d1},
    {at:{x:bounds.x+bounds.width+104,y:bounds.y+bounds.height*.29},scale:1.19,tint:0xb6ceb8},
    {at:{x:bounds.x+bounds.width*.16,y:bounds.y+bounds.height+112},scale:1.16,tint:0xbed0b4},
    {at:{x:bounds.x+bounds.width*.69,y:bounds.y+bounds.height+133},scale:1.25,tint:0xc9d9be},
    {at:{x:bounds.x+bounds.width*.81,y:bounds.y+bounds.height+172},scale:1.04,tint:0xa9c0ab}
  ];
  border.forEach(({at,scale,tint},index)=>{
    paintGroundPatch(ground,at,95*scale,63*scale,0x263e2e,7900+index*17,.52);
    const p=project(at.x,at.y);treeOccluders.push(sprite('pine',at,p.y,scale).setTint(tint));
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
        // The source has transparent side margins and an open side bay. Keep a
        // hero beside the left post from fading the whole enlarged pavilion.
        const behind=p.x>rect.left+rect.width*.2&&p.x<rect.right-rect.width*.18&&p.y>rect.top+rect.height*.22&&p.y<forgePoint.y+22;
        forgeSprite.setAlpha(behind?.42:1);
      }
      const feet=project(s.player.x,s.player.y);
      for(const tree of treeOccluders) {
        const rect=tree.getBounds(),covered=feet.y<tree.depth+12&&feet.y>rect.top+rect.height*.18&&feet.x>rect.left+rect.width*.15&&feet.x<rect.right-rect.width*.15;
        tree.setAlpha(covered?.32:1);
      }
    }
  };
  layer.update(state);
  return layer;
}

