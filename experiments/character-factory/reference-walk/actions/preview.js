const labels={sword:"Удар мечом",bow:"Стрельба из лука",cast:"Колдовство",hit:"Получение удара",death:"Смерть"};
const keys=Object.keys(labels);
const root=[273,344],origin=[312,310];
const state={clip:"sword",skin:"teal",ready:false,events:[],finished:0,errors:[]};
window.review=state;
let scene,actor,layer,currentTexture,request=0,arrowImage,missiles=[],clockSpeed=1,visited=new Set();
const status=document.querySelector("#status");
function stagePoint(v){return [origin[0]+v[0]-root[0],origin[1]+v[1]-root[1]]}
function imageFrom(src){return new Promise((ok,fail)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>fail(Error("Не удалось открыть атлас"));i.src=src})}
function clearEffects(){for(const fx of missiles)if(fx.image)fx.image.destroy();missiles=[];if(layer)layer.clear()}
function eventAt(index){
  if(!state.ready)return;
  state.visited.push(index);
  const clip=pack.clips[state.clip],event=clip.events[0];
  if(index<event.frame||visited.has(event.name))return;
  visited.add(event.name);state.events.push(event.name);
  const pose=clip.sockets[event.frame];
  if(event.name==="release"){
    const pt=stagePoint(pose.projectileOrigin),dir=pose.projectileAxis;
    const image=scene.add.image(...pt,"released-arrow").setOrigin(.5,.02).setDisplaySize(10,119).setRotation(Math.atan2(dir[1],dir[0])+Math.PI/2);
    missiles.push({pt,dir,t:0,image,kind:"arrow"});
  } else if(event.name==="cast"){
    missiles.push({pt:stagePoint(pose.castOrigin),dir:[1,-.09],t:0,kind:"magic"});
  }
}
function drawEffects(dt){
  layer.clear();
  for(const fx of missiles){
    fx.t+=dt*clockSpeed;const vel=fx.kind==="arrow"?550:420;
    const x=fx.pt[0]+fx.t*fx.dir[0]*vel,y=fx.pt[1]+fx.t*fx.dir[1]*vel;
    if(fx.image){fx.image.setPosition(x,y);if(fx.t>1.3){fx.image.destroy();fx.image=null}}
    if(fx.kind==="magic"&&fx.t<1.3){
      for(let j=6;j>=0;j--){layer.fillStyle(j?0x77ae9c:0xeddda1,j?.48-.055*j:1);layer.fillCircle(x-j*4.4,y+j*.4,Math.max(1,6-j*.68))}
    }
  }
  missiles=missiles.filter(f=>f.t<1.35);
}
async function play(clip,skin){
  if(!scene)return;const id=++request;state.ready=false;
  if(actor){actor.anims.stop();actor.off("animationupdate");actor.off("animationcomplete")}
  clearEffects();status.textContent="Загрузка…";
  const tex=skin+"-"+clip;
  try{
    if(!scene.textures.exists(tex)){
      const img=await imageFrom(pack.atlases[tex].src);
      if(id!==request)return;
      scene.textures.addAtlas(tex,img,pack.atlases[tex].frames);
    }
    if(id!==request)return;
    state.clip=clip;state.skin=skin;state.events=[];state.visited=[];visited=new Set();
    if(actor)actor.destroy();
    if(currentTexture&&currentTexture!==tex){
      scene.anims.remove(currentTexture);scene.textures.remove(currentTexture);
    }
    currentTexture=tex;
    const record=pack.clips[clip],frames=Array.from({length:record.frameCount},(_,n)=>({key:tex,frame:clip+"-"+String(n).padStart(2,"0")}));
    if(!scene.anims.exists(tex))scene.anims.create({key:tex,frames,frameRate:record.fps,repeat:0,skipMissedFrames:false});
    actor=scene.add.sprite(...origin,tex,frames[0].frame).setOrigin(root[0]/512,root[1]/392);
    actor.on("animationupdate",(_,f)=>eventAt(f.index-1));
    actor.on("animationcomplete",()=>{state.finished++;state.lastFrame=actor.frame.name;status.textContent=clip==="death"?"Финальная поза":"Готов к следующему действию"});
    state.ready=true;actor.anims.timeScale=clockSpeed;actor.play(tex);eventAt(0);
    for(const b of document.querySelectorAll("nav button"))b.setAttribute("aria-pressed",String(b.dataset.clip===clip));
    status.textContent=labels[clip];
  }catch(err){state.errors.push(String(err));status.textContent=String(err)}
}
for(const k of keys){const b=document.createElement("button");b.textContent=labels[k];b.dataset.clip=k;b.onclick=()=>play(k,document.querySelector("#skin").value);document.querySelector("nav").append(b)}
document.querySelector("#play").onclick=()=>play(state.clip,document.querySelector("#skin").value);
document.querySelector("#skin").onchange=e=>play(state.clip,e.target.value);
document.querySelector("#speed").onchange=e=>{clockSpeed=Number(e.target.value);if(actor)actor.anims.timeScale=clockSpeed};
new Phaser.Game({type:Phaser.CANVAS,width:760,height:350,parent:"stage",backgroundColor:"#e8e3d8",banner:false,audio:{noAudio:true},scene:{
 async create(){
  scene=this;const floor=this.add.graphics();floor.lineStyle(1,0xc0c2ae);floor.lineBetween(23,308,737,308);
  for(let i=33;i<735;i+=33)floor.lineBetween(i,309,i-4,312);
  layer=this.add.graphics().setDepth(4);
  try{arrowImage=await imageFrom(pack.arrow);this.textures.addImage("released-arrow",arrowImage);await play("sword","teal")}catch(err){state.errors.push(String(err));status.textContent=String(err)}
 },update(_,delta){if(layer)drawEffects(delta/1000)}
}});
