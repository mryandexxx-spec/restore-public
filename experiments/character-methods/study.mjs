import {ik,walkFoot,smooth,aimProjectile,advanceProjectile} from './motion.mjs';
const atlas=new Image(),old=new Image();atlas.src='source.png';old.src='../../game/public/actors/guardian.png';await Promise.all([atlas.decode(),old.decode()]);
const $=id=>document.getElementById(id),canvases=[$('sheet'),$('rig')];
let time=0,action='walk',paused=false,slow=false,mirrored=false,zoom=1,moving=false,blocked=false,source='new',shots=[],lastRelease=-1,hit=0,wallHit=0,miss=0,flash=0;
const parts={head:[72,836,102,147],torso:[260,820,132,181],hips:[446,852,154,123],cape:[641,826,180,162],upperNear:[894,832,101,145],foreNear:[1075,855,132,99],upperFar:[75,999,92,117],foreFar:[259,1022,129,90],thighNear:[475,1000,94,119],shinNear:[691,997,86,127],thighFar:[883,996,113,120],shinFar:[1099,996,95,126],bow:[32,1151,171,82],staff:[258,1136,140,111],blade:[451,1139,154,103],arrow:[649,1176,171,23]};
const anchors={upperNear:[[926,841],[957,961]],foreNear:[[1084,868],[1191,931]],upperFar:[[110,1007],[135,1103]],foreFar:[[270,1035],[374,1094]],thighNear:[[535,1008],[506,1107]],shinNear:[[729,1005],[735,1123]],thighFar:[[918,1006],[967,1106]],shinFar:[[1137,1004],[1145,1121]]};
const target=()=>({x:273,y:-226+(moving?Math.sin(time*1.9)*55:0)}),wall=()=>blocked?{x:180,y:-255,width:14,height:120}:null;
function part(ctx,id,x,y,height,angle=0){const r=parts[id],s=height/r[3];ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.drawImage(atlas,...r,-r[2]*s/2,-r[3]*s/2,r[2]*s,r[3]*s);ctx.restore();}
function limb(ctx,id,a,b){const r=parts[id],[p,q]=anchors[id],native=Math.hypot(q[0]-p[0],q[1]-p[1]),s=Math.hypot(b.x-a.x,b.y-a.y)/native;
 ctx.save();ctx.translate(a.x,a.y);ctx.rotate(Math.atan2(b.y-a.y,b.x-a.x)-Math.atan2(q[1]-p[1],q[0]-p[0]));ctx.drawImage(atlas,...r,(r[0]-p[0])*s,(r[1]-p[1])*s,r[2]*s,r[3]*s);ctx.restore();}
function two(ctx,names,root,tip,a,b,bend){const pose=ik(root,tip,a,b,bend);limb(ctx,names[0],root,pose.joint);limb(ctx,names[1],pose.joint,pose.tip);return pose;}
function weapon(ctx,id,hand,grip,scale,rotation){const r=parts[id];ctx.save();ctx.translate(hand.x,hand.y);ctx.rotate(rotation);ctx.drawImage(atlas,...r,(r[0]-grip[0])*scale,(r[1]-grip[1])*scale,r[2]*scale,r[3]*scale);ctx.restore();}
function rig(ctx){const walk=action==='walk',p=(time*1.05)%1,cycle=(time%2.6)/2.6,draw=smooth(Math.min(1,cycle/.36)),release=cycle>.45,lean=walk?Math.sin(p*Math.PI*2)*.018:action==='blade'?Math.sin(cycle*Math.PI*2)*.055:0;
 const bob=walk?Math.sin(p*Math.PI*4)*1.1:Math.sin(time*2)*.5,near=walk?walkFoot(time):{x:0,y:0},far=walk?walkFoot(time,.5):{x:0,y:0};
 ctx.fillStyle='#10231e55';ctx.beginPath();ctx.ellipse(0,0,45,9,0,0,Math.PI*2);ctx.fill();
 const hf={x:11,y:-136+bob},hn={x:-12,y:-132+bob};
 two(ctx,['thighFar','shinFar'],hf,{x:10+far.x,y:-8+far.y},65,69,-1);
 part(ctx,'cape',-11,-174+bob,109,lean+Math.sin(time*3)*.035);
 let nearHand={x:-26+Math.sin(p*Math.PI*2)*18,y:-126},farHand={x:28-Math.sin(p*Math.PI*2)*16,y:-131};
 if(action==='bow'){farHand={x:94,y:-226};const recovery=smooth((cycle-.62)/.28);nearHand={x:release?-18+recovery*103:85-draw*92,y:release?-233+recovery*7:-226-draw*7};}
 if(action==='staff'){nearHand={x:34+Math.sin(cycle*Math.PI)*14,y:-180-Math.sin(cycle*Math.PI)*12};farHand={x:31,y:-147};}
 if(action==='blade'){nearHand={x:20+Math.sin(cycle*Math.PI*2)*38,y:-171-Math.cos(cycle*Math.PI*2)*29};farHand={x:35,y:-146};}
 two(ctx,['upperFar','foreFar'],{x:23,y:-204+bob},farHand,38,43,1);
 two(ctx,['thighNear','shinNear'],hn,{x:-10+near.x,y:near.y},65,69,-1);
 part(ctx,'hips',0,-124+bob,62,lean*.5);part(ctx,'torso',0,-177+bob,99,lean);part(ctx,'head',0,-249+bob,78,lean*.5);
 if(action==='bow'){
  // Measured native bow ends and midpoint, transformed together with its grip.
  const grip={x:94,y:-226},rotation=-1.09,s=.53,r=parts.bow,origin=[119,1197];
  weapon(ctx,'bow',grip,origin,s,rotation);
  const transform=([x,y])=>({x:grip.x+((x-origin[0])*Math.cos(rotation)-(y-origin[1])*Math.sin(rotation))*s,y:grip.y+((x-origin[0])*Math.sin(rotation)+(y-origin[1])*Math.cos(rotation))*s});
  const top=transform([199,1156]),bottom=transform([36,1227]),string=release?{x:92,y:-226}:nearHand;
  ctx.strokeStyle='#e7d8ac';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(top.x,top.y);ctx.lineTo(string.x,string.y);ctx.lineTo(bottom.x,bottom.y);ctx.stroke();
  if(!release){ctx.strokeStyle='#cfb37a';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(nearHand.x,nearHand.y);ctx.lineTo(124,-226);ctx.stroke();}
 }else if(action==='staff')weapon(ctx,'staff',nearHand,[295,1210],.65,-.35);
 else if(action==='blade')weapon(ctx,'blade',nearHand,[479,1220],.65,-.45+Math.sin(cycle*Math.PI*2)*.5);
 two(ctx,['upperNear','foreNear'],{x:-25,y:-205+bob},nearHand,39,43,-1);
 return{near,far};}
function sheet(ctx){let frame=0;if(action==='walk')frame=Math.floor(time*7)% (source==='new'?6:2);else frame=action==='blade'?3+Math.floor(time*2)%2:5;
 if(source==='new'){
  if(action!=='walk')frame=Math.floor(time*2)%6;
  const x=(frame%3)*418,y=Math.floor(frame/3)*410,s=290/390;
  ctx.drawImage(atlas,x,y,418,410,-209*s,-398*s,418*s,410*s);
 }else{if(action==='walk')frame=1+frame;const x=frame%3*418,y=Math.floor(frame/3)*418,s=290/382;ctx.drawImage(old,x,y,418,418,-214*s,-391*s,418*s,418*s);}
 if(action==='bow'){ctx.fillStyle='#e9cd8e';ctx.font='16px system-ui';ctx.textAlign='center';ctx.fillText('Нет позы лука / двух рук',0,29);}
}
function paint(canvas,index){const rect=canvas.getBoundingClientRect(),ratio=Math.min(devicePixelRatio||1,2),w=rect.width,h=rect.height;if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
 const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#274c3a');grad.addColorStop(1,'#15322b');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
 const k=Math.min(Math.min(w/390,h/290)*.62*zoom,(h-48)/290),rootX=action==='walk'?w*.5:mirrored?w*.74:w*.26,rootY=Math.min(h-22,h*.87);
 ctx.save();ctx.translate(rootX,rootY);ctx.scale(k*(mirrored?-1:1),k);
 ctx.strokeStyle='#92a16b20';ctx.lineWidth=1;
 const drift=action==='walk'?(time*1.05*34/.62)%42:0;
 for(let x=-600;x<700;x+=42){ctx.beginPath();ctx.moveTo(x-drift,-30);ctx.lineTo(x-drift+160,100);ctx.stroke();}for(let y=-30;y<100;y+=18){ctx.beginPath();ctx.moveTo(-650,y);ctx.lineTo(650,y);ctx.stroke();}
 if(index&&action!=='walk'){
  const t=target(),r=wall();ctx.fillStyle=flash>0?'#ead6a1':'#9d8760';ctx.beginPath();ctx.ellipse(t.x,t.y,18,24,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#b49a6a';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(t.x,t.y+20);ctx.lineTo(t.x,0);ctx.stroke();ctx.strokeStyle='#634f39';ctx.lineWidth=2;ctx.beginPath();ctx.arc(t.x,t.y,11,0,Math.PI*2);ctx.stroke();
  if(r){ctx.fillStyle='#657565';ctx.fillRect(r.x,r.y,r.width,r.height);ctx.strokeStyle='#a1ad93';ctx.strokeRect(r.x,r.y,r.width,r.height);}
  for(const s of shots){ctx.save();ctx.translate(s.x,s.y);ctx.rotate(Math.atan2(s.vy,s.vx));if(s.kind==='bow'){ctx.strokeStyle='#e6d4a0';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-15,0);ctx.lineTo(8,0);ctx.stroke();ctx.fillStyle='#c9d7c8';ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(5,-3);ctx.lineTo(5,3);ctx.fill();}else{ctx.fillStyle='#a4dfd4';ctx.shadowColor='#69d9d4';ctx.shadowBlur=9;ctx.beginPath();ctx.ellipse(0,0,8,4,0,0,Math.PI*2);ctx.fill();}ctx.restore();}
 }
 if(index)rig(ctx);else sheet(ctx);ctx.restore();
}
function staffReleasePoint(){const phase=(time%2.6)/2.6,hand={x:34+Math.sin(phase*Math.PI)*14,y:-180-Math.sin(phase*Math.PI)*12},dx=(379-295)*.65,dy=(1153-1210)*.65;return{x:hand.x+dx*Math.cos(-.35)-dy*Math.sin(-.35),y:hand.y+dx*Math.sin(-.35)+dy*Math.cos(-.35)};}
function advance(dt){time+=dt;flash=Math.max(0,flash-dt);const cycle=Math.floor(time/2.6),phase=(time%2.6)/2.6;
 if((action==='bow'||action==='staff')&&phase>=.45&&lastRelease!==cycle){lastRelease=cycle;const from=action==='bow'?{x:97,y:-226}:staffReleasePoint();shots.push(aimProjectile(action,from,target()));}
 shots=shots.flatMap(p=>{const next=advanceProjectile(p,dt,target(),wall());if(next.result){if(next.result==='hit'){hit++;flash=.2;}else if(next.result==='wall')wallHit++;else miss++;return [];}return[next];});
 $('counter').textContent=action==='walk'?'':`Попадания ${hit} · преграды ${wallHit} · промахи ${miss}`;
}
function reset(next){action=next;time=0;lastRelease=-1;shots=[];hit=wallHit=miss=0;document.querySelectorAll('[data-action]').forEach(b=>b.classList.toggle('on',b.dataset.action===action));$('note').textContent=next==='walk'?'Сравни стопы, колени и плечи. Новый лист кадров не прошёл контроль ведущей ноги.':'Справа — прототип: выпуск → полёт → контакт. Это не изменение боевого ядра игры. Слева подходящих поз лука нет.';}
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>reset(b.dataset.action));
$('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'Продолжить':'Пауза'};
$('slow').onclick=()=>{slow=!slow;$('slow').classList.toggle('on',slow)};
$('mirror').onclick=()=>{mirrored=!mirrored;$('mirror').classList.toggle('on',mirrored)};
$('zoom').onclick=()=>{zoom=zoom===1?1.55:1;$('zoom').classList.toggle('on',zoom>1)};
$('moving').onclick=()=>{moving=!moving;$('moving').classList.toggle('on',moving)};
$('wall').onclick=()=>{blocked=!blocked;$('wall').classList.toggle('on',blocked)};
$('source').onchange=e=>{source=e.target.value;$('left-note').textContent=source==='new'?'Новый пробный лист: шаг одной ногой — брак, не рекомендация':'Нынешний исходный двухпозный лист, без исправления суставами'};
$('step').onclick=()=>{paused=true;$('pause').textContent='Продолжить';advance(1/24)};
let last=performance.now();function loop(now){if(!document.hidden&&!paused)advance(Math.min(.05,(now-last)/1000)*(slow?.25:1));last=now;canvases.forEach(paint);requestAnimationFrame(loop);}requestAnimationFrame(loop);
window.characterStudy=Object.freeze({snapshot:()=>({ready:true,time,action,paused,slow,mirrored,moving,blocked,source,shots:shots.map(s=>({...s})),hit,wallHit,miss,foot:walkFoot(time),parts:Object.keys(parts).length,sourceWidth:atlas.width,canvasCount:canvases.length})});
