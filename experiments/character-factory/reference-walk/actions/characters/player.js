const role = {ivan:"bow", yaga:"cast"};
const labels = {idle:"Стойка", walk:"Ходьба", bow:"Выстрел", cast:"Колдовство", hit:"Получение удара", death:"Падение"};
const state = window.review = {hero:"ivan",clip:"bow",ready:false,visited:[],events:[],finished:0,errors:[]};
const stage = {x:244,y:318};
const target = document.querySelector("#status");
let scene, actor, ink, texture, request=0, speed=1, effect;
function asImage(src){return new Promise((ok,fail)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=fail;i.src=src;});}
function clearEffect(){if(effect?.image)effect.image.destroy();effect=null;ink?.clear();}
function buttons(hero){
  document.querySelector("nav").replaceChildren();
  for(const name of ["idle","walk",role[hero],"hit","death"]){
    const b=document.createElement("button");b.textContent=labels[name];b.dataset.clip=name;
    b.setAttribute("aria-pressed",String(name===state.clip));b.onclick=()=>play(hero,name);document.querySelector("nav").append(b);
  }
  for(const b of document.querySelectorAll("[data-hero]"))b.setAttribute("aria-pressed",String(b.dataset.hero===hero));
}
function visit(index,m){
  state.visited.push(index);
  const event=m.events[0];if(!event||index<event.frame||state.events.length)return;
  state.events.push(event.name);
  const points=m.sockets[event.frame];
  if(event.name!=="release"&&event.name!=="cast")return;
  const isArrow=event.name==="release",p=isArrow?points.projectileOrigin:points.castOrigin;
  const dir=isArrow?points.projectileAxis:[1,-.12];
  const x=stage.x+p[0]-273,y=stage.y+p[1]-344;
  const image=isArrow?scene.add.image(x,y,"arrow").setOrigin(.5,.02).setDisplaySize(10,119).setRotation(Math.atan2(dir[1],dir[0])+Math.PI/2):null;
  effect={x,y,dir,t:0,image};
}
async function play(hero,clip){
  if(!scene)return;const id=++request;state.ready=false;
  if(actor){actor.anims.stop();actor.off("animationupdate");actor.off("animationcomplete");}
  clearEffect();
  try{
    const key=hero+"-"+clip, m=pack[hero][clip];
    if(!scene.textures.exists(key)){const img=await asImage(m.image);if(id!==request)return;scene.textures.addAtlas(key,img,m.atlas);}
    if(id!==request)return;
    if(actor)actor.destroy();
    if(texture&&texture!==key){scene.anims.remove(texture);scene.textures.remove(texture);}
    texture=key;
    const frames=Array.from({length:m.frameCount},(_,i)=>({key,frame:clip+"-"+String(i).padStart(2,"0")}));
    if(!scene.anims.exists(key))scene.anims.create({key,frames,frameRate:m.fps,repeat:m.repeat,skipMissedFrames:false});
    Object.assign(state,{hero,clip,ready:true,visited:[],events:[]});
    buttons(hero);target.textContent=labels[clip];
    actor=scene.add.sprite(stage.x,stage.y,key,frames[0].frame).setOrigin(273/512,344/392);
    actor.on("animationupdate",(_,f)=>visit(f.index-1,m));
    actor.on("animationrepeat",()=>{state.finished++;state.visited=state.visited.slice(-m.frameCount);});
    actor.on("animationcomplete",()=>{state.finished++;target.textContent=clip==="death"?"Финальная поза":"Готово";});
    actor.anims.timeScale=speed;actor.play(key);visit(0,m);
  }catch(e){state.errors.push(String(e));target.textContent="Не удалось воспроизвести клип";}
}
for(const b of document.querySelectorAll("[data-hero]"))b.onclick=()=>play(b.dataset.hero,role[b.dataset.hero]);
document.querySelector("#again").onclick=()=>play(state.hero,state.clip);
document.querySelector("#speed").onchange=e=>{speed=Number(e.target.value);if(actor)actor.anims.timeScale=speed;};
new Phaser.Game({type:Phaser.CANVAS,width:620,height:341,parent:"stage",backgroundColor:"#e6e3d6",banner:false,audio:{noAudio:true},scene:{
 async create(){scene=this;const floor=this.add.graphics();floor.lineStyle(1,0xaab3a4);floor.lineBetween(18,318,602,318);
   ink=this.add.graphics().setDepth(5);this.textures.addImage("arrow",await asImage(pack.arrow));await play("ivan","bow");},
 update(_,delta){if(!effect)return;const e=effect;e.t+=delta/1000*speed;const v=e.image?530:400;
   const x=e.x+e.t*e.dir[0]*v,y=e.y+e.t*e.dir[1]*v;if(e.image)e.image.setPosition(x,y);else{
     ink.clear();for(let i=7;i>=0;i--){ink.fillStyle(i?0x487864:0xffe6a3,i?.48-.045*i:1);ink.fillCircle(x-i*4.5,y+i*.5,Math.max(1,7-i*.75));}}
   if(e.t>1.3)clearEffect();}
}});
