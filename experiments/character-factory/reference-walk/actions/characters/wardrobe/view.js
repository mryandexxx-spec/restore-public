const names={prince:"Княжеский кафтан",travel:"Дорожный кафтан",forest:"Лесное платье",winter:"Зимняя душегрея",hunter:"Охотничий лук",birch:"Берёзовый лук",staff:"Посох",broom:"Метла",idle:"Стойка",walk:"Ходьба",bow:"Выстрел",cast:"Чары",hit:"Получение удара",death:"Падение"};
const $=s=>document.querySelector(s),H=pack.manifest.heroes,loaded=new Map();
const state=window.review={hero:"ivan",outfit:"travel",item:"birch",clip:"bow",frame:0,time:0,ready:false,paused:false,speed:1,events:[],finished:false,errors:[]};
let scene,body,gear,ink,missile,token=0,desired;
function image(src){return new Promise((ok,fail)=>{let i=new Image();i.onload=()=>ok(i);i.onerror=fail;i.src=src;});}
async function texture(k){
 if(!loaded.has(k))loaded.set(k,(async()=>{const v=pack.assets[k];scene.textures.addAtlas(k,await image(v.src),v.json);})().catch(e=>{loaded.delete(k);throw e;}));
 await loaded.get(k);
}
function trimTextures(){
 const protectedKeys=new Set([...keys(desired),body.texture.key,gear.visible?gear.texture.key:null]);
 for(const k of loaded.keys()){
   if(loaded.size<=4)break;
   if(!protectedKeys.has(k)&&scene.textures.exists(k)){scene.textures.remove(k);loaded.delete(k);}
 }
}
function options(el,arr,value){el.replaceChildren(...arr.map(k=>new Option(names[k],k)));el.value=value;}
function controls(s){const h=H[s.hero];$("#hero").value=s.hero;options($("#outfit"),h.outfits,s.outfit);options($("#item"),h.items,s.item);
 $("nav").replaceChildren(...["idle","walk",h.role,"hit","death"].map(k=>{const b=document.createElement("button");b.textContent=names[k];b.dataset.clip=k;b.setAttribute("aria-pressed",k===s.clip);b.onclick=()=>load({...desired,clip:k},true);return b;}));}
function spec(){return H[state.hero].clips[state.clip];}
function keys(s){const prefix=s.hero+"/";return [prefix+s.outfit+"/"+s.clip,Object.keys(H[s.hero].clips[s.clip].sockets).length?prefix+s.item+"/"+s.clip:null];}
function pose(){const [a,b]=keys(state),f=state.clip+"-"+String(state.frame).padStart(2,"0");body.setTexture(a,f);gear.setVisible(!!b);if(b)gear.setTexture(b,f);}
function clearMissile(){missile?.image?.destroy();missile=null;ink?.clear();}
async function load(s,restart=false){
 const id=++token;desired=s;state.ready=false;controls(s);
 try{await Promise.all(keys(s).filter(Boolean).map(texture));if(id!==token){trimTextures();return;}
 const reset=restart||state.hero!==s.hero||state.clip!==s.clip;
 Object.assign(state,s);if(reset){Object.assign(state,{time:0,frame:0,events:[],finished:false});clearMissile();}
 state.ready=true;pose();trimTextures();$("#status").textContent=state.clip==="hit"||state.clip==="death"?"В этой анимации руки свободны.":"";
 }catch(e){if(id===token){state.errors.push(String(e));$("#status").textContent="Не удалось загрузить анимацию";}}}
function fire(ev){state.events.push(ev.name);if(!["release","cast"].includes(ev.name))return;
 const arrow=ev.name==="release",p=spec().sockets[state.item][ev.frame],pos=arrow?p.projectileOrigin:p.castOrigin,dir=arrow?p.projectileAxis:[1,-.12];
 const x=238+pos[0]-273,y=322+pos[1]-344;
 clearMissile();missile={x,y,dir,t:0,image:arrow?scene.add.image(x,y,"arrow").setOrigin(.5,.02).setDisplaySize(10,119).setRotation(Math.atan2(dir[1],dir[0])+Math.PI/2):null};}
function update(dt){if(!state.ready||state.paused)return;dt=dt*state.speed/1000;const m=spec(),duration=m.frames/m.fps;
 state.time=m.repeat===-1?(state.time+dt)%duration:Math.min(duration,state.time+dt);
 const i=Math.min(m.frames-1,Math.floor(state.time*m.fps));if(i!==state.frame){state.frame=i;pose();}
 if(m.event&&i>=m.event.frame&&!state.events.length)fire(m.event);
 state.finished=m.repeat===0&&state.time>=duration;if(missile){let e=missile;e.t+=dt;const v=e.image?530:400,x=e.x+e.t*e.dir[0]*v,y=e.y+e.t*e.dir[1]*v;if(e.image)e.image.setPosition(x,y);else{ink.clear();for(let j=7;j>=0;j--){ink.fillStyle(j?0x487864:0xffe6a3,j?.5:1);ink.fillCircle(x-j*4.5,y+j*.5,7-j*.75);}}if(e.t>1.3)clearMissile();}}
$("#hero").onchange=e=>{let hero=e.target.value,h=H[hero];load({hero,outfit:h.outfits[1],item:h.items[1],clip:h.role},true);};
for(let id of ["outfit","item"])$("#"+id).onchange=e=>load({...desired,[id]:e.target.value});
$("#restart").onclick=()=>load({...desired},true);
$("#pause").onclick=e=>{state.paused=!state.paused;e.target.textContent=state.paused?"Продолжить":"Пауза";};
$("#speed").onclick=e=>{state.speed=state.speed===1?.5:1;e.target.textContent="Скорость ×"+String(state.speed).replace(".",",");};
new Phaser.Game({type:Phaser.CANVAS,width:620,height:348,parent:"stage",backgroundColor:"#e6e2d5",banner:false,audio:{noAudio:true},scene:{async create(){scene=this;let f=this.add.graphics();f.lineStyle(1,0xaab3a4);f.lineBetween(15,322,605,322);body=this.add.image(238,322,"__DEFAULT").setOrigin(273/512,344/392);gear=this.add.image(238,322,"__DEFAULT").setOrigin(273/512,344/392);ink=this.add.graphics().setDepth(5);this.textures.addImage("arrow",await image(pack.arrow));await load({hero:"ivan",outfit:"travel",item:"birch",clip:"bow"},true);},update(_,dt){update(dt);}}});
