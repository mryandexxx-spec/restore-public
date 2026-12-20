import Phaser from 'phaser';
import type { GameState } from './core.js';
import { getDefinition, type Rect, type Vec2 } from './content.js';
import { project } from './assets.js';
import { getWorldAsset } from './world-assets.js';
import { worldMeadowPlan, type MeadowTrail } from './meadow-layout.js';
import { buildMeadowArt, type MeadowDiagnostics } from './meadow-art.js';
import { siteFrames, residentWidth } from './regional-sites.js';
import { ActorGroundShadow, createSceneryShadow } from './scenery-light.js';
import { paintLandscapeBackdrop, buildLandscapeMargin, buildLandscapeDepth } from './landscape-edge.js';
import { LANDSCAPE_TEXTURE, landscapeFrame } from './landscape-assets.js';
import { buildWorldTerrain, buildForestDetails, type TerrainDiagnostics } from './terrain-art.js';
import { riverSection } from './terrain-layout.js';
import { buildSceneAtmosphere, roadLamp, type AtmosphereDiagnostics } from './scene-atmosphere.js';

/** Presentation only. The existing zone and committed progress remain authoritative. */
export interface WorldArtLayer {
  objects: Phaser.GameObjects.GameObject[];
  bridge: 'ruined' | 'restored' | null;
  workshop: 'ruined' | 'restored' | null;
  meadowDiagnostics(): MeadowDiagnostics;
  terrainDiagnostics(): TerrainDiagnostics;
  atmosphereDiagnostics(): AtmosphereDiagnostics;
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
    worldPolygon(g,softLoop(points),color,alpha/3);
  }
}

/** Shared material vocabulary for the traversable meadow and fighting clearing. */
export function paintNaturalGround(g: Phaser.GameObjects.Graphics, bounds: Rect, seed: number): void {
  const random=seeded(seed);
  // The clearing is a collection of overlapping meadow fields within a larger
  // forest floor. No opaque rect or clipped brush edge reveals the collision box.
  const centre={x:bounds.x+bounds.width*.5,y:bounds.y+bounds.height*.5};
  paintGroundPatch(g,centre,bounds.width*.77,bounds.height*.86,0x546747,seed+3,.8);
  for(let i=0;i<24;i++) {
    const at={x:bounds.x+random()*bounds.width,y:bounds.y+random()*bounds.height};
    const radius=120+random()*130;
    paintGroundPatch(g,at,radius,radius*.76,[0x85916c,0x2e4d39,0x838361,0x6a8058][i%4]!,seed+i*173,.11+random()*.05);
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
  const encounters=state.content.encounters.filter(e => !e.activity && e.regionId===region.id);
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
    const young=id==='sapling',frame=landscapeFrame('sapling'),asset=young?null:getWorldAsset(id),p=project(at.x,at.y);
    const image=own(scene.add.image(p.x,p.y,young?LANDSCAPE_TEXTURE:asset!.key,young?'sapling':undefined)
      .setOrigin(young?frame.anchorX:asset!.anchorX,young?frame.anchorY:asset!.anchorY).setDepth(depth).setName('world-art-'+id));
    image.setScale((young?148:asset!.width)*scale/image.width);
    own(createSceneryShadow(scene,shadows,image,id==='pine'||id==='sapling'?'pine':id==='rock'?'rock':id.startsWith('forge')?'forge':'bridge'));
    return image;
  };

  paintLandscapeBackdrop(ground,bounds,70930);
  objects.push(...buildLandscapeDepth(scene,bounds,70929));

  const bridgePoint=gate?{x:gate.wall.x+gate.wall.width/2,y:gate.wall.y+gate.wall.height/2}:null;
  // Keep the doorway beside the service point so that approaching it
  // doesn't turn the entire building transparent in the victory view.
  const pavilion=forge?{x:forge.point.x+89,y:forge.point.y-115}:undefined;
  const terrain=buildWorldTerrain(scene,meadowPlan,pavilion);objects.push(...terrain.objects);
  const river=meadowPlan.water[0]??null;
  const water=own(scene.add.graphics().setDepth(-7000).setName('world-art-water'));
  if(bridgePoint) {
    // The full low bridge deck stays below feet. No tall baked rails hide the hero.
    const deck=sprite(bridgeRestored?'bridge-ready':'bridge-ruined',bridgePoint,-5000);
    if(!bridgeRestored)deck.setTint(0x9ca9bb);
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
    const p=project(at.x,at.y);treeOccluders.push(sprite(index%3===1?'sapling':'pine',at,p.y,scale).setTint(tint));
  });
  for(const [index,at] of [
    {x:bounds.x-28,y:bounds.y+330},{x:bounds.x+bounds.width+30,y:bounds.y+290},
    {x:bounds.x+660,y:bounds.y-25},{x:bounds.x+650,y:bounds.y+bounds.height+30}
  ].entries()) {const p=project(at.x,at.y);sprite('rock',at,p.y,.8+index*.07);}
  if(river&&gate) {
    for(const y of [river.y+45,river.y+river.height-45]) {
      const section=riverSection(river,y),at={x:section.left+6,y},p=project(at.x,at.y);sprite('rock',at,p.y,.65);
    }
  }

  objects.push(...buildLandscapeMargin(scene,bounds,7917,{paintedSurface:true,rock(at,scale){const p=project(at.x,at.y);sprite('rock',at,p.y,scale);}}));
  objects.push(...buildForestDetails(scene,bounds));

  let forgeSprite:Phaser.GameObjects.Image|null=null;
  let forgePoint:Vec2|null=null;
  if(pavilion) {
    forgePoint=project(pavilion.x,pavilion.y);
    forgeSprite=sprite(forgeRestored?'forge-ready':'forge-ruined',pavilion,forgePoint.y+14);
    if(!forgeRestored)forgeSprite.setTint(0xb9c2de);
  }
  const meadow=buildMeadowArt(scene,meadowPlan);objects.push(...meadow.objects);
  const atmosphere=buildSceneAtmosphere(scene,bounds,'world',forgeRestored&&forgeSprite?forgeSprite:undefined);
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const lamps:((time:number)=>void)[]=[];
  const resident=(id:'farmer'|'weaver',at:Vec2)=>{
    const texture=getWorldAsset('lesorechye').key,atlas=scene.textures.get(texture);
    const [x,y,w,h,ax,ay]=siteFrames[id],p=project(at.x,at.y);
    if(!atlas.has(id))atlas.add(id,0,x,y,w,h);
    const person=own(scene.add.image(p.x,p.y,texture,id).setOrigin(ax,ay).setScale(residentWidth(id)/w).setDepth(p.y));
    // Reuse the actor's alpha projection without allocating a new penumbra
    // texture for each person. Its source positions are local to the root.
    const shadow=new ActorGroundShadow(scene);
    shadow.update([person.setPosition(0,0)],false);
    person.setPosition(p.x,p.y);
    own(shadow.root.setPosition(p.x,p.y).setDepth(-5800));
    treeOccluders.push(person);
  };
  resident('weaver',{x:338,y:438});
  resident('farmer',{x:813,y:327});
  if(bridgePoint&&bridgeRestored){
    resident('weaver',{x:bridgePoint.x-108,y:bridgePoint.y-160});
    const p=project(bridgePoint.x,bridgePoint.y);
    // Opposite corners of the painted deck. Low lanterns leave the
    // crossing unobstructed. Their light catches both banks.
    for(const dy of [-57,58])lamps.push(roadLamp(scene,objects,p.x,p.y+dy,-4900,-5600));
  }
  if(forge&&forgeRestored)resident('farmer',{x:forge.point.x+170,y:forge.point.y-16});
  objects.push(...atmosphere.objects);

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
    meadowDiagnostics:()=>meadow.diagnostics(),terrainDiagnostics:()=>terrain.diagnostics(),atmosphereDiagnostics:()=>atmosphere.diagnostics(),
    update(s) {
      // Cosmetic motion uses simulation time: modal/visibility pauses cannot advance it.
      meadow.update(s.time);
      const time=reduce.matches?0:s.time;
      for(const lamp of lamps)lamp(time);
      water.clear();
      if(river)for(let i=0;i<(bridgeRestored?30:12);i++) {
        const y=river.y+12+((i*43+time*(bridgeRestored?19+i%7:9))%(river.height-24));
        const section=riverSection(river,y),fraction=.16+(i%4)*.21;
        const a=project(section.left+(section.right-section.left)*fraction,y);
        const nextY=Math.min(river.y+river.height-1,y+8+i%11),next=riverSection(river,nextY),b=project(next.left+(next.right-next.left)*fraction,nextY);
        const wave=Math.sin(time*1.6+i);
        if(bridgeRestored)water.lineStyle(5,0x6fd3c4,.11+.07*wave).lineBetween(a.x,a.y,b.x,b.y);
        water.lineStyle(bridgeRestored?1.6:1,0xcdf9dd,(bridgeRestored?.37:.13)*(1+.6*wave)).lineBetween(a.x,a.y,b.x,b.y);
      }
      if(forgeSprite&&forgePoint) {
        const p=project(s.player.x,s.player.y),rect=forgeSprite.getBounds();
        // The source has transparent side margins and an open side bay. Keep a
        // hero beside the left post from fading the whole enlarged pavilion.
        const behind=p.x>rect.left+rect.width*.2&&p.x<rect.right-rect.width*.18&&p.y>rect.top+rect.height*.22&&p.y<forgePoint.y+22;
        const byPost=p.x<=rect.left+rect.width*.2 && p.y>forgePoint.y-60;
        forgeSprite.setDepth(byPost?Math.min(p.y-1,forgePoint.y+14):forgePoint.y+14).setAlpha(behind?.42:1);
      }
      atmosphere.update(s.time);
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

