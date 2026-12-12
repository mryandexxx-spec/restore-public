import Phaser from 'phaser';
import type {GameState} from './core.js';
import {getMap,CELL,SECTION,SECTION_CAP,visibleSections,walkableCell,pathPoints,pathGate,type PlayableMap} from './graybox-layout.js';
import {project} from './projection.js';
import {getWorldAsset} from './world-assets.js';
import {RegionalScenery} from './regional-scenery.js';
import { prepareRegionalGround, type RegionalGroundPlan } from './regional-ground.js';
import { bakeRegionalGround } from './regional-ground-art.js';

export class SectionLandscape {
 private chunks=new Map<string,{key:string;objects:Phaser.GameObjects.GameObject[]}>();
 private signature='';private serial=0;private peak=0;private created=0;private released=0;private bakeMs=0;private maxBakeMs=0;private gateInk:Phaser.GameObjects.Graphics;
 private scenery?:RegionalScenery;
 private sceneryMs=0;
 private maxSceneryMs=0;
 private readonly regional:RegionalGroundPlan|null;
 constructor(private scene:Phaser.Scene,readonly map:PlayableMap){this.gateInk=scene.add.graphics().setDepth(-200);this.regional=map.id==='lesorechye'?prepareRegionalGround(map):null;}
 private dispose(id:string):void {const chunk=this.chunks.get(id);if(!chunk)return;chunk.objects.forEach(o=>o.destroy());this.scene.textures.remove(chunk.key);this.chunks.delete(id);this.released++;}
 destroy():void {for(const id of [...this.chunks.keys()])this.dispose(id);this.scenery?.destroy();this.gateInk.destroy();}
 diagnostics(){return{mapId:this.map.id,sectionSize:SECTION,cap:SECTION_CAP,resident:this.chunks.size,peak:this.peak,created:this.created,released:this.released,bakeCpuMs:this.bakeMs,maxSectionBakeCpuMs:this.maxBakeMs,...(this.regional?{sceneryCpuMs:this.sceneryMs,maxSceneryUpdateCpuMs:this.maxSceneryMs}:{}),estimatedRgba:this.chunks.size*SECTION*SECTION*4,keys:[...this.chunks.values()].map(c=>c.key)};}
 private bake(id:string,left:number,top:number,state:GameState):void {
  const started=performance.now();
  const key='map-section-'+this.map.id+'-'+this.serial++,texture=this.scene.textures.createCanvas(key,SECTION,SECTION);
  if(!texture)throw new Error('Map section allocation failed');
  const ctx=texture.context;ctx.fillStyle=this.map.id==='lesorechye'?'#294c39':'#233e3b';ctx.fillRect(0,0,SECTION,SECTION);
  // Inverse projection gives bounded authored cells for this section only.
  const inverse=(x:number,y:number)=>({x:(x/.72+y/.36)/2,y:(y/.36-x/.72)/2});
  const points=[inverse(left,top),inverse(left+SECTION,top),inverse(left+SECTION,top+SECTION),inverse(left,top+SECTION)];
  const x0=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x))/CELL)*CELL),x1=Math.min(this.map.bounds.width,Math.max(...points.map(p=>p.x)));
  const y0=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y))/CELL)*CELL),y1=Math.min(this.map.bounds.height,Math.max(...points.map(p=>p.y)));
  if(this.regional)bakeRegionalGround(this.scene,ctx,this.regional,left,top,state.progress.restoredIds);
  else {
  for(let y=y0;y<y1;y+=CELL)for(let x=x0;x<x1;x+=CELL){
   const floor=walkableCell(this.map,x,y),p=project(x,y),shade=((x/CELL*13+y/CELL*19)%7);
   ctx.beginPath();ctx.moveTo(p.x-left,p.y-top);for(const q of [project(x+CELL,y),project(x+CELL,y+CELL),project(x,y+CELL)])ctx.lineTo(q.x-left,q.y-top);ctx.closePath();
   ctx.fillStyle=floor?['#6a7751','#6b7953','#6d7a54','#68764f','#6b7851','#697750','#6e7c56'][shade]!:'#294c39';ctx.fill();
   if(floor){ctx.fillStyle='#a5a17b';for(let i=0;i<5;i++){const a=project(x+((i*37+x)%CELL),y+((i*23+y)%CELL));ctx.globalAlpha=.18;ctx.fillRect(a.x-left,a.y-top,2,1);}ctx.globalAlpha=1;}
  }
  // Continuous route strokes use world coordinates so neighbouring chunks agree.
  ctx.lineWidth=28;ctx.lineCap='round';ctx.lineJoin='round';
  for(const path of this.map.paths){const open=(!path.requires||state.progress.restoredIds.includes(path.requires))&&(!path.openAt||(state.visitedPlaces??[]).includes(path.openAt));
   ctx.strokeStyle=open?'rgba(181,164,119,.44)':'rgba(98,92,76,.6)';ctx.beginPath();pathPoints(this.map,path).forEach((p,i)=>{const a=project(p.x,p.y);if(i)ctx.lineTo(a.x-left,a.y-top);else ctx.moveTo(a.x-left,a.y-top);});ctx.stroke();
  }
  }
  // setWrap uploads the painted canvas in Phaser 4.2.1. A second refresh
  // would restore REPEAT on power-of-two textures and sample the opposite edge.
  if(this.regional)texture.setWrap(Phaser.Textures.WrapMode.CLAMP_TO_EDGE);
  else texture.refresh();
  const objects:Phaser.GameObjects.GameObject[]=[this.scene.add.image(left,top,key).setOrigin(0).setDepth(-7000)];
  if(!this.regional){
   for(let y=y0;y<y1;y+=CELL*2)for(let x=x0;x<x1;x+=CELL*2){if(walkableCell(this.map,x,y))continue;
   const p=project(x+40,y+40);if(p.x<left||p.x>=left+SECTION||p.y<top||p.y>=top+SECTION)continue;
   const asset=getWorldAsset((x/CELL+y/CELL)%6?'pine':'rock');const scale=asset.id==='pine'?.52:.7;
   const image=this.scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(p.y).setAlpha(.8);
   image.setScale(asset.width*scale/image.width);objects.push(image);
  }
  for(const place of this.map.places){if(place.id==='secret'&&!(state.visitedPlaces??[]).includes('secret'))continue;const p=project(place.x,place.y);if(p.x<left||p.x>=left+SECTION||p.y<top||p.y>=top+SECTION)continue;
   const done=place.encounterId&&state.content.encounters.some(e=>e.id===place.encounterId&&state.progress.restoredIds.includes(e.restorationId));
   const ink=this.scene.add.graphics().setDepth(p.y-2);ink.fillStyle(done?0xa9d2a0:place.optional?0xb7b399:0xe9c786,.8).fillEllipse(p.x,p.y,54,23).lineStyle(4,0xb4a77a,.9).lineBetween(p.x,p.y,p.x,p.y-52);
   const label=this.scene.add.text(p.x,p.y-65,place.name+(done?' ✓':''),{fontFamily:'Georgia,serif',fontSize:'20px',color:done?'#d9efc2':'#f3d9a1',stroke:'#182e24',strokeThickness:5}).setOrigin(.5,1).setDepth(p.y+150);objects.push(ink,label);
   if(place.id==='village'||place.id==='yard'){const asset=getWorldAsset(done||place.id==='village'?'forge-ready':'forge-ruined'),image=this.scene.add.image(p.x+80,p.y-20,asset.key).setOrigin(asset.anchorX,asset.anchorY).setDepth(p.y-20);image.setScale(220/image.width);objects.push(image);}
  }
  }
  this.chunks.set(id,{key,objects});this.created++;const elapsed=performance.now()-started;this.bakeMs+=elapsed;this.maxBakeMs=Math.max(this.maxBakeMs,elapsed);this.peak=Math.max(this.peak,this.chunks.size);
 }
 update(state:GameState):void {
  const start=this.regional?performance.now():0,baked=this.bakeMs;
  const signature=JSON.stringify([state.progress.restoredIds,(state.visitedPlaces??[]).includes('secret'),this.map.paths.filter(p=>p.openAt&&(state.visitedPlaces??[]).includes(p.openAt)).map(p=>p.id)]);
  if(signature!==this.signature){for(const id of [...this.chunks.keys()])this.dispose(id);this.signature=signature;
   if(this.regional){
    this.scenery?.destroy();
    this.scenery=new RegionalScenery(this.scene,this.regional,state.progress.restoredIds);
   }}
  const camera=this.scene.cameras.main,view=camera.worldView;
  const sections=visibleSections({x:view.x,y:view.y,width:view.width,height:view.height}),wanted=new Set(sections.map(s=>s.id));
  // Release first so boundary crossings cannot double residency.
  for(const id of [...this.chunks.keys()])if(!wanted.has(id))this.dispose(id);
  for(const section of sections)if(!this.chunks.has(section.id))this.bake(section.id,section.x,section.y,state);
  if(this.scenery){
   this.scenery.update(state,view);
   // Separately account for foreground work now that trees outlive their floor.
   const elapsed=Math.max(0,performance.now()-start-(this.bakeMs-baked));
   this.sceneryMs+=elapsed;this.maxSceneryMs=Math.max(this.maxSceneryMs,elapsed);
   return;
  }
  // A stationary landmark can land directly on an approaching actor's face.
  // Hide only the conflicting caption and restore it as the actor passes.
  const bodies=[state.player,...state.enemies.filter(e=>e.hp>0)].map(a=>project(a.x,a.y));
  for(const chunk of this.chunks.values())for(const item of chunk.objects){
   if(!(item instanceof Phaser.GameObjects.Text))continue;
   item.setVisible(!bodies.some(p=>Math.abs(p.x-item.x)<item.width/2+57&&
     p.y>item.y-item.height-5&&p.y<item.y+180));
  }
  this.gateInk.clear();
  for(const path of this.map.paths){const closed=path.requires&&!state.progress.restoredIds.includes(path.requires)||path.openAt&&!(state.visitedPlaces??[]).includes(path.openAt);if(!closed)continue;
   const r=pathGate(this.map,path),p=project(r.x,r.y),q=project(r.x+r.width,r.y+r.height);
   this.gateInk.lineStyle(16,0xba785b,.95).lineBetween(p.x,p.y-7,q.x,q.y-7);
  }
 }
}
export function stateMap(state:GameState):PlayableMap|undefined {return state.phase==='arena'||state.phase==='result'?getMap(state.content.encounters.find(e=>e.id===state.encounterId)?.arenaId):getMap(state.regionId);}
