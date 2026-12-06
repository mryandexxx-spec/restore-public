'use strict';
(() => {
  const c=document.getElementById('stage'), ctx=c.getContext('2d');
  const images={}, clipLength=Object.values(MANIFEST.clips)[0].durations.reduce((a,b)=>a+b,0);
  const state={ready:false,mode:'alternate',time:0,paused:false,speed:1,effects:false,forest:true,large:true,frame:0,clip:'bow',releases:0};
  const names={bow:'Стрельба из лука',cast:'Колдовство'};
  const phases=['Стойка','Подготовка','Подъём','Натяжение','Выпуск','Завершение','Возврат','Стойка'];
  let w=0,h=0,last=null,lastEvent='';
  const durationForMode=()=>state.mode==='alternate'?clipLength*2:clipLength;
  function sample(t){
    const cycle=((t%durationForMode())+durationForMode())%durationForMode();
    const kind=state.mode==='alternate'?(cycle<clipLength?'bow':'cast'):state.mode;
    const local=cycle%clipLength, clip=MANIFEST.clips[kind];
    let end=0,frame=clip.durations.length-1;
    for(let i=0;i<clip.durations.length;i++){end+=clip.durations[i];if(local<end-1e-8){frame=i;break;}}
    const releaseAt=clip.durations.slice(0,clip.releaseFrame).reduce((a,b)=>a+b,0);
    return{kind,local,frame,releaseAt,clip,cycle};
  }
  function resize(){const r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);w=r.width;h=r.height;c.width=Math.round(w*d);c.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);draw();}
  function sprite(img,rect,x,y,width,height){ctx.drawImage(img,...rect,x,y,width,height);}
  function background(){
    const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,state.forest?'#202f2b':'#303a37');g.addColorStop(1,state.forest?'#576145':'#242d29');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    if(state.forest){
      ctx.globalAlpha=.72;
      const size=Math.max(280,w*.38);
      for(let y=h*.40;y<h+size*.3;y+=size*.40)for(let x=-size*.3;x<w+size;x+=size*.70){sprite(images.landscape,[0,200,414,245],x,y,size,size*.59);}
      ctx.globalAlpha=.28;
      sprite(images.landscape,[415,775,400,310],-50,h*.36,Math.min(w*.28,230),Math.min(w*.28,230)*.775);
      sprite(images.landscape,[40,655,320,480],w-Math.min(w*.23,150),h*.12,Math.min(w*.25,160),Math.min(w*.25,160)*1.5);
      ctx.globalAlpha=1;
    }else{
      ctx.strokeStyle='#b8c2b21b';ctx.lineWidth=1;for(let x=0;x<w;x+=32){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}for(let y=0;y<h;y+=32){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
    }
    const vig=ctx.createRadialGradient(w*.52,h*.60,0,w*.5,h*.5,Math.max(w,h)*.75);vig.addColorStop(0,'#00000000');vig.addColorStop(1,'#0b1514a0');ctx.fillStyle=vig;ctx.fillRect(0,0,w,h);
  }
  function actor(kind,frame,x,ground,height){
    const clip=MANIFEST.clips[kind],f=clip.frames[frame],s=height/clip.bodyHeight;
    ctx.fillStyle='#111e1766';ctx.beginPath();ctx.ellipse(x,ground-1,height*.23,height*.052,0,0,Math.PI*2);ctx.fill();
    sprite(images[kind],f.rect,x-f.foot[0]*s,ground-f.foot[1]*s,384*s,512*s);
    return{s,frame:f};
  }
  function projectile(sample,x,ground,height){
    if(!state.effects)return;const dt=sample.local-sample.releaseAt;if(dt<0||dt>.6)return;
    const f=sample.clip.frames[sample.clip.releaseFrame],s=height/sample.clip.bodyHeight;
    const px=x+(sample.clip.emitter[0]-f.foot[0])*s+dt*Math.min(w*.65,480),py=ground+(sample.clip.emitter[1]-f.foot[1])*s;
    ctx.save();
    if(sample.kind==='bow'){
      ctx.strokeStyle='#dccba0';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(px-24,py);ctx.lineTo(px+9,py);ctx.stroke();ctx.fillStyle='#d5dfd9';ctx.beginPath();ctx.moveTo(px+13,py);ctx.lineTo(px+5,py-3);ctx.lineTo(px+5,py+3);ctx.fill();
    }else{
      const g=ctx.createRadialGradient(px,py,0,px,py,14);g.addColorStop(0,'#e1fff6');g.addColorStop(.25,'#79d7c5');g.addColorStop(1,'#79d7c500');ctx.fillStyle=g;ctx.beginPath();ctx.arc(px,py,14,0,Math.PI*2);ctx.fill();
    }ctx.restore();
  }
  function draw(){
    if(!state.ready||!w||!h)return;
    const s=sample(state.time);state.frame=s.frame;state.clip=s.kind;
    background();
    const ground=h*.83,height=state.large?Math.min(h*.70,w*.56,310):Math.min(120,h*.52),x=w*.51;
    actor(s.kind,s.frame,x,ground,height);projectile(s,x,ground,height);
    // The original, unchanged stance is shown at identical body height as an identity reference.
    if(w>650){const rh=Math.min(120,h*.40),rx=90,rg=h*.83;ctx.globalAlpha=.9;const rs=rh/369;sprite(images.original,[0,0,418,418],rx-214*rs,rg-391*rs,418*rs,418*rs);ctx.globalAlpha=1;ctx.font='12px -apple-system,Arial';ctx.textAlign='center';ctx.fillStyle='#c1cbb9';ctx.fillText('Исходный герой',rx,rg+22);}
    const phase=s.kind==='cast'?['Стойка','Подготовка','Жест','Замах','Выпуск','Завершение','Возврат','Стойка'][s.frame]:phases[s.frame];
    document.getElementById('name').textContent=names[s.kind];document.getElementById('phase').textContent=phase+' · кадр '+(s.frame+1)+' / 8 · '+state.speed+'×';
    document.getElementById('progress').style.width=(s.local/clipLength*100)+'%';
    const event=String(Math.floor(state.time/clipLength))+':'+s.kind;
    if(s.local>=s.releaseAt&&lastEvent!==event){state.releases++;lastEvent=event;}
  }
  function tick(now){if(last===null)last=now;const dt=Math.min(.1,(now-last)/1000);last=now;if(state.ready&&!state.paused)state.time+=dt*state.speed;draw();requestAnimationFrame(tick);}
  function pause(value){state.paused=value;document.getElementById('pause').textContent=value?'Продолжить':'Пауза';}
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{state.mode=b.dataset.mode;state.time=0;lastEvent='';document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));draw();};
  document.getElementById('pause').onclick=()=>pause(!state.paused);
  document.getElementById('step').onclick=()=>{pause(true);const s=sample(state.time);const edge=s.clip.durations.slice(0,s.frame+1).reduce((a,b)=>a+b,0);state.time+=edge-s.local+.00001;draw();};
  document.getElementById('speed').onclick=e=>{state.speed=state.speed===1?.25:1;e.target.textContent=state.speed===1?'1×':'0.25×';};
  document.getElementById('effects').onclick=e=>{state.effects=!state.effects;e.target.textContent='Эффекты: '+(state.effects?'вкл.':'выкл.');draw();};
  document.getElementById('background').onclick=e=>{state.forest=!state.forest;e.target.textContent=state.forest?'Лес':'Студия';draw();};
  document.getElementById('size').onclick=e=>{state.large=!state.large;e.target.textContent=state.large?'Крупно':'Игровой размер';draw();};
  document.addEventListener('visibilitychange',()=>{last=null;});
  new ResizeObserver(resize).observe(c);
  window.CLIP_REVIEW={state,sample,renderAt:(time,opts={})=>{Object.assign(state,opts);state.time=time;draw();return{clip:state.clip,frame:state.frame};},clipLength};
  const fail=err=>{document.getElementById('loading').style.display='none';const box=document.getElementById('error');box.style.display='block';box.textContent='Не удалось открыть кадры: '+err.message;window.CLIP_ERROR=err.message;};
  Promise.all(Object.entries(ASSET_DATA).map(([key,src])=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>{images[key]=im;resolve();};im.onerror=()=>reject(new Error(key));im.src=src;}))).then(()=>{state.ready=true;document.getElementById('loading').style.display='none';resize();requestAnimationFrame(tick);}).catch(fail);
  setTimeout(()=>{if(!state.ready&&!window.CLIP_ERROR)fail(new Error('превышено время загрузки'));},15000);
})();
