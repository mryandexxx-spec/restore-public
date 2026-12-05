import './style.css';
import {createState,createBenchmarkState,benchmarkInput,command,step,getView,type GameState,type Command} from './core.js';
import {FixedClock} from './clock.js';
import {createRenderer,screenToWorldInput} from './renderer.js';
import {Controls} from './input.js';
import {SoundPort} from './audio.js';
import {PerformanceRun} from './performance.js';
import {openPersistence,checkpointFromState,stateFromSave,applySaveProgress,elapsedSince,PersistenceError} from './persistence.js';
import {createMockCommerce} from './mock-commerce.js';
import {createPwa,PWA_BUILD_ID} from './pwa.js';

const element=<T extends HTMLElement=HTMLElement>(id:string)=>{const value=document.getElementById(id);if(!value)throw new Error('Missing element '+id);return value as T;};
const button=(id:string)=>element<HTMLButtonElement>(id);
const escape=(s:unknown)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
let state=createState(),ready=false,renderReady=false,storageReady=false,started=false,background=false,failed=false,modalKind='',fps:30|60=60;
type Store=Awaited<ReturnType<typeof openPersistence>>;
type Save=Awaited<ReturnType<Store['load']>>;
type StorageAction=Parameters<Store['execute']>[0]['action'];
type CommitResult=Awaited<ReturnType<Store['execute']>>;
let storage:Store|null=null,durable:Save|null=null,pwa:ReturnType<typeof createPwa>|null=null;
let commerce:ReturnType<typeof createMockCommerce>|null=null;
let storageBusy=false,storageIssue='',storageCode='',updateToken='',buildBlocked=false,soundPreference=true;
let lastElapsed:ReturnType<typeof elapsedSince>|null=null,lastHiddenAt=0,lastMockOperation:string|null=null;
let currentControl:Awaited<ReturnType<Store['readControl']>>|null=null;
interface PendingWrite{run:()=>Promise<CommitResult>;accept?:(result:CommitResult)=>void;next?:GameState;}
let pendingWrite:PendingWrite|null=null;
let controlEpoch=0,storageFeedback='';
let renderer:ReturnType<typeof createRenderer>;
let savedState:GameState|null=null,lastAudioId=0,lastUi=0,lastMessage='',messageExpires=0,readyMs=0,errors=0;
let rafId=0,disposed=false,benchmarkEnding=false,lastViewportKey='';
let benchmarkEnvironment:Record<string,unknown>|null=null;
let benchmarkRequest:Record<string,unknown>|null=null;
const clock=new FixedClock({hz:60,maxSteps:5}),run=new PerformanceRun(),sound=new SoundPort();
const canControl=()=>ready&&started&&!background&&!modalKind&&!failed&&!savedState&&!storageBusy&&!storageIssue&&!updateToken&&!buildBlocked;
const controls=new Controls(element('joystick'),element('joystick-thumb'),canControl);
for(const id of ['ability1','ability2','dodge'] as const)controls.bindAction(button(id),id);
function isPaused(){return !started||background||!!modalKind||failed||storageBusy||!!storageIssue||!!updateToken||buildBlocked;}
function resetInput(){controls.clear();clock.reset();}
function blockBackdrop(blocked:boolean){
  for(const node of [element('game'),element('game-controls'),document.querySelector<HTMLElement>('.topbar')!])node.inert=blocked;
}
blockBackdrop(true);
function syncPause(){
  resetInput();
  blockBackdrop(!started||!!modalKind||failed||storageBusy||!!storageIssue||!!updateToken||buildBlocked);
  element('modal-content').inert=storageBusy||!!updateToken||buildBlocked;
  if(!renderer||!renderReady)return;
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
  paintPlatform();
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
function refreshReady(){
  ready=renderReady&&storageReady&&!storageIssue&&!buildBlocked;
  if(ready&&!readyMs)readyMs=performance.now();
  button('start').disabled=!ready;
  button('start').textContent=ready?(durable&&durable.revision>0?'Продолжить исследование':'Начать исследование'):'Подготавливаем…';
  element('loading-status').textContent=storageIssue?'Не удалось открыть сохранение':buildBlocked?'Подготавливаем обновление':ready?'Долина и сохранение готовы':'Подготавливаем долину и сохранение';
}
function storageFailure(error:unknown,code?:string){
  storageCode=code??(error instanceof PersistenceError?error.code:'storage');
  const messages:Record<string,string>={
    blocked:'Сохранение открыто старой версией в другом окне. Закройте то окно; загрузка продолжится автоматически.',
    conflict:'Прогресс изменился в другом окне. Откройте актуальное сохранение, чтобы продолжить.',
    'stale-build':'В другом окне уже открыта новая версия. Перезагрузите игру.',
    'update-pending':'Обновление подготовлено в другом окне. Завершите его или перезапустите игру.',
    'future-schema':'Это сохранение создано более новой версией. Обновите игру; сохранение оставлено без изменений.',
    corrupt:'Не удалось прочитать сохранение. Оно оставлено без изменений.',
    'content-mismatch':'Сохранение не соответствует загруженному содержимому. Обновите игру; данные сохранены.',
    closed:'Хранилище закрыто для обновления. Перезапустите игру.',
  };
  storageIssue=messages[storageCode]??'Не удалось завершить запись. Можно повторить попытку; игра приостановлена, чтобы не потерять прогресс.';
  element('save-error-message').textContent=storageIssue;
  button('retry-save').hidden=!pendingWrite||['conflict','stale-build','update-pending','future-schema','corrupt','content-mismatch','closed'].includes(storageCode);
  element('save-error').hidden=false;refreshReady();syncPause();updateUi(true);
}
function applySettings(){
  if(!durable)return;
  if(fps!==durable.settings.fps){fps=durable.settings.fps;renderer?.setFps(fps);clock.reset();}
  soundPreference=durable.settings.sound;
}
async function finishWrite(pending:PendingWrite){
  if(storageBusy||disposed)return false;
  storageBusy=true;pendingWrite=pending;syncPause();updateUi(true);
  try{
    const result=await pending.run();
    if(disposed){pendingWrite=null;return false;}
    const previousRevision=durable?.revision;
    durable=result.save;
    if(result.duplicate&&(pending.next||result.save.revision!==previousRevision))state=stateFromSave(durable);
    else if(pending.next)state=pending.next;
    applySaveProgress(state,durable);applySettings();
    storageIssue='';storageCode='';pendingWrite=null;
    element('save-error').hidden=true;
    storageBusy=false;
    pending.accept?.(result);
    lastAudioId=Math.min(lastAudioId,state.eventSerial);
    return true;
  }catch(error){if(!disposed)storageFailure(error);return false;}
  finally{storageBusy=false;if(!disposed){refreshReady();syncPause();updateUi(true);}}
}
async function write(action:StorageAction,next?:GameState,accept?:(result:CommitResult)=>void,preparing=false){
  if(!storage||!durable||storageBusy||pendingWrite||failed||(!preparing&&(!!updateToken||buildBlocked)))return false;
  const store=storage,request={id:crypto.randomUUID(),expectedRevision:durable.revision,action};
  return finishWrite({run:()=>store.execute(request),next,accept});
}
async function dispatch(c:Command){
  if(!ready||!started||background||failed||savedState||storageBusy||storageIssue||updateToken||buildBlocked)return false;
  const next=structuredClone(state);
  if(!command(next,c))return false;
  return write({type:'checkpoint',checkpoint:checkpointFromState(next)},next);
}
async function saveResult(next:GameState){
  state=structuredClone(next);
  if(durable)applySaveProgress(state,durable);
  state.phase='arena';state.result=null;state.message='Сохраняем результат…';
  const action:StorageAction=next.result?.kind==='victory'
    ?{type:'victory',encounterId:next.result.encounterId,checkpoint:checkpointFromState(next)}
    :{type:'checkpoint',checkpoint:checkpointFromState(next)};
  await write(action,next);
}
async function checkpoint(preparing=false){
  if(!durable||state.phase!=='world'||savedState||storageBusy||pendingWrite||failed||storageIssue)return false;
  const point=checkpointFromState(state);
  if(JSON.stringify(point)===JSON.stringify(durable.checkpoint))return true;
  return write({type:'checkpoint',checkpoint:point},undefined,undefined,preparing);
}
async function prepareUpdate(token:string){
  if(!renderReady||!storageReady||failed||storageBusy||pendingWrite||storageIssue||savedState||state.phase!=='world'||(updateToken&&updateToken!==token))return false;
  updateToken=token;syncPause();updateUi(true);
  const control=storage?await storage.readControl():null;
  const clean=!!durable&&JSON.stringify(checkpointFromState(state))===JSON.stringify(durable.checkpoint);
  const saved=control?.barrier?control.barrier.token===token&&clean:await checkpoint(true);
  if(!saved){updateToken='';syncPause();return false;}
  return true;
}
function releaseUpdate(token:string){if(updateToken===token){updateToken='';syncPause();updateUi(true);}}
function closeModal(){
  if(storageBusy||pendingWrite||updateToken)return;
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
  button('enter-arena').onclick=async()=>{if(await dispatch({type:'enter'})){closeModal();sound.play('hit');}};
  button('decline-arena').onclick=async()=>{if(await dispatch({type:'decline'}))closeModal();};
}
function platformLabel(){
  const p=pwa?.snapshot();
  if(p?.status==='updating')return 'Подготавливаем обновление…';
  if(p?.waitingBuildId)return 'Новая версия готова. Установите её после возвращения в долину.';
  if(p?.status==='blocked'||buildBlocked)return 'Для продолжения нужно завершить обновление.';
  if(p?.status==='unsupported')return 'Этот браузер не подтвердил работу офлайн.';
  if(p?.status==='error')return 'Не удалось подготовить офлайн-режим. Проверьте соединение и повторите.';
  return p?.offlineReady?'Игра готова к повторному запуску без сети.':'Подготавливаем игру для работы без сети…';
}
function paintPlatform(){
  const status=document.getElementById('pwa-status');if(status)status.textContent=platformLabel();
  const apply=document.getElementById('pwa-apply') as HTMLButtonElement|null;
  if(apply)apply.disabled=!pwa?.snapshot().waitingBuildId||state.phase!=='world'||storageBusy||!!pendingWrite||!!savedState||!!updateToken||!!storageIssue;
  button('update-recovery').hidden=!buildBlocked&&!pwa?.snapshot().waitingBuildId;
  button('update-recovery').textContent=pwa?.snapshot().waitingBuildId?'Завершить обновление':'Проверить обновление';
  const recovery=started&&((!!updateToken&&pwa?.snapshot().status==='blocked')||(buildBlocked&&!updateToken));
  element('update-hold').hidden=!recovery;
  button('continue-update').textContent=pwa?.snapshot().waitingBuildId?'Завершить обновление':'Перезапустить';
  element('save-status').textContent=storageBusy?'Сохранение…':storageIssue?'Запись приостановлена':updateToken||buildBlocked?'Обновление…':storageReady?'Сохранено':'';
}
async function syncPlatform(){
  if(!storage)return;const epoch=++controlEpoch;
  try{
    const control=await storage.readControl();
    if(epoch!==controlEpoch||disposed)return;
    currentControl=control;const blocked=control.activeBuildId!==PWA_BUILD_ID||!!control.barrier;
    const changed=blocked!==buildBlocked;buildBlocked=blocked;
    if(changed&&blocked&&savedState){run.invalidate('platform-update');finishBenchmark(false);}
    refreshReady();if(changed)syncPause();paintPlatform();
  }catch(error){if(!disposed)storageFailure(error);}
}
async function changeSettings(nextFps:30|60,nextSound:boolean){
  if(await write({type:'settings',settings:{fps:nextFps,sound:nextSound}})){
    if(modalKind==='options')optionsPanel();
  }else if(sound.diagnostics().enabled!==soundPreference)void sound.setEnabled(soundPreference);
}
function optionsPanel(){
  const v=getView(state),audio=sound.diagnostics();
  openModal('options','Настройки',
    '<div class="option-group"><div class="option-label">Частота кадров — целевой режим</div><div class="button-row">'+
    '<button id="fps-60" class="'+(fps===60?'selected':'')+'">Плавный · 60</button><button id="fps-30" class="'+(fps===30?'selected':'')+'">Экономный · 30</button></div></div>'+
    '<button id="sound-toggle" class="wide">Звук: '+(soundPreference?'включён':'выключен')+'</button>'+
    '<div class="option-group"><div class="option-label">Оружие · меняется вне боя</div><div class="button-row">'+state.content.weapons.map(w=>'<button data-weapon="'+escape(w.id)+'" '+(!v.canEquip?'disabled ':'')+'class="'+(w.id===v.weapon.id?'selected':'')+'">'+escape(w.name)+'</button>').join('')+'</div></div>'+
    '<hr><button id="storage-open" class="wide">Сохранение и тестовые операции</button>'+
    '<p id="pwa-status" class="muted" role="status">'+escape(platformLabel())+'</p>'+
    '<div class="button-row"><button id="pwa-check">Проверить обновление</button><button id="pwa-apply">Установить обновление</button></div>'+
    '<hr><button id="report-open" class="wide">Проверка производительности</button>'+
    (v.canRetreat?'<button id="retreat" class="wide">Отступить с арены</button>':'')+
    '<button id="reset-session" class="wide">Начать испытание заново</button>'+
    '<p class="muted">Управление: джойстик и кнопки. На клавиатуре: WASD / стрелки, 1, 2, пробел; Q — герой. Установка на iPhone: меню «Поделиться» Safari → «На экран Домой».</p>'+
    '<small>Сборка '+escape((__BUILD_INFO__.sourceSha??'development').slice(0,12))+' · звук '+escape(audio.status)+'</small>');
  for(const target of [60,30] as const)button('fps-'+target).onclick=()=>{void changeSettings(target,soundPreference);};
  button('sound-toggle').onclick=()=>{const enabled=!soundPreference;void sound.setEnabled(enabled);void changeSettings(fps,enabled);};
  for(const b of element('modal-content').querySelectorAll<HTMLButtonElement>('[data-weapon]'))b.onclick=async()=>{if(await dispatch({type:'equip',id:b.dataset.weapon}))optionsPanel();};
  button('report-open').onclick=()=>reportPanel();
  button('storage-open').onclick=()=>storagePanel();
  button('pwa-check').onclick=()=>{void pwa?.check();};
  button('pwa-apply').onclick=()=>{void pwa?.apply();};
  const retreat=document.getElementById('retreat');if(retreat)retreat.onclick=async()=>{if(await dispatch({type:'retreat'}))closeModal();};
  button('reset-session').onclick=()=>{
    openModal('reset','Начать заново?','<p>Сохранённое восстановление долины, настройки и тестовые операции этого испытания будут сброшены.</p><button id="confirm-reset" class="primary-action wide">Начать заново</button>');
    button('confirm-reset').onclick=async()=>{
      if(await write({type:'reset'},undefined,()=>{state=stateFromSave(durable!);lastAudioId=0;lastMessage='';lastMockOperation=null;storageFeedback='';}))closeModal();
    };
  };
  paintPlatform();
}
function storagePanel(){
  if(!durable)return;
  const reservation=Object.entries(durable.reservations).find(([,r])=>r.status==='reserved');
  const available=state.phase==='world'&&!storageBusy&&!updateToken&&!buildBlocked&&!storageIssue;
  openModal('storage','Сохранение и тестовые операции',
    '<p>Восстановленные места, награды, выбранный герой, оружие и настройки сохраняются в этом браузере. Незавершённый бой после перезапуска возвращает отряд к точке входа.</p>'+
    '<dl><dt>Первые награды</dt><dd id="saved-rewards">'+durable.rewardCount+'</dd><dt>Тестовые единицы</dt><dd id="test-balance">'+(durable.balances['test-credits']??0)+'</dd><dt>Резерв</dt><dd>'+ (reservation?reservation[1].amount:'нет')+'</dd></dl>'+
    '<p class="muted">Следующие кнопки проверяют запись операций. Это заглушки: реальные деньги не списываются, игровые товары не продаются.</p>'+
    '<button id="reserve-demo" class="wide" '+(!available||!!reservation?'disabled':'')+'>Зарезервировать 3 тестовые единицы</button>'+
    '<div class="button-row"><button id="commit-demo" '+(!available||!reservation?'disabled':'')+'>Подтвердить резерв</button><button id="refund-demo" '+(!available||!reservation?'disabled':'')+'>Вернуть резерв</button></div>'+
    '<button id="mock-buy" class="wide" '+(!available?'disabled':'')+'>Тестовое пополнение +7</button>'+
    '<button id="mock-replay" class="wide" '+(!available||!lastMockOperation?'disabled':'')+'>Повторить ту же операцию</button>'+
    '<p id="storage-action" class="muted" role="status">'+escape(storageFeedback)+'</p>'+
    '<p class="muted">Значимые действия записываются сразу. Кэш игры позволяет запуск без сети после подготовки; очистка данных браузера удалит и сохранение. Бой и награды за время отсутствия не начисляются.</p>');
  button('reserve-demo').onclick=async()=>{
    if(await write({type:'reserve',reservationId:crypto.randomUUID(),resourceId:'test-credits',amount:3})){storageFeedback='Резерв сохранён.';storagePanel();}
  };
  for(const [id,outcome] of [['commit-demo','commit'],['refund-demo','refund']] as const)button(id).onclick=async()=>{
    if(reservation&&await write({type:'settle',reservationId:reservation[0],outcome})){storageFeedback=outcome==='refund'?'Резерв возвращён один раз.':'Списание подтверждено.';storagePanel();}
  };
  button('mock-buy').onclick=()=>{void mockPurchase(false);};
  button('mock-replay').onclick=()=>{void mockPurchase(true);};
}
async function mockPurchase(replay:boolean){
  if(!commerce||!durable||storageBusy||pendingWrite||state.phase!=='world'||updateToken||buildBlocked||storageIssue)return;
  const id=replay?lastMockOperation:crypto.randomUUID();if(!id)return;
  const port=commerce,request={operationId:id,expectedRevision:durable.revision,offerId:'test-supply' as const};
  const committed=await finishWrite({run:()=>port.purchase(request)});
  if(committed){lastMockOperation=id;storageFeedback=replay?'Повтор распознан: баланс не увеличен второй раз.':'Тестовое пополнение сохранено.';if(modalKind==='storage')storagePanel();}
}
function environment(){
  return {userAgent:navigator.userAgent,displayMode:matchMedia('(display-mode:standalone)').matches?'standalone':'browser',
    viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},visibility:document.visibilityState,
    orientation:innerWidth>innerHeight?'landscape':'portrait',audio:sound.diagnostics(),renderer:renderer?.diagnostics(),
    navigationToReadyMs:readyMs,persistence:storageSnapshot(),pwa:pwa?.snapshot()??null,clock:{totalSteps:clock.totalSteps,totalDroppedMs:clock.totalDroppedMs}};
}
function report(){
  return {schema:2,fixture:'PWA-C1',build:__BUILD_INFO__,performance:run.report(),workload:benchmarkRequest,measurementEnvironment:benchmarkEnvironment,
    currentEnvironment:environment(),errors,scope:{persistence:'IndexedDB local checkpoint and receipts',offline:'cached qualification fixture only; first online preparation required',commerce:'qualification mocks; no payment network',physicalDevice:'not inferred from browser tests'}};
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
  if(storageBusy||pendingWrite||storageIssue||updateToken||buildBlocked)return;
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
button('start').onclick=()=>{if(!ready||failed||buildBlocked||updateToken)return;started=true;element('start-screen').hidden=true;blockBackdrop(false);void sound.setEnabled(soundPreference);syncPause();updateUi(true);};
button('options').onclick=()=>{if(canControl())optionsPanel();};
button('modal-close').onclick=()=>closeModal();
button('interact').onclick=async()=>{if(!canControl())return;const v=getView(state);if(v.canScout){if(await dispatch({type:'scout'}))scoutPanel();}else if(v.canEnter)scoutPanel();else if(v.canReturn)await dispatch({type:'return'});};
button('swap').onclick=()=>{if(canControl())void dispatch({type:'swap'});};
button('bench-stop').onclick=()=>finishBenchmark();
button('reload').onclick=()=>location.reload();
button('retry-save').onclick=()=>{if(pendingWrite&&!storageBusy)void finishWrite(pendingWrite);};
button('reload-save').onclick=()=>location.reload();
async function recoverUpdate(){await pwa?.check();if(pwa?.snapshot().waitingBuildId)await pwa.apply();else location.reload();}
button('update-recovery').onclick=()=>{void recoverUpdate();};
button('continue-update').onclick=()=>{void recoverUpdate();};
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&modalKind)closeModal();if(e.key.toLowerCase()==='q'&&!e.repeat&&canControl())void dispatch({type:'swap'});});
document.addEventListener('contextmenu',e=>{if(!(e.target instanceof HTMLTextAreaElement))e.preventDefault();});
function suspend(reason:string){
  background=true;lastHiddenAt=Date.now();controls.clear();clock.reset();run.invalidate(reason);const wasBenchmark=!!savedState;if(savedState)finishBenchmark(false);syncPause();
  if(!wasBenchmark&&started&&!storageIssue&&!updateToken&&!buildBlocked)void checkpoint();
}
function resume(){if(document.hidden)return;background=false;if(lastHiddenAt){lastElapsed=elapsedSince(lastHiddenAt);lastHiddenAt=0;}syncPause();updateUi(true);}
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
        const beforeResult=state.result;
        const result=clock.advance(time,dt=>{
          const input=savedState?benchmarkInput(state,state.tick):controls.consume();
          const direction=savedState?{x:input.x,y:input.y}:screenToWorldInput(input.x,input.y);
          step(state,{...input,...direction},dt,renderer.moveActors);
          run.observeSimulation(1);
        });
        if(result.droppedMs>.01)run.observeSimulation(0,result.droppedMs);
        if(!savedState&&!beforeResult&&state.result){void saveResult(state);return;}
        if(savedState&&!run.active){finishBenchmark();return;}
        for(const e of state.events)if(e.id>lastAudioId){lastAudioId=e.id;if(['attack','hit','skill','dodge','result'].includes(e.type))sound.play(e.type==='result'&&state.result?.kind==='victory'?'victory':e.targetId==='player'?'hurt':e.type);}
        updateUi();
      }catch(e){fail(e instanceof Error?e.message:String(e));}
    },
    onRender:(time:number)=>{const before=run.status;const done=run.observeRender(time);
      if(before==='warmup'&&run.status==='running')benchmarkEnvironment={...environment(),phase:'measurement-start',actualActors:state.enemies.length+1,simulationTick:state.tick};
      if(done&&savedState)queueMicrotask(()=>finishBenchmark());},
    onReady:()=>{renderReady=true;refreshReady();syncPause();updateUi(true);},
    onContextLost:()=>{run.invalidate('webgl-context-lost');fail('Графический контекст потерян. Перезапустите испытание.');},
    onError:(error:Error)=>fail(error.message),
    onViewportChange:(viewport:{width:number;height:number;zoom:number})=>{const key=JSON.stringify(viewport);if(lastViewportKey&&key!==lastViewportKey)run.invalidate('renderer-viewport-changed');lastViewportKey=key;}
  });
}catch(e){fail(e instanceof Error?e.message:String(e));}
Object.defineProperty(window,'restoreFixture',{value:Object.freeze({
  snapshot:()=>structuredClone({ready,started,background,failed,modal:modalKind,phase:state.phase,tick:state.tick,player:state.player,enemies:state.enemies,
    effects:state.effects,events:state.events,content:state.content,restoredIds:state.restoredIds,rewardedIds:state.rewardedIds,rewardCount:state.rewardCount,
    returnPoint:state.returnPoint,result:state.result,view:getView(state),movementMode:state.movementMode,movementCalls:state.movementCalls,
    fps,storage:storageSnapshot(),pwa:pwa?.snapshot()??null,input:controls.diagnostics(),renderer:renderer?.diagnostics(),audio:sound.diagnostics(),benchmark:run.status,errors,build:__BUILD_INFO__}),
  report:()=>structuredClone(report())
}),writable:false,configurable:false});
// A persisted pagehide belongs to the back/forward cache and must keep its instance resumable.
window.addEventListener('pagehide',event=>{
  if(event.persisted||disposed)return;
  disposed=true;pwa?.dispose();storage?.close();cancelAnimationFrame(rafId);controls.destroy();sound.destroy();renderer?.destroy();
});

function storageSnapshot(){
  return {status:storageIssue?'error':buildBlocked||updateToken?'blocked':storageBusy?'saving':storageReady?'ready':'loading',
    busy:storageBusy,revision:durable?.revision??null,save:durable,error:storageCode||null,elapsed:lastElapsed,control:currentControl};
}
async function initializeStorage(){
  try{
    storage=await openPersistence({buildId:PWA_BUILD_ID,allowMockCommerce:true,
      onBlocked:()=>storageFailure(new Error('Storage upgrade blocked'),'blocked'),
      onVersionChange:()=>{storageIssue='Хранилище обновляется в другом окне. Перезапустите игру.';storageCode='closed';element('save-error-message').textContent=storageIssue;button('retry-save').hidden=true;element('save-error').hidden=false;refreshReady();syncPause();}
    });
    if(disposed){storage.close();return;}
    durable=await storage.load();
    if(disposed){storage.close();return;}
    lastElapsed=elapsedSince(durable.savedAt);
    storageIssue='';storageCode='';element('save-error').hidden=true;
    state=stateFromSave(durable);lastAudioId=0;lastMessage='';storageReady=true;applySettings();
    currentControl=await storage.readControl();buildBlocked=currentControl.activeBuildId!==PWA_BUILD_ID||!!currentControl.barrier;
    commerce=createMockCommerce(storage,'qualification');
    pwa=createPwa({onChange:()=>{void syncPlatform();},prepareUpdate,releaseUpdate,gate:storage});
    refreshReady();syncPause();updateUi(true);
    await pwa.start();await syncPlatform();
  }catch(error){if(!disposed)storageFailure(error);}
}
void initializeStorage();
