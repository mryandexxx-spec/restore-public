import {createWorld,step,enter,benchmarkInput} from './core.mjs';
import {clock,advance,summarize} from './clock.mjs';
import {sceneFrame} from './village-scene.mjs';
import {makeVillageRenderer} from './village-renderers.mjs';
const $=id=>document.getElementById(id);
let w=createWorld(),preview=null,renderer=null,engine=null,ready=false,loading=false,errorCount=0,loadMs=0,last=0,sim=clock(),samples=[],all=[],elapsed=0,overflow=false,run='manual',frozen=null,benchmark=false,move={x:0,z:0},keys=new Set(),pending={},dir=1,lastPose=null,lastModel=null;
function msg(s){$('message').textContent=s;}
function currentReport(){return {revision:'VILLAGE-R1',engine,preview,metric:'RAF interval (not GPU time)',loadMs:Math.round(loadMs),...summarize(all),elapsedSec:Math.round(elapsed/1000),simulationTicks:sim.ticks,droppedMs:Math.round(sim.droppedMs),errors:errorCount,status:run,valid:run==='completed'&&!overflow&&sim.droppedMs<1&&errorCount===0&&preview===null,visibility:document.visibilityState};}
function report(){return frozen??currentReport();}
window.village={snapshot:()=>({ready,loading,engine,scene:w.scene,x:w.x,z:w.z,hero:w.hero,scouted:w.scouted,restored:w.restored,preview,layout:lastModel?.layout.key,actors:lastModel?.actors.length,props:lastModel?.layout.props.length,height:lastModel?.actors[0]?.y,errors:errorCount,result:w.result,hits:w.hits}),report};
window.addEventListener('error',()=>errorCount++);window.addEventListener('unhandledrejection',()=>errorCount++);
function finish(s){benchmark=false;run=s;frozen=Object.freeze(currentReport());$('bench').textContent='Тест 10 мин';}
function resetMetrics(){sim=clock();samples=[];all=[];elapsed=0;overflow=false;frozen=null;run='manual';last=0;}
function reset(){w=createWorld();preview=null;dir=1;lastPose=null;pending={};keys.clear();move={x:0,z:0};resetMetrics();}
function render(moving=false){lastModel=sceneFrame(w,moving,dir,preview);renderer.draw(lastModel);}
function updateUI(){const h=w.roster[w.hero];$('status').textContent=(w.scene==='map'?(w.restored?'ВОССТАНОВЛЕНО':'РАЗВЕДКА'):'АРЕНА')+' · '+h.name+' '+Math.round(w.hp[w.hero])+'/'+h.hp;const s=summarize(samples);$('stats').textContent=s.fps.toFixed(0)+' FPS · p95 '+s.p95.toFixed(1)+' ms';$('sceneName').textContent=w.scene==='map'?'ЗАПАДНЫЙ БРОД':'КАМЕННОЕ КАПИЩЕ';$('previewLabel').hidden=preview===null||w.scene!=='map';$('before').classList.toggle('active',preview===false);$('after').classList.toggle('active',preview===true);$('live').classList.toggle('active',preview===null);for(const id of ['before','after','live'])$(id).disabled=loading||benchmark||w.scene!=='map';$('enter').disabled=loading||benchmark||preview!==null||w.scene==='arena'&&!w.result;$('enter').textContent=w.scene==='map'?(w.scouted?'На арену':'Разведка'):'Вернуться';$('skill').textContent=w.skill?'Удар '+Math.ceil(w.skill):'Удар';$('dodge').textContent=w.dodge?'Рывок '+Math.ceil(w.dodge):'Рывок';for(const b of document.querySelectorAll('[data-engine]')){b.disabled=loading||benchmark;b.classList.toggle('active',b.dataset.engine===engine);}if(w.result&&!benchmark)msg(w.result==='victory'?'Победа! Вернитесь в долину.':'Поражение. Вернитесь в долину.');}
async function boot(id){
 if(loading||benchmark||!['phaser','playcanvas'].includes(id)||id===engine&&ready)return;loading=true;ready=false;last=0;keys.clear();move={x:0,z:0};pending={};updateUI();msg('Загрузка '+(id==='phaser'?'2D':'2.5D')+'…');const t=performance.now();
 try{if(renderer){renderer.dispose();renderer=null;}const old=$('canvas'),cv=document.createElement('canvas');cv.id='canvas';cv.width=960;cv.height=540;old.replaceWith(cv);renderer=await makeVillageRenderer(id,cv);engine=id;render();cv.addEventListener('webglcontextlost',()=>{errorCount++;ready=false;if(benchmark)finish('invalid-context-loss');msg('Графический контекст потерян');});loadMs=performance.now()-t;resetMetrics();ready=true;const q=new URLSearchParams(location.search);q.set('engine',id);history.replaceState(null,'','?'+q);msg('');}
 catch(e){errorCount++;msg('Ошибка: '+String(e));console.error(e);}finally{loading=false;updateUI();}
}
function frame(t){requestAnimationFrame(frame);if(!ready||document.hidden){last=0;return;}const ms=last?t-last:0;last=t;if(!ms)return;
 if(!frozen){elapsed+=ms;if(all.length<120000)all.push(ms);else overflow=true;}samples.push(ms);if(samples.length>300)samples.shift();
 advance(sim,ms,(dt,tick,n)=>{const input=benchmark?benchmarkInput(w,tick):{x:move.x+(keys.has('d')?1:0)-(keys.has('a')?1:0),z:move.z+(keys.has('w')?1:0)-(keys.has('s')?1:0),...(n===0?pending:{})};if(n===0)pending={};if(!benchmark||tick<=36000)step(w,dt,input);});
 const moving=lastPose&&lastPose.scene===w.scene&&Math.hypot(w.x-lastPose.x,w.z-lastPose.z)>.005;if(moving&&Math.abs(w.x-lastPose.x)>.005)dir=w.x>lastPose.x?1:-1;
 try{render(moving);}catch(e){errorCount++;ready=false;if(benchmark)finish('invalid-render-error');msg('Ошибка отрисовки: '+String(e));console.error(e);return;}lastPose={x:w.x,z:w.z,scene:w.scene};
 if(benchmark&&elapsed>=600000){finish('completed');msg('Тест завершён');$('result').hidden=false;$('result').textContent=JSON.stringify(report(),null,2);}
 if(Math.floor(t/150)!==Math.floor((t-ms)/150))updateUI();
}
document.querySelectorAll('[data-engine]').forEach(b=>b.onclick=()=>boot(b.dataset.engine));
for(const [id,value] of [['before',false],['after',true],['live',null]])$(id).onclick=()=>{if(!ready||benchmark||w.scene!=='map')return;preview=value;msg('');updateUI();};
$('enter').onclick=()=>{if(!ready||benchmark||preview!==null)return;const r=enter(w);msg(r==='scouted'?'Разведано. Войти на арену?':r==='entered'?'':r==='returned'?(w.restored?'Переправа восстановлена.':'Попробуйте ещё раз.'):'Подойдите к воротам.');updateUI();};
for(const [id,k] of [['switch','swap'],['skill','skill'],['dodge','dodge']])$(id).onclick=()=>{if(ready&&!benchmark)pending[k]=true;};
$('reset').onclick=()=>{if(!ready)return;benchmark=false;reset();$('bench').textContent='Тест 10 мин';msg('');updateUI();};
$('bench').onclick=()=>{if(!ready)return;if(benchmark){finish('stopped');updateUI();return;}reset();benchmark=true;run='running';$('bench').textContent='Стоп';msg('Автоматический сценарий');updateUI();};
$('report').onclick=()=>{$('result').hidden=!$('result').hidden;$('result').textContent=JSON.stringify(report(),null,2);};$('result').onclick=()=>$('result').hidden=true;
const joy=$('joystick');let pid=null;function joystick(e){if(e.pointerId!==pid)return;const r=joy.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)/(r.width/2),z=-(e.clientY-r.top-r.height/2)/(r.height/2),l=Math.max(1,Math.hypot(x,z));move={x:x/l,z:z/l};joy.firstElementChild.style.transform='translate('+move.x*24+'px,'+(-move.z*24)+'px)';}joy.onpointerdown=e=>{if(pid!==null)return;pid=e.pointerId;joy.setPointerCapture(pid);joystick(e);};joy.onpointermove=joystick;function clear(e){if(e.pointerId!==pid)return;pid=null;move={x:0,z:0};joy.firstElementChild.style.transform='';}joy.onpointerup=joy.onpointercancel=joy.onlostpointercapture=clear;
window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys.add(k);if(!e.repeat&&!benchmark){if(k==='q')pending.swap=true;if(k==='e')pending.skill=true;if(k===' ')pending.dodge=true;}});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{keys.clear();move={x:0,z:0};});document.addEventListener('visibilitychange',()=>{last=0;keys.clear();move={x:0,z:0};if(document.hidden&&benchmark){finish('invalid-hidden');msg('Тест прерван');updateUI();}});
requestAnimationFrame(frame);boot(new URLSearchParams(location.search).get('engine')==='playcanvas'?'playcanvas':'phaser');
