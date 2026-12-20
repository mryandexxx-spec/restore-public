import type Phaser from 'phaser';
import type {GameState} from './core.js';
import {atmosphereBrush,houseLights,roadLamp,softLight} from './scene-atmosphere.js';
import {project} from './projection.js';
import {SECTION,pathGate} from './graybox-layout.js';
import {getWorldAsset} from './world-assets.js';
import {LANDSCAPE_TEXTURE, landscapeFrame, registerLandscapeFrames} from './landscape-assets.js';
import {createSceneryShadow} from './scenery-light.js';
import {regionalProps, type RegionalGroundPlan} from './regional-ground.js';
import {CACHE} from './thicket.js';
import {barriers, secretTracks, clipCaption, siteFrames, visibleLandmarks, type SiteFrame} from './regional-sites.js';

type Image = Phaser.GameObjects.Image;
type Root = {image:Image; cast:Phaser.GameObjects.Container; contact:Phaser.GameObjects.Graphics};
const atlas=getWorldAsset('lesorechye').key;
const near=(x:number,y:number,view:Phaser.Geom.Rectangle,margin:number)=>
  x>=view.left-margin && x<view.right+margin && y>=view.top-margin && y<view.bottom+margin+220;

/** Keep tall crown and label extents independent of floor texture ownership.
 * An overhanging tree survives retirement of the section containing its foot. */
export class RegionalScenery {
  private trees=new Map<string,Root>();
  private fixed:Root[]=[];
  private tracks:{x:number;y:number}[];
  private labels:Phaser.GameObjects.Text[]=[];
  private light:Phaser.GameObjects.Graphics;
  private embers:{x:number;y:number;curse:boolean}[]=[];
  private lighting:Phaser.GameObjects.GameObject[]=[];
  private lights:((time:number)=>void)[]=[];
  private secrets=new Set<Phaser.GameObjects.Text>();
  private latches=new Map<string,Root>();
  private viewKey='';
  private readonly reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  constructor(private scene:Phaser.Scene,private plan:RegionalGroundPlan,restored:readonly string[]) {
    registerLandscapeFrames(scene);
    this.tracks=secretTracks(plan.map).map(at=>project(at.x,at.y));
    const texture=scene.textures.get(atlas);
    for(const [name,[x,y,w,h]] of Object.entries(siteFrames)){
      if(!texture.has(name)&&!texture.add(name,0,x,y,w,h))throw Error('Missing landscape frame '+name);
    }
    if(plan.map.id==='lesorechye')this.lighting.push(atmosphereBrush(scene));
    this.light=scene.add.graphics().setDepth(-300);
    for(const site of visibleLandmarks(plan.sites,restored)){
      const p=project(site.x,site.y);
      const image=this.sprite(p.x,p.y,site.frame,site.width);
      if(site.frame==='bath'&&!site.ready){
        // The upper 53px are chimney smoke. No lit hearth while cursed.
        image.setCrop(0,53,image.width,image.height-53).setTint(0x85829e);
        // Cold steam rising from the bank, well below the unlit chimney.
        for(let i=0;i<5;i++){
          const mist=softLight(scene,p.x,p.y,p.y+2,98,63,0xc3e6ee,0);
          this.lighting.push(mist);
          this.lights.push(time=>{
            const f=(time*.24+i*.2)%1;
            mist.setPosition(p.x-116+24*Math.sin(i*2+f*3),p.y+13-f*128)
              .setAlpha(.43*Math.sin(Math.PI*f));
          });
        }
      }
      const resident=site.frame==='weaver'||site.frame==='farmer';
      if(site.restorationId&&!resident&&!(site.frame==='oak'&&site.returning)){
        if(!site.ready&&site.frame!=='bath')image.setTint(0xabb1d0);
        // A pool on the ground, behind all actors. Reuse the one soft
        // brush instead of overlapping rings of triangles every frame.
        this.lighting.push(softLight(scene,p.x,p.y-6,-6100,536,272,
          site.ready?0xffc566:0x282044,site.ready?.43:.7));
        if(site.ready&&(site.frame==='bath'||site.frame==='home'||site.frame==='forge-ready')){
          this.lights.push(houseLights(scene,this.lighting,image,site.frame));
        }
        if(site.ready&&site.frame==='arch'){
          if(site.place==='lair'){
            for(const dx of [-94,94])this.lights.push(roadLamp(scene,this.lighting,p.x+dx,p.y+18,p.y+18,-5700));
          }
          const sunY=p.y+(39-image.displayOriginY)*image.scaleY;
          this.lighting.push(softLight(scene,p.x,sunY,p.y-1,240,220,0xffdb76,.57));
        }
      }
      if(site.frame==='briar'||(site.frame==='bath'&&!site.ready)){
        this.embers.push({...p,curse:true});
      }else if(site.ready&&!resident&&!site.returning){
        this.embers.push({...p,curse:false});
      }
      this.fixed.push(this.root(image,site.frame==='rock'?'rock':site.width<60?'pine':'forge'));
    }
    for(const gate of barriers(plan.map,restored)){
      const p=project(gate.x,gate.y);
      const image=this.sprite(p.x,p.y,'logs',222).setFlipX(gate.flip);
      if(gate.curse)image.setTint(0xbb8feb);
      this.fixed.push(this.root(image,'forge'));
      this.caption(p.x,p.y-126,'×  '+gate.label,gate.curse?'#efceff':'#ffd2aa');
    }
    for(const path of plan.map.paths)if(path.openAt){
      const wall=pathGate(plan.map,path),p=project(wall.x+wall.width/2,wall.y+wall.height/2);
      const gate=this.sprite(p.x,p.y,'logs',197);
      const root=this.root(gate,'forge');
      this.latches.set(path.openAt,root);
      this.fixed.push(root);
    }
    for(const place of plan.map.places){
      if(place.id==='source')continue;
      const p=project(place.x,place.y);
      const site=plan.sites.find(s=>s.place===place.id);
      const done=!!site?.restorationId&&restored.includes(site.restorationId);
      const name=done&&place.id==='lair'?'Свободный перевал':done&&place.id==='yard'?'Мастерская':done&&place.id==='thicket'?'Чаща без чар':place.name;
      this.caption(p.x,p.y+34,name+(done?' ✓':''),done?'#d9efc2':'#ffe6b4');
      if(place.id==='secret')this.secrets.add(this.labels.at(-1)!);
    }
  }
  private caption(x:number,y:number,text:string,color:string){
    this.labels.push(this.scene.add.text(x,y,text,{fontFamily:'Georgia,serif',fontSize:'21px',
      color,stroke:'#142b22',strokeThickness:6}).setResolution(2).setOrigin(.5).setDepth(6000));
  }
  private sprite(x:number,y:number,id:SiteFrame|'rock'|'forge-ready'|'forge-ruined',width:number){
    if(id==='rock'||id==='forge-ruined'||id==='forge-ready'){
      const asset=getWorldAsset(id),image=this.scene.add.image(x,y,asset.key);
      return image.setOrigin(asset.anchorX,asset.anchorY).setScale(width/image.width).setDepth(y);
    }
    const [,,w,,ax,ay]=siteFrames[id];
    return this.scene.add.image(x,y,atlas,id).setOrigin(ax,ay).setScale(width/w).setDepth(y);
  }
  private root(image:Image,kind:'forge'|'pine'|'rock'):Root{
    const contact=this.scene.add.graphics().setDepth(-5900);
    return {image,contact,cast:createSceneryShadow(this.scene,contact,image,kind)};
  }
  private retire({image,contact,cast}:Root){
    cast.destroy();contact.destroy();image.destroy();
  }
  private populate(view:Phaser.Geom.Rectangle){
    const key=[view.left,view.top,view.right,view.bottom].map(n=>Math.floor(n/80)).join('/');
    if(this.viewKey===key)return;
    this.viewKey=key;
    for(const [id,root] of this.trees){
      if(!near(root.image.x,root.image.y,view,280)){this.retire(root);this.trees.delete(id);}
    }
    const start=(n:number)=>Math.floor((n-200)/SECTION)*SECTION;
    for(let top=start(view.top);top<=view.bottom+420;top+=SECTION){
      for(let left=start(view.left);left<=view.right+200;left+=SECTION){
        for(const prop of regionalProps(this.plan,left,top)){
          if(this.trees.has(prop.id))continue;
          const p=project(prop.x,prop.y);
          if(!near(p.x,p.y,view,200))continue;
          let image:Image;
          if(prop.kind==='oak')image=this.sprite(p.x,p.y,'oak',prop.width);
          else if(prop.kind==='pine'||prop.kind==='rock'){
            const asset=getWorldAsset(prop.kind);
            image=this.scene.add.image(p.x,p.y,asset.key).setOrigin(asset.anchorX,asset.anchorY);
          }else{
            const f=landscapeFrame(prop.kind);
            image=this.scene.add.image(p.x,p.y,LANDSCAPE_TEXTURE,f.id).setOrigin(f.anchorX,f.anchorY);
          }
          image.setScale(prop.width/image.width).setDepth(p.y);
          this.trees.set(prop.id,this.root(image,prop.kind==='rock'?'rock':'pine'));
        }
      }
    }
  }
  update(state:GameState,view:Phaser.Geom.Rectangle){
    this.populate(view);
    const p=project(state.player.x,state.player.y);
    const bodies=[p,...state.enemies.filter(e=>e.hp>0).map(e=>project(e.x,e.y))];
    for(const [id,{image,cast,contact}] of this.latches){
      const closed=!state.visitedPlaces?.includes(id);
      image.setVisible(closed);cast.setVisible(closed);contact.setVisible(closed);
    }
    // Keep feet and head legible when walking behind a foreground crown.
    const fade=({image}:Root)=>{
      const obscures=bodies.some(a=>image.y>=a.y&&image.y-a.y<image.displayHeight+30&&Math.abs(image.x-a.x)<image.displayWidth*.48+32);
      image.setAlpha(obscures?.32:1);
    };
    this.trees.forEach(fade);this.fixed.forEach(fade);
    for(const label of this.labels){
      const overlap=bodies.some(a=>Math.abs(a.x-label.x)<label.width/2+29&&a.y>label.y-20&&a.y<label.y+137);
      const hidden=state.enemies.some(e=>e.telegraph)||this.secrets.has(label)&&!state.visitedPlaces?.includes('secret');
      label.setVisible(!hidden&&!overlap&&!clipCaption(this.plan.map,view,label));
    }
    const t=this.reduce.matches?0:state.time;
    for(const light of this.lights)light(t);
    const g=this.light.clear();
    const stashed=state.progress.rewardedIds.includes(CACHE);
    if(!stashed&&!state.visitedPlaces?.includes('secret')){
      const first=this.tracks[0];
      if(first&&near(first.x,first.y,view,90)){
        for(let i=0;i<6;i++){
          const x=first.x+36+i*5,y=first.y-14+i*4;
          g.lineStyle(5,0x543b24).lineBetween(x,y,x+13,y-21);
          g.lineStyle(2,0xffd789).lineBetween(x-1,y,x+12,y-21);
        }
      }
      for(const {x,y} of this.tracks){
        if(!near(x,y,view,24))continue;
        g.fillStyle(0x503822,.72).fillEllipse(x,y,13,9).fillEllipse(x+8,y-4,9,7)
          .fillStyle(0xe4b570,.8).fillEllipse(x,y-2,10,6).fillEllipse(x+8,y-6,7,5);
      }
    }
    if(!stashed&&state.visitedPlaces?.includes('secret')){
      // A stashed bundle in the roots. Reveal only after reaching the cul-de-sac.
      const place=this.plan.map.places.find(a=>a.id==='secret')!;
      const {x,y}=project(place.x-74,place.y-74);
      g.fillStyle(0x30271c,.55).fillEllipse(x,y,54,18);
      for(let i=1;i<=5;i++)g.fillStyle(0xf9cd73,.06).fillEllipse(x,y,22*i,11*i);
      g.fillStyle(0x603824).fillRoundedRect(x-19,y-27,38,28,5)
        .fillStyle(0xae7143).fillRoundedRect(x-16,y-26,32,14,4)
        .fillStyle(0xe4b66d).fillRect(x-12,y-27,3,26).fillRect(x+9,y-27,3,26)
        .fillStyle(0xffda85).fillRect(x-3,y-17,6,8);
      for(let i=0;i<5;i++){
        const f=(t*.35+i*.21)%1;
        g.fillStyle(0xffdd85,Math.sin(Math.PI*f)).fillCircle(x+Math.cos(i*11+f)*23,y-20-42*f,2.4);
      }
    }
    for(const spot of this.embers){
      if(!near(spot.x,spot.y,view,210))continue;
      const color=spot.curse?0xa285e9:0xffbc53;
      if(this.plan.map.id==='q11-adventure')for(let i=1;i<=9;i++)g.fillStyle(color,.04).fillEllipse(spot.x,spot.y+20,36*i,14*i);
      for(let i=0;i<8;i++){
        const f=(t*.21+i*.37)%1;
        g.fillStyle(color,Math.sin(Math.PI*f)*.9).fillCircle(spot.x+Math.sin(i*12+f)*107,spot.y+44-101*f,2.7);
      }
    }
  }
  destroy(){
    this.trees.forEach(root=>this.retire(root));this.trees.clear();
    for(const object of this.lighting.reverse())object.destroy();
    this.fixed.forEach(root=>this.retire(root));this.labels.forEach(label=>label.destroy());this.light.destroy();
  }
}
