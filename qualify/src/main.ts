import './style.css';
import {createState,createBenchmarkState,benchmarkInput,command,step,getView,type GameState,type Command} from './core.js';
import {FixedClock} from './clock.js';
import {createRenderer,screenToWorldInput} from './renderer.js';
import {Controls} from './input.js';
import {SoundPort} from './audio.js';
import {PerformanceRun} from './performance.js';

const element=<T extends HTMLElement=HTMLElement>(id:string)=>{const value=document.getElementById(id);if(!value)throw new Error('Missing element '+id);return value as T;};
const button=(id:string)=>element<HTMLButtonElement>(id);
const escape=(s:unknown)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
let state=createState(),ready=false,started=false,background=false,failed=false,modalKind='',fps:30|60=60;
let renderer:ReturnType<typeof createRenderer>;
let savedState:GameState|null=null,lastAudioId=0,lastUi=0,lastMessage='',messageExpires=0,readyMs=0,errors=0;
let rafId=0,disposed=false,benchmarkEnding=false,lastViewportKey='';
let benchmarkEnvironment:Record<string,unknown>|null=null;
let benchmarkRequest:Record<string,unknown>|null=null;
const clock=new FixedClock({hz:60,maxSteps:5}),run=new PerformanceRun(),sound=new SoundPort();
const canControl=()=>ready&&started&&!background&&!modalKind&&!failed&&!savedState;
const controls=new Controls(element('joystick'),element('joystick-thumb'),canControl);
for(const id of ['ability1','ability2','dodge'] as const)controls.bindAction(button(id),id);
function isPaused(){return !started||background||!!modalKind||failed;}
function resetInput(){controls.clear();clock.reset();}
function blockBackdrop(blocked:boolean){
  for(const node of [element('game'),element('game-controls'),document.querySelector<HTMLElement>('.topbar')!])node.inert=blocked;
}
blockBackdrop(true);
function syncPause(){
  resetInput();
  if(!renderer||!ready)return;
  if(isPaused()){renderer.pause();sound.pause();}else{renderer.resume();sound.resume();}
}
function notice(text:string,duration=5500){element('notice').textContent=text;messageExpires=performance.now()+duration;}
function updateUi(force=false){
  const now=performance.now();if(!force&&now-lastUi<120)return;lastUi=now;
  const v=getView(state),arena=state.phase==='arena'||state.phase==='result';
  element('scene-title').textContent=arena?'Чертог стража':state.restoredIds.length?'Долина оживает':'Забытая долина';
  element('hero-name').textContent=v.hero.name;
  element('hero-health').style.width=(100*v.hp/v.maxHp)+'%';
  element('health-label').textContent=Math.ceil(v.hp)+' / '+v.maxHp;
  element('weapon-label').textContent=v.weapon.name;
  element('mode-label').textContent=fps+' FPS · цель';
  element('boss-hud').hidden=!arena||!v.boss;
  element('boss-hp').textContent=Math.ceil(v.bossHp)+' / '+v.maxBossHp;
  element('boss-health').style.width=(v.maxBossHp?100*v.bossHp/v.maxBossHp:0)+'%';
  button('interact').textContent=v.canReturn?'Вернуться в долину':state.phase==='arena'?'Бой идёт':v.canEnter?'Войти на арену':v.canScout?'Разведать':'Подойдите к вратам';
  button('interact').disabled=!(v.canScout||v.canEnter||v.canReturn)||!!savedState||!started;
  button('swap').disabled=!v.canSwap||!!savedState||!started;
  button('options').disabled=!!savedState||!ready||!started;
  for(const id of ['ability1','ability2','dodge'] as const){
    const b=button(id);b.disabled=state.phase!=='arena'||state.cooldowns[id]>0||!!savedState||!started;
    const label=b.querySelector('small')!;
    label.textContent=state.cooldowns[id]>.05?state.cooldowns[id].toFixed(1)+' с':id==='ability1'?'1':id==='ability2'?'2':'Пробел';
  }
  element('game-controls').style.visibility=savedState?'hidden':'visible';
  if(state.message!==lastMessage){lastMessage=state.message;notice(state.message);}
  else if(now>messageExpires&&!savedState&&state.phase!=='result')element('notice').textContent='';
  if(savedState){
    const p=run.progress(now),seconds=Math.ceil(Math.max(0,p.goalMs-p.elapsedMs)/1000);
    element('bench-status').textContent=(p.status==='warmup'?'Разогрев':'Измерение')+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+fps+' FPS';
  }
}
function dispatch(c:Command){
  if(!ready||!started||background||failed||savedState)return false;
  const changed=command(state,c);
  if(changed){resetInput();updateUi(true);}
  return changed;
}
function closeModal(){
  if(modalKind==='scout'&&state.phase==='scout')command(state,{type:'decline'});
  modalKind='';element('modal').hidden=true;element('modal-content').replaceChildren();blockBackdrop(!started||failed);syncPause();updateUi(true);
}
function openModal(kind:string,title:string,html:string){
  if(savedState)run.invalidate('panel-opened');
  modalKind=kind;element('modal-title').textContent=title;element('modal-content').innerHTML=html;element('modal').hidden=false;
  blockBackdrop(true);syncPause();button('modal-close').focus({preventScroll:true});
}
function scoutPanel(){
  const v=getView(state);if(state.phase!=='scout')return;
  openModal('scout',v.encounter?.name??'Разведка',
    '<p>Впереди отдельная арена. Страж предупреждает об ударе областью на земле. Можно подготовиться или продолжить исследование долины.</p>'+
    '<dl><dt>Герой</dt><dd>'+escape(v.hero.name)+'</dd><dt>Оружие</dt><dd>'+escape(v.weapon.name)+'</dd></dl>'+
    '<button id="enter-arena" class="primary-action wide">Войти на арену</button><button id="decline-arena" class="wide">Продолжить разведку</button>');
  button('enter-arena').onclick=()=>{if(dispatch({type:'enter'})){closeModal();sound.play('hit');}};
  button('decline-arena').onclick=()=>{dispatch({type:'decline'});closeModal();};
}
function optionsPanel(){
  const v=getView(state),audio=sound.diagnostics();
  openModal('options','Настройки',
    '<div class="option-group"><div class="option-label">Частота кадров — целевой режим</div><div class="button-row">'+
    '<button id="fps-60" class="'+(fps===60?'selected':'')+'">Плавный · 60</button><button id="fps-30" class="'+(fps===30?'selected':'')+'">Экономный · 30</button></div></div>'+
    '<button id="sound-toggle" class="wide">Звук: '+(audio.enabled?'включён':'выключен')+'</button>'+
    '<div class="option-group"><div class="option-label">Оружие · меняется вне боя</div><div class="button-row">'+state.content.weapons.map(w=>'<button data-weapon="'+escape(w.id)+'" '+(!v.canEquip?'disabled ':'')+'class="'+(w.id===v.weapon.id?'selected':'')+'">'+escape(w.name)+'</button>').join('')+'</div></div>'+
    '<hr><button id="report-open" class="wide">Проверка производительности</button>'+
    (v.canRetreat?'<button id="retreat" class="wide">Отступить с арены</button>':'')+
    '<button id="reset-session" class="wide">Начать испытание заново</button>'+
    '<p class="muted">Управление: джойстик и кнопки. На клавиатуре: WASD / стрелки, 1, 2, пробел; Q — герой. Установка на iPhone: меню «Поделиться» Safari → «На экран Домой». Офлайн и постоянные сохранения — следующий пакет.</p>'+
    '<small>Сборка '+escape((__BUILD_INFO__.sourceSha??'development').slice(0,12))+' · звук '+escape(audio.status)+'</small>');
  for(const target of [60,30] as const)button('fps-'+target).onclick=()=>{fps=target;renderer.setFps(target);clock.reset();optionsPanel();updateUi(true);};
  button('sound-toggle').onclick=async()=>{await sound.setEnabled(!sound.diagnostics().enabled);if(modalKind==='options')optionsPanel();};
  for(const b of element('modal-content').querySelectorAll<HTMLButtonElement>('[data-weapon]'))b.onclick=()=>{dispatch({type:'equip',id:b.dataset.weapon});optionsPanel();};
  button('report-open').onclick=()=>reportPanel();
  const retreat=document.getElementById('retreat');if(retreat)retreat.onclick=()=>{dispatch({type:'retreat'});closeModal();};
  button('reset-session').onclick=()=>{
    openModal('reset','Начать заново?','<p>Прогресс текущего испытания будет сброшен.</p><button id="confirm-reset" class="primary-action wide">Начать заново</button>');
    button('confirm-reset').onclick=()=>{state=createState();lastAudioId=0;lastMessage='';closeModal();};
  };
}
function environment(){
  return {userAgent:navigator.userAgent,displayMode:matchMedia('(display-mode:standalone)').matches?'standalone':'browser',
    viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},visibility:document.visibilityState,
    orientation:innerWidth>innerHeight?'landscape':'portrait',audio:sound.diagnostics(),renderer:renderer?.diagnostics(),
    navigationToReadyMs:readyMs,clock:{totalSteps:clock.totalSteps,totalDroppedMs:clock.totalDroppedMs}};
}
function report(){
  return {schema:1,fixture:'PWA-B1',build:__BUILD_INFO__,performance:run.report(),workload:benchmarkRequest,measurementEnvironment:benchmarkEnvironment,
    currentEnvironment:environment(),errors,scope:{persistence:'in-memory only',offline:'not qualified',physicalDevice:'not inferred from browser tests'}};
}
function reportPanel(){
  const p=run.report();
  openModal('report','Проверка производительности',
    '<p class="muted">30 секунд разогрева, затем 10 минут. Во время замера держите игру открытой. Сворачивание и смена размера окна делают замер недействительным.</p>'+
    '<div class="button-row"><button id="benchmark-normal" class="primary-action">Обычная нагрузка</button><button id="benchmark-stress">Повышенная нагрузка</button></div>'+
    '<p class="muted">Обычная: герой и босс. Повышенная: герой и шесть врагов. Здоровье увеличено только для постоянной тестовой нагрузки.</p>'+
    '<div class="report-summary">Статус: '+escape(p.status)+'<br>Отправленные кадры: '+p.samples+' · '+p.fps.toFixed(1)+' FPS<br>p95: '+p.p95Ms.toFixed(1)+' мс · p99: '+p.p99Ms.toFixed(1)+' мс'+
    (p.invalidReasons.length?'<br>Причина: '+escape(p.invalidReasons.join(', ')):'')+'</div>'+
    '<p class="muted">Это интервалы отправки кадров движком. Температуру, расход батареи и полную память процесса браузер здесь не измеряет.</p>'+
    '<button id="copy-report" class="wide">Скопировать отчёт</button><textarea id="report-json" class="report-text" readonly aria-label="Технический отчёт"></textarea>');
  element<HTMLTextAreaElement>('report-json').value=JSON.stringify(report(),null,2);
  button('benchmark-normal').onclick=()=>beginBenchmark('normal');
  button('benchmark-stress').onclick=()=>beginBenchmark('stress');
  button('copy-report').onclick=async()=>{const text=JSON.stringify(report(),null,2);try{await navigator.clipboard.writeText(text);button('copy-report').textContent='Отчёт скопирован';}catch{const t=element<HTMLTextAreaElement>('report-json');t.focus();t.select();button('copy-report').textContent='Выделено — можно скопировать';}};
}
function beginBenchmark(preset:'normal'|'stress'){
  closeModal();savedState=state;state=createBenchmarkState(preset);lastAudioId=state.eventSerial;lastMessage='';resetInput();
  benchmarkEnvironment=null;
  benchmarkRequest={preset,workloadId:'b1-arena-'+preset+'-v1',seed:'fixed-v1',configuredActors:state.enemies.length+1,content:structuredClone(state.content)};
  run.start(performance.now(),{target:fps,preset,workloadId:'b1-arena-'+preset+'-v1'});
  element('bench-banner').hidden=false;element('notice').textContent='';updateUi(true);
}
function finishBenchmark(showReport=true){
  if(!savedState||benchmarkEnding)return;benchmarkEnding=true;
  if(run.active)run.stop();
  state=savedState;savedState=null;lastAudioId=state.eventSerial;lastMessage='';element('bench-banner').hidden=true;
  resetInput();updateUi(true);benchmarkEnding=false;
  if(showReport&&!background&&!failed)reportPanel();
}
function fail(message:string){
  if(failed)return;failed=true;errors++;run.invalidate('runtime-error');finishBenchmark(false);
  element('fatal-message').textContent=message;element('fatal').hidden=false;blockBackdrop(true);syncPause();
}
button('start').onclick=()=>{if(!ready||failed)return;started=true;element('start-screen').hidden=true;blockBackdrop(false);void sound.setEnabled(true);syncPause();updateUi(true);};
button('options').onclick=()=>{if(canControl())optionsPanel();};
button('modal-close').onclick=()=>closeModal();
button('interact').onclick=()=>{if(!canControl())return;const v=getView(state);if(v.canScout){if(dispatch({type:'scout'}))scoutPanel();}else if(v.canEnter)scoutPanel();else if(v.canReturn)dispatch({type:'return'});};
button('swap').onclick=()=>{if(canControl())dispatch({type:'swap'});};
button('bench-stop').onclick=()=>finishBenchmark();
button('reload').onclick=()=>location.reload();
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&modalKind)closeModal();if(e.key.toLowerCase()==='q'&&!e.repeat&&canControl())dispatch({type:'swap'});});
document.addEventListener('contextmenu',e=>{if(!(e.target instanceof HTMLTextAreaElement))e.preventDefault();});
function suspend(reason:string){
  background=true;controls.clear();clock.reset();run.invalidate(reason);if(savedState)finishBenchmark(false);syncPause();
}
function resume(){if(document.hidden)return;background=false;syncPause();updateUi(true);}
document.addEventListener('visibilitychange',()=>document.hidden?suspend('hidden'):resume());
window.addEventListener('blur',()=>suspend('window-blur'));
window.addEventListener('focus',resume);
window.addEventListener('pagehide',()=>suspend('pagehide'));
window.addEventListener('pageshow',resume);
window.addEventListener('resize',()=>{resetInput();run.invalidate('viewport-changed');if(savedState)finishBenchmark(false);});
window.addEventListener('error',e=>fail(e.message||'Не удалось загрузить игровой ресурс.'));
window.addEventListener('unhandledrejection',e=>fail(e.reason instanceof Error?e.reason.message:String(e.reason)));
function observerRaf(){if(disposed)return;run.observeRaf();rafId=requestAnimationFrame(observerRaf);}
rafId=requestAnimationFrame(observerRaf);
try{
  renderer=createRenderer(element('game'),{
    fps,getState:()=>state,
    onFrame:(time:number,_delta:number)=>{
      if(!ready||isPaused())return;
      try{
        const result=clock.advance(time,dt=>{
          const input=savedState?benchmarkInput(state,state.tick):controls.consume();
          const direction=savedState?{x:input.x,y:input.y}:screenToWorldInput(input.x,input.y);
          step(state,{...input,...direction},dt,renderer.moveActors);
          run.observeSimulation(1);
        });
        if(result.droppedMs>.01)run.observeSimulation(0,result.droppedMs);
        if(savedState&&!run.active){finishBenchmark();return;}
        for(const e of state.events)if(e.id>lastAudioId){lastAudioId=e.id;if(['attack','hit','skill','dodge','result'].includes(e.type))sound.play(e.type==='result'&&state.result?.kind==='victory'?'victory':e.targetId==='player'?'hurt':e.type);}
        updateUi();
      }catch(e){fail(e instanceof Error?e.message:String(e));}
    },
    onRender:(time:number)=>{const before=run.status;const done=run.observeRender(time);
      if(before==='warmup'&&run.status==='running')benchmarkEnvironment={...environment(),phase:'measurement-start',actualActors:state.enemies.length+1,simulationTick:state.tick};
      if(done&&savedState)queueMicrotask(()=>finishBenchmark());},
    onReady:()=>{ready=true;readyMs=performance.now();button('start').disabled=false;button('start').textContent='Начать исследование';element('loading-status').textContent='Долина готова';syncPause();updateUi(true);},
    onContextLost:()=>{run.invalidate('webgl-context-lost');fail('Графический контекст потерян. Перезапустите испытание.');},
    onError:(error:Error)=>fail(error.message),
    onViewportChange:(viewport:{width:number;height:number;zoom:number})=>{const key=JSON.stringify(viewport);if(lastViewportKey&&key!==lastViewportKey)run.invalidate('renderer-viewport-changed');lastViewportKey=key;}
  });
}catch(e){fail(e instanceof Error?e.message:String(e));}
Object.defineProperty(window,'restoreFixture',{value:Object.freeze({
  snapshot:()=>structuredClone({ready,started,background,failed,modal:modalKind,phase:state.phase,tick:state.tick,player:state.player,enemies:state.enemies,
    effects:state.effects,events:state.events,content:state.content,restoredIds:state.restoredIds,rewardedIds:state.rewardedIds,rewardCount:state.rewardCount,
    returnPoint:state.returnPoint,result:state.result,view:getView(state),movementMode:state.movementMode,movementCalls:state.movementCalls,
    fps,input:controls.diagnostics(),renderer:renderer?.diagnostics(),audio:sound.diagnostics(),benchmark:run.status,errors,build:__BUILD_INFO__}),
  report:()=>structuredClone(report())
}),writable:false,configurable:false});
window.addEventListener('unload',()=>{disposed=true;cancelAnimationFrame(rafId);controls.destroy();sound.destroy();renderer?.destroy();},{once:true});
