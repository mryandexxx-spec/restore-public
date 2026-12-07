const status=document.querySelector('#status');
try{
 const data=await fetch('animations.json').then(r=>r.json());let scene,clip='idle',outfit='teal',time=0,playing=true,speed=1,neutral=true,round=0,lastEvent='—';
 const labels={idle:'Покой',walk:'Ходьба',sword:'Удар клинком',bow:'Выстрел из лука',cast:'Колдовство'};
 class Review extends Phaser.Scene{
  preload(){this.load.image('accepted-landscape','moss.png');this.load.image('accepted-pine','pine.png');for(const [o,clips] of Object.entries(data.outfits))for(const [name,c] of Object.entries(clips))this.load.atlas(o+'-'+name,c.image,c.atlas);}
  create(){scene=this;this.back=this.add.graphics();this.plate=this.add.container(0,0).setDepth(-1);this.track=this.add.graphics().setDepth(-1);this.actor=this.add.sprite(0,0,'teal-idle','idle_000');this.fx=this.add.graphics();this.scale.on('resize',()=>this.layout());this.layout();window.__factoryReady=true;}
  layout(){const w=this.scale.width,h=this.scale.height;this.back.clear();this.back.fillStyle(neutral?0x293638:0x344735);this.back.fillRect(0,0,w,h);this.back.fillStyle(neutral?0x354347:0x43583c);this.back.fillEllipse(w*.5,h*.82,w*.75,h*.20);this.plate.removeAll(true);if(!neutral)for(const repeat of [0,1]){for(const [dx,dy] of [[-.19,0],[.12,.02],[0,-.08]])this.plate.add(this.add.image(w*(repeat+.48+dx),h*(.8+dy),'accepted-landscape').setDisplaySize(Math.min(w*.55,400),Math.min(w*.55,400)*.592));for(const [dx,dy,sc] of [[.13,.53,.2],[.86,.48,.16]])this.plate.add(this.add.image(w*(repeat+dx),h*dy,'accepted-pine').setOrigin(.5,1).setScale(sc));}this.back.lineStyle(1,neutral?0x567073:0x57704d,.4);for(let y=h*.7;y<h;y+=24)this.back.lineBetween(0,y,w,y);}
  update(_,delta){if(playing){time+=Math.min(delta/1000,.1)*speed;const c=data.outfits[outfit][clip];if(time>c.duration){time%=c.duration;round++;lastEvent='—';}}this.draw();}
  draw(){const c=data.outfits[outfit][clip],frame=Math.min(c.frameCount-1,Math.floor(time*c.fps));const key=outfit+'-'+clip;
   this.actor.setTexture(key,clip+'_'+String(frame).padStart(3,'0'));
   const f=this.textures.getFrame(key,clip+'_'+String(frame).padStart(3,'0'));this.actor.setOrigin(f.pivotX??.5,f.pivotY??.5);
   const w=this.scale.width,h=this.scale.height,s=Math.min(h*.70/(400*c.scale),w*.46/(220*c.scale),1.6),x=w*.44,y=h*.83;
   // Follow the walker continuously. Marks on the ground pass at its authored
   // stance speed and remain continuous across the animation loop.
   const travel=clip==='walk'?(round*c.duration+time)*c.nominalSpeed*c.scale*s:0;
   this.plate.x=-(travel%w);this.track.clear();
   if(clip==='walk'){
    const spacing=72*c.scale*s;this.track.lineStyle(2,0x829893,.55);
    for(let gx=-(travel%spacing);gx<w;gx+=spacing)this.track.lineBetween(gx,y+5,gx-5,y+9);
   }
   this.actor.setScale(s).setPosition(x,y);this.fx.clear();this.fx.fillStyle(0x000000,.2);this.fx.fillEllipse(x,y+3,65*s,12*s);this.fx.setDepth(-1);this.back.setDepth(-3);this.plate.setDepth(-2);
   const event=c.events[0];if(event&&time>=event.time){lastEvent=event.name;const age=time-event.time;if(age<.38&&(clip==='bow'||clip==='cast')){const p=c.sockets[Math.min(c.sockets.length-1,Math.round(event.time*c.fps))],hand=clip==='cast'?p.handFar:p.handNear;const ex=x+hand[0]*c.scale*s+age*440*s,ey=y-hand[1]*c.scale*s;this.fx.setDepth(2);this.fx.lineStyle(clip==='bow'?2:5,clip==='bow'?0xe8dbc4:0xd9a75d,1-age/.4);this.fx.lineBetween(ex,ey,ex+20*s,ey);if(clip!=='bow'){this.fx.fillStyle(0xffdf8b,.8);this.fx.fillCircle(ex+12*s,ey,6*s);}}}
   status.textContent=labels[clip]+' · '+outfit+' · '+frame+'/'+(c.frameCount-1)+' · событие: '+lastEvent+' · '+(playing?'▶':'Ⅱ');
   window.__factory={clip,outfit,time,frame,event:lastEvent,round,playing,neutral};
  }
 }
 const game=new Phaser.Game({type:Phaser.CANVAS,parent:'stage',transparent:true,scale:{mode:Phaser.Scale.RESIZE,width:document.querySelector('#stage').clientWidth,height:document.querySelector('#stage').clientHeight},scene:Review,audio:{noAudio:true},banner:false});
 document.querySelectorAll('[data-clip]').forEach(b=>b.onclick=()=>{clip=b.dataset.clip;time=0;round=0;lastEvent='—';document.querySelectorAll('[data-clip]').forEach(x=>x.classList.toggle('on',x===b));});
 document.querySelector('#outfit').onchange=e=>{outfit=e.target.value;};document.querySelector('#pause').onclick=()=>{playing=!playing;};document.querySelector('#step').onclick=()=>{playing=false;time=Math.min(data.outfits[outfit][clip].duration,time+1/data.outfits[outfit][clip].fps);scene?.draw();};document.querySelector('#speed').onchange=e=>{speed=+e.target.value;};document.querySelector('#ground').onclick=()=>{neutral=!neutral;scene?.layout();};
}catch(e){const el=document.querySelector('#error');el.hidden=false;el.textContent=e.stack??String(e);status.textContent='Ошибка загрузки';throw e;}
