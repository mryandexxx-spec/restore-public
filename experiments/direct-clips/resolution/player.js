'use strict';
(()=>{
 const canvas=document.getElementById('stage'),ctx=canvas.getContext('2d'),images={};
 const groups={all:['128','192','256']};
 const phases=['Стойка','Подготовка','Подъём','Натяжение','Выпуск','Завершение','Возврат','Стойка'];
 const length=MANIFEST.durations.reduce((a,b)=>a+b,0);
 const state={ready:false,time:0,speed:1,paused:false,mode:'all',action:'bow',forest:true,large:false,frame:0};
 let w=0,h=0,last=null;
 function sample(t){const time=((t%length)+length)%length;let end=0;for(let i=0;i<8;i++){end+=MANIFEST.durations[i];if(time<end-1e-8)return{frame:i,time};}return{frame:7,time};}
 function sprite(im,rect,x,y,width,height){ctx.drawImage(im,...rect,x,y,width,height);}
 function scene(x,y,width,height){
  const gradient=ctx.createLinearGradient(0,y,0,y+height);gradient.addColorStop(0,state.forest?'#24332d':'#323c36');gradient.addColorStop(1,state.forest?'#515d41':'#222d28');ctx.fillStyle=gradient;ctx.fillRect(x,y,width,height);
  if(state.forest){ctx.globalAlpha=.68;const size=Math.max(210,width*.8);for(let gy=y+height*.48;gy<y+height;gy+=size*.40)for(let gx=x-size*.22;gx<x+width;gx+=size*.75)sprite(images.landscape,[0,200,414,245],gx,gy,size,size*.59);ctx.globalAlpha=1;}
  else{ctx.strokeStyle='#c1cbb517';ctx.lineWidth=1;for(let gx=x;gx<x+width;gx+=24){ctx.beginPath();ctx.moveTo(gx,y);ctx.lineTo(gx,y+height);ctx.stroke();}for(let gy=y;gy<y+height;gy+=24){ctx.beginPath();ctx.moveTo(x,gy);ctx.lineTo(x+width,gy);ctx.stroke();}}
 }
 function draw(){
  if(!state.ready||!w||!h)return;
  const {frame,time}=sample(state.time);state.frame=frame;
  const ids=groups[state.mode],horizontal=w/h>1.2,cols=horizontal?ids.length:1,rows=horizontal?1:ids.length;
  const top=30,gap=8,cw=(w-gap*(cols+1))/cols,ch=(h-top-gap*(rows+1))/rows;
  ctx.fillStyle='#19241e';ctx.fillRect(0,0,w,h);
  for(let i=0;i<ids.length;i++){
   const id=ids[i],x=gap+(i%cols)*(cw+gap),y=top+gap+Math.floor(i/cols)*(ch+gap);
   ctx.save();ctx.beginPath();ctx.rect(x,y,cw,ch);ctx.clip();scene(x,y,cw,ch);
   const height=state.large?Math.min(ch*.72,cw*.69,260):Math.min(120,ch*.70,cw*.69),ground=y+ch*.89,px=x+cw*.47;
   ctx.fillStyle='#111e1766';ctx.beginPath();ctx.ellipse(px,ground-1,height*.23,height*.052,0,0,Math.PI*2);ctx.fill();
   const v=MANIFEST.variants[id][state.action],f=v.frames[frame],scale=height/v.bodyHeight;
   sprite(images[id+'-'+state.action],f.rect,px-f.foot[0]*scale,ground-f.foot[1]*scale,f.rect[2]*scale,f.rect[3]*scale);
   ctx.textAlign='center';ctx.textBaseline='top';ctx.font='500 14px -apple-system,Arial';ctx.fillStyle='#eee4d0';const total=MANIFEST.variants[id].bow.bytes+MANIFEST.variants[id].cast.bytes;ctx.fillText(id+' px · '+Math.round(total/1000)+' КБ за 2 действия',x+cw/2,y+9);
   ctx.restore();
  }
  document.getElementById('status').textContent=phases[frame]+' · кадр '+(frame+1)+' / 8 · '+state.speed+'× · показ одинаковый · экран '+devicePixelRatio+'×';
  document.getElementById('progress').style.width=(time/length*100)+'%';
 }
 function resize(){const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,3);w=r.width;h=r.height;canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);draw();}
 function pause(v){state.paused=v;document.getElementById('pause').textContent=v?'Продолжить':'Пауза';}
 document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{state.action=b.dataset.action;document.querySelectorAll('[data-action]').forEach(x=>x.classList.toggle('active',x===b));draw();});
 document.getElementById('pause').onclick=()=>pause(!state.paused);
 document.getElementById('step').onclick=()=>{pause(true);const s=sample(state.time);state.time+=MANIFEST.durations.slice(0,s.frame+1).reduce((a,b)=>a+b,0)-s.time+.00001;draw();};
 document.getElementById('speed').onclick=e=>{state.speed=state.speed===1?.25:1;e.target.textContent=state.speed===1?'1×':'0.25×';draw();};
 document.getElementById('background').onclick=e=>{state.forest=!state.forest;e.target.textContent=state.forest?'Лес':'Студия';draw();};
 document.getElementById('size').onclick=e=>{state.large=!state.large;e.target.textContent=state.large?'Крупно':'Игровой 120px';draw();};
 function tick(now){if(last===null)last=now;const dt=Math.min(.1,(now-last)/1000);last=now;if(state.ready&&!state.paused)state.time+=dt*state.speed;draw();requestAnimationFrame(tick);}
 document.addEventListener('visibilitychange',()=>last=null);new ResizeObserver(resize).observe(canvas);
 window.REPEAT_REVIEW={state,sample,length,visible:()=>groups[state.mode],renderAt:(time,options={})=>{Object.assign(state,options);state.time=time;draw();return{frame:state.frame,visible:groups[state.mode]};}};
 function fail(e){document.getElementById('loading').style.display='none';const box=document.getElementById('error');box.style.display='block';box.textContent='Не удалось открыть кадры: '+e.message;window.REPEAT_ERROR=e.message;}
 Promise.all(Object.entries(ASSET_DATA).map(([id,src])=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>{images[id]=im;resolve();};im.onerror=()=>reject(new Error(id));im.src=src;}))).then(()=>{state.ready=true;document.getElementById('loading').style.display='none';resize();requestAnimationFrame(tick);}).catch(fail);
 setTimeout(()=>{if(!state.ready&&!window.REPEAT_ERROR)fail(new Error('превышено время загрузки'));},15000);
})();
