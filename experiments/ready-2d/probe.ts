import Phaser from 'phaser';
import {createState} from '../../game/src/core';
import {DEFAULT_CONTENT} from '../../game/src/content';
import {project} from '../../game/src/assets';
import {WORLD_ASSETS} from '../../game/src/world-assets';
import {buildWorldArt} from '../../game/src/world-art';
import {registerGrassFrames} from '../../game/src/grass-assets';
import manifest from './manifest.json';

const assets = (window as any).PROBE_ASSETS || {};
const el=(id:string)=>document.getElementById(id)!;
const action=el('action') as HTMLSelectElement,direction=el('direction') as HTMLSelectElement,speed=el('speed') as HTMLSelectElement;
let paused=false,touring=true,elapsed=0,phaseTime=0,ready=false,activeScene:any=null,lastFrame=0;
let currentAction='Walk',currentDirection='Front';
const errors:string[]=[];
const fail=(message:string)=>{errors.push(message);el('error').hidden=false;el('error').textContent=message;};
window.addEventListener('error',e=>fail(e.message));
window.addEventListener('unhandledrejection',e=>fail(String(e.reason)));
const content=DEFAULT_CONTENT,heroes:any={},items:any={},equipment:any={};
for(const hero of content.heroes){heroes[hero.id]={level:1};const weapon=content.weapons.find(w=>hero.weaponKinds.includes(w.kind))!;items['starter-'+hero.id]={definitionId:weapon.id,level:1};equipment[hero.id]='starter-'+hero.id;}
const state=createState(content,{regionId:content.startRegionId,point:{...content.regions[0].zone.spawn},squad:content.starter.squadIds,activeHeroId:content.heroes[0].id,heroes,items,equipment,restoredIds:[],rewardedIds:[]});
const centre=project(275,375),dirs=['Front','Right_Side','Back','Left_Side'];
const vectors:any={Front:{x:0,y:1},Back:{x:0,y:-1},Left_Side:{x:-1,y:0},Right_Side:{x:1,y:0}};
const corners=[{x:0,y:0},{x:0,y:72},{x:72,y:72},{x:72,y:0}];
const detail=el('detail') as HTMLCanvasElement,ctx=detail.getContext('2d')!;
let position={...centre};
class Probe extends Phaser.Scene {
  sprites:Phaser.GameObjects.Image[]=[]; shadows:Phaser.GameObjects.Graphics[]=[]; labels:Phaser.GameObjects.Text[]=[]; art:any;
  preload(){
    for(const a of WORLD_ASSETS)this.load.image(a.key,assets[a.file] || '../../game/public/'+a.file);
    for(const [key,sheet] of Object.entries(manifest.sheets))this.load.spritesheet(key,assets['stock/'+sheet.file] || './assets/'+sheet.file,{frameWidth:160,frameHeight:160});
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR,()=>fail('Не удалось загрузить изображения контрольной пробы.'));
  }
  create(){
    activeScene=this;
    registerGrassFrames(this);
    this.cameras.main.setBackgroundColor('#263b2b');
    this.art=buildWorldArt(this,this.add.graphics().setDepth(-10000),state);
    for(let i=0;i<2;i++){
      this.shadows.push(this.add.graphics());
      this.sprites.push(this.add.image(0,0,'Front-'+(i+1),0).setOrigin(.5,850/1100).setScale(.9));
      this.labels.push(this.add.text(0,0,'Образ '+(i+1),{fontFamily:'system-ui',fontSize:'12px',color:'#f0edcf',stroke:'#182c22',strokeThickness:4}).setOrigin(.5,0));
    }
    this.scale.on(Phaser.Scale.Events.RESIZE,()=>this.fit());this.fit();ready=true;this.renderPose();
  }
  fit(){const w=this.scale.width,h=this.scale.height;this.cameras.main.setZoom(w<600?.82:.94).centerOn(centre.x+36,centre.y-35);}
  update(_:number,delta:number){if(!ready)return;if(!paused&&!document.hidden){const dt=Math.min(delta,100)/1000*Number(speed.value);elapsed+=dt;phaseTime+=dt;}this.renderPose();}
  renderPose(){
    if(touring){
      const local=elapsed%18,run=local>=12,part=run?(local-12)/1.5:local/3,index=Math.floor(part)%4,fraction=part-Math.floor(part),v=vectors[dirs[index]],corner=corners[index];
      currentAction=run?'Run':'Walk';currentDirection=dirs[index];position={x:centre.x+corner.x+v.x*72*fraction-36,y:centre.y+corner.y+v.y*72*fraction-36};
      action.value=currentAction;direction.value=currentDirection;phaseTime=(part%1)*(run?1.5:3);
    }else{currentAction=action.value;currentDirection=direction.value;}
    for(let i=0;i<2;i++){
      const key=currentDirection+'-'+(i+1),sheet=(manifest.sheets as any)[key],a=sheet.states[currentAction];
      const index=Math.floor(phaseTime*1000/a.durationMs*a.count)%a.count,frame=a.start+index;lastFrame=index;
      const x=position.x+(i?48:-48),y=position.y;
      this.sprites[i].setTexture(key,frame).setPosition(x,y).setDepth(y);
      this.shadows[i].clear().fillStyle(0x111f18,.32).fillEllipse(x,y-1,31,9).setDepth(y-.5);
      this.labels[i].setPosition(x,y+9).setDepth(y+1);
    }
    state.time=elapsed;const p=position;state.player.x=(p.x/.72+p.y/.36)/2;state.player.y=(p.y/.36-p.x/.72)/2;this.art.update(state);
    ctx.clearRect(0,0,420,352);ctx.fillStyle='#dce2c4';ctx.font='20px system-ui';ctx.textAlign='center';ctx.fillText('Те же кадры крупнее',210,27);
    for(let i=0;i<2;i++){
      const key=currentDirection+'-'+(i+1),a=(manifest.sheets as any)[key].states[currentAction],frame=a.start+Math.floor(phaseTime*1000/a.durationMs*a.count)%a.count;
      const img=this.textures.get(key).getSourceImage() as HTMLImageElement;
      ctx.drawImage(img,(frame%15)*160,Math.floor(frame/15)*160,160,160,i*204-42,28,300,300);
    }
    const names:any={Walk:'Ходьба',Run:'Бег',Idle:'Покой',Attack_1:'Удар',Front:'к нам',Back:'от нас',Left_Side:'влево',Right_Side:'вправо'};
    el('status').textContent=names[currentAction]+' · '+names[currentDirection]+' · '+(paused?'пауза':speed.value+'×')+' · кадр '+(lastFrame+1);
  }
}
function stopTour(){touring=false;el('tour').setAttribute('aria-pressed','false');}
action.onchange=()=>{stopTour();phaseTime=0;};direction.onchange=()=>{stopTour();phaseTime=0;};
el('tour').onclick=()=>{touring=!touring;elapsed=phaseTime=0;el('tour').setAttribute('aria-pressed',String(touring));};
el('pause').onclick=()=>{paused=!paused;el('pause').setAttribute('aria-pressed',String(paused));el('pause').textContent=paused?'Продолжить':'Пауза';};
el('step').onclick=()=>{if(touring)stopTour();paused=true;el('pause').setAttribute('aria-pressed','true');el('pause').textContent='Продолжить';phaseTime+=1/30+1e-8;elapsed+=1/30;activeScene?.renderPose();};
(window as any).probe={snapshot:()=>({ready,paused,touring,time:elapsed,phaseTime,frame:lastFrame,action:currentAction,direction:currentDirection,position:{...position},errors:[...errors],phaser:Phaser.VERSION,stockTextureBytesRGBA:manifest.runtimeTextureBytesRGBA})};
const bounds=el('game').getBoundingClientRect();
new Phaser.Game({type:Phaser.WEBGL,parent:'game',width:bounds.width,height:bounds.height,scale:{mode:Phaser.Scale.RESIZE},scene:Probe,backgroundColor:'#263b2b',render:{antialias:true,roundPixels:false},audio:{noAudio:true},banner:false});
