import Phaser from 'phaser';
import type {GameState} from './core.js';
import {getMap,SECTION,SECTION_CAP,visibleSections,type PlayableMap} from './graybox-layout.js';
import {RegionalScenery} from './regional-scenery.js';
import { prepareRegionalGround, type RegionalGroundPlan } from './regional-ground.js';
import { bakeRegionalGround } from './regional-ground-art.js';

export class SectionLandscape {
 private chunks=new Map<string,{key:string;objects:Phaser.GameObjects.GameObject[]}>();
 private signature='';private serial=0;private peak=0;private created=0;private released=0;private bakeMs=0;private maxBakeMs=0;
 private scenery?:RegionalScenery;
 private sceneryMs=0;
 private maxSceneryMs=0;
 private readonly regional:RegionalGroundPlan;
 constructor(private scene:Phaser.Scene,readonly map:PlayableMap){this.regional=prepareRegionalGround(map);}
 private dispose(id:string):void {const chunk=this.chunks.get(id);if(!chunk)return;chunk.objects.forEach(o=>o.destroy());this.scene.textures.remove(chunk.key);this.chunks.delete(id);this.released++;}
 destroy():void {for(const id of [...this.chunks.keys()])this.dispose(id);this.scenery?.destroy();}
 diagnostics(){return{mapId:this.map.id,sectionSize:SECTION,cap:SECTION_CAP,resident:this.chunks.size,peak:this.peak,created:this.created,released:this.released,bakeCpuMs:this.bakeMs,maxSectionBakeCpuMs:this.maxBakeMs,...(this.regional?{sceneryCpuMs:this.sceneryMs,maxSceneryUpdateCpuMs:this.maxSceneryMs}:{}),estimatedRgba:this.chunks.size*SECTION*SECTION*4,keys:[...this.chunks.values()].map(c=>c.key)};}
 private bake(id:string,left:number,top:number,state:GameState):void {
  const started=performance.now();
  const key='map-section-'+this.map.id+'-'+this.serial++,texture=this.scene.textures.createCanvas(key,SECTION,SECTION);
  if(!texture)throw new Error('Map section allocation failed');
  const ctx=texture.context;ctx.fillStyle=this.map.id==='lesorechye'?'#294c39':'#233e3b';ctx.fillRect(0,0,SECTION,SECTION);
  bakeRegionalGround(this.scene,ctx,this.regional,left,top,state.progress.restoredIds);
  // setWrap uploads the painted canvas in Phaser 4.2.1. A second refresh
  // would restore REPEAT on power-of-two textures and sample the opposite edge.
  texture.setWrap(Phaser.Textures.WrapMode.CLAMP_TO_EDGE);
  const objects:Phaser.GameObjects.GameObject[]=[this.scene.add.image(left,top,key).setOrigin(0).setDepth(-7000)];
  this.chunks.set(id,{key,objects});this.created++;const elapsed=performance.now()-started;this.bakeMs+=elapsed;this.maxBakeMs=Math.max(this.maxBakeMs,elapsed);this.peak=Math.max(this.peak,this.chunks.size);
 }
 update(state:GameState):void {
  const start=performance.now(),baked=this.bakeMs;
  // Gates, secrets and actors are live overlays, so opening a shortcut never rebakes the floor.
  const signature=JSON.stringify(state.progress.restoredIds);
  if(signature!==this.signature){
    for(const id of [...this.chunks.keys()])this.dispose(id);
    this.signature=signature;
    this.scenery?.destroy();
    this.scenery=new RegionalScenery(this.scene,this.regional,state.progress.restoredIds);
  }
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
  }
 }
}
export function stateMap(state:GameState):PlayableMap|undefined {return state.phase==='arena'||state.phase==='result'?getMap(state.content.encounters.find(e=>e.id===state.encounterId)?.arenaId):getMap(state.regionId);}
