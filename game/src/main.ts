import {settingsMenu} from './settings-menu.js';
import {skillIcon} from './hero-symbols.js';
import {chapter} from './chapter.js';
import {heroMaxHp,readiness} from './stats.js';
import {conversation,storyPage} from './story-ui.js';
import {displayBattle} from './battle-display.js';
import {chapterGuide,worldDestination} from './map-navigation.js';
import {grayboxContent} from './graybox-content.js';
import {MapUI} from './map-ui.js';
import {WORLD_MAP} from './graybox-layout.js';
import './style.css';
import './ui-r5.css';
import './polish.css';
import './map-ui.css';
import './scout.css';
import {outingName,scoutReward,scoutTactic,battleWait,receiptText} from './scout.js';
import {pages} from './homecoming.js';
import {FieldTips} from './field-tips.js';
const tips=new FieldTips();
import { itemProfile, upgradeDetails } from './party.js';
import { CollectionUI, installUIFactory, icon, portrait, skillIcons, skillLabels, artURL, syncDialogFocus } from './ui-factory.js';
installUIFactory();
import { factoryContent, unifiedContent } from './factory-content.js';
import { DEFAULT_CONTENT, getDefinition } from './content.js';
import './combat-preview.css';
import { createState, applyProgress, command, getCheckpoint, getView, step, combatNote, skillPreview, getAbility, canAimSecond, type GameState } from './core.js';
import { CHAPTER_LEDGER,Q2_LEDGER, ProgressionError, applyAction, canonical, getUpgradeQuote, toProgressView, attemptQuote, type CommitResult, type Operation, type SaveAction, type SaveSnapshot } from './progression.js';
import { openPersistence, type GameStore } from './persistence.js';
import {captureBattle,restoreBattle} from './battle-resume.js';
import { createMockCommerce } from './mock-commerce.js';
import type { CommercePort } from './commerce.js';
import { preparePlatform, proveActiveBuild, PlatformError, type PlatformHandle } from './pwa.js';
import { FixedClock } from './clock.js';
import { SoundPort } from './audio.js';
import { CombatCues } from './combat-cues.js';
import { Controls } from './input.js';
import { createRenderer, type RendererHandle } from './renderer.js';

const factoryMode = new URLSearchParams(location.search).get('combat') === 'factory';
import { heroLab } from './factory-content.js';
const labMode = new URLSearchParams(location.search).get('combat') === 'hero-lab';
const ordinary = grayboxContent(factoryMode ? factoryContent(DEFAULT_CONTENT) : unifiedContent(DEFAULT_CONTENT));
import {creatureData} from './creature-data.js';
import { bestiaryData } from './bestiary-data.js';
import { eliteLabels } from './elite.js';
import { bestiaryRegion } from './bestiary-region.js';
const regionMode=new URLSearchParams(location.search).get('combat')==='bestiary-lab';
import { bestiaryTrial,trials } from './bestiary.js';
const trialParam=new URLSearchParams(location.search).get('bestiary');
const trial=labMode&&trialParam&&Object.hasOwn(trials,trialParam)?trialParam:null;
import { chapterArenas } from './chapter-arenas.js';
import {chapterAdventure,THICKET,SOURCE,CACHE} from './thicket.js';
import {combatOpening} from './rhythm.js';
import {scenes,storyLine} from './story.js';
import {equipmentContent} from './equipment.js';
import {pending as unclaimed} from './growth.js';
import {ActorPreviews} from './ui-actors.js';
import {model} from './ui-controls.js';
const newArrival=new ActorPreviews();
import {readyAdvice} from './scout.js';
import {awardQuote} from './rewards.js';
import {summary} from './resolution.js';
const ledger=regionMode||trial||labMode||factoryMode?Q2_LEDGER:CHAPTER_LEDGER;
const gameContent = regionMode?chapterAdventure(chapterArenas(bestiaryRegion(heroLab(ordinary)))):trial?bestiaryTrial(heroLab(ordinary),trial):labMode ? heroLab(ordinary) : factoryMode ? ordinary : equipmentContent(chapter(ordinary));

const element = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id); if (!found) throw new Error('Missing UI element: ' + id); return found as T;
};
const button = (id: string) => element<HTMLButtonElement>(id);
const text = (id: string, value: string) => { const node = element(id); if (node.textContent !== value) node.textContent = value; };
const show = (id: string, visible: boolean) => { element(id).hidden = !visible; };
// Report this running bundle, including offline/error startup; a network release
// may already be newer and must never relabel the old executing application.
const buildShort = /^[a-f0-9]{40}$/.test(__BUILD_INFO__.sourceSha) ? __BUILD_INFO__.sourceSha.slice(0, 7) : 'dev';
text('release-label', 'v' + __BUILD_INFO__.appVersion + ' · ' + buildShort);
const preferences=settingsMenu(element('settings-panel'));
text('source-id',__BUILD_INFO__.sourceSha);
text('build-label', 'Версия ' + __BUILD_INFO__.appVersion + ' · сборка ' + buildShort);
element('release-label').title = 'Версия ' + __BUILD_INFO__.appVersion + ' · сборка ' + __BUILD_INFO__.sourceSha;
import {availableActivities} from './activities.js';
import {renderGuide} from './guide-ui.js';
element('creature-samples').hidden=!(regionMode||factoryMode||labMode);
const id = () => 'op-' + crypto.randomUUID();
const runId='run-'+crypto.randomUUID();

const clock = new FixedClock(), sound = new SoundPort(new URLSearchParams(location.search).get('sensory') === 'before'), combatCues = new CombatCues();
type Modal = 'receipt' | 'practice' | 'collection' | 'workshop' | 'settings' | 'map' | 'guide' | 'story' | null;
type Pending = { operation: Operation; after(result: CommitResult): void; purchase: boolean };
let state: GameState | null = null, save: SaveSnapshot | null = null, store: GameStore | null = null;
let renderer: RendererHandle | null = null, platform: PlatformHandle | null = null, commerce: CommercePort | null = null;
let ready = false, disposed = false, saving = false, userPaused = false, modal: Modal = null;
let preparingEncounter=false;
const receipts=new WeakMap<import('./core.js').Result,string>();
let pending: Pending | null = null, error: { code: string; message: string } | null = null;
let queuedHeroId: string | null = null;
let queuedScoutAction: 'scout' | 'decline' | null = null;
let queuedEncounterId: string | null = null;
let queuedModalClose: Exclude<Modal,null> | null = null;
let lastCommit: { id: string; outcome: string; duplicate: boolean } | null = null;
let lastUI = 0, upgradeSignature = '', squadSignature = '';
let returnReceipt=false;
let modalCaller: HTMLElement | null = null;
const collectionUI = new CollectionUI(element('collection-body'), element('collection-footer'), element('collection-title'), {
  act(action) { if (state && getView(state).canEquip && canAct()) perform(action,committed=>{applyCommitted(committed);collectionUI.ack(action)}); },
  returnToCaller(){openModal(returnReceipt?'receipt':null)},active: swap, close: () => openModal(null), changed: updateUI
});
let startupNotice = '';
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let committedCue: string | null = null;
let resultRevealAt = 0, updateHold = false;
let commitTask:Promise<void> = Promise.resolve();

function backgroundCheckpoint(): boolean { return saving && pending?.operation.action.type === 'checkpoint' && state?.phase === 'world'; }
function backgroundBattle():boolean{return saving&&pending?.operation.action.type==='checkpoint-battle'&&state?.phase==='arena';}
// As with a terminal hit, freeze the result immediately. Only finishEncounter
// after the in-progress checkpoint returns its durable revision.
function canRetreat(){return state?.phase==='arena'&&inputEnabled()&&(canAct()||backgroundBattle())}
function canReadMap():boolean{return ready&&!updateHold&&!error&&!disposed&&(canAct()||backgroundCheckpoint()||backgroundBattle());}
function paused(): boolean { return updateHold || userPaused || !!modal || document.hidden || !ready || !!error || (saving && !backgroundCheckpoint()&&!backgroundBattle()) || disposed; }
function inputEnabled(): boolean { return !paused() && !!state && (state.phase === 'world' || state.phase === 'arena'); }
const controls = new Controls(element('joystick'), element('thumb'), inputEnabled, (skill,direction,fraction) => {
  if(!state)return;if(skill&&direction)command(state,{type:'aim',skill,direction,fraction});else command(state,{type:'cancel-aim'});
},()=>!!state&&canAimSecond(state));
controls.bindAction(button('ability1'), 'ability1'); controls.bindAction(button('ability2'), 'ability2'); controls.bindAction(button('ultimate'), 'ultimate'); controls.bindAction(button('dodge'), 'dodge');

function notice(message: string): void {
  // A slow world restore must not consume the notice behind the loading screen.
  if (!ready) { startupNotice = message; return; }
  if (noticeTimer) clearTimeout(noticeTimer); text('notice', message); noticeTimer = setTimeout(() => text('notice', ''), 6500);
}
function resetInputs(): void { controls.clear(); clock.reset(); if(state)combatCues.reset(state); }
function syncAudio(): void {
  if (!save?.settings.sound) { void sound.setEnabled(false); return; }
  if (paused()) sound.pause(); else sound.resume();
}
function canQueueModalClose(): boolean { return ready&&!updateHold&&!error&&!disposed&&saving&&pending?.operation.action.type==='checkpoint'&&!!modal&&!!state&&['world','scout'].includes(state.phase); }
function openModal(next: Modal): void {
  if(next===null&&canQueueModalClose()){queuedModalClose=modal;return;}
  const readingMap=(next==='map'||next===null&&modal==='map')&&canReadMap();
  if (!ready || saving&&!readingMap || error) return;
  queuedModalClose=null;
  if(!next)returnReceipt=false;
  if (next && !modal) modalCaller = document.activeElement as HTMLElement;
  modal = next; resetInputs(); syncAudio(); if (!paused() && save?.settings.sound) void sound.setEnabled(true);
  upgradeSignature = ''; updateUI();
  if (!next) modalCaller?.focus({preventScroll:true});
}
function errorText(cause: unknown): { code: string; message: string; detail: string } {
  if (cause instanceof PlatformError) return { code: cause.code, message: cause.message, detail: cause.message };
  const code = cause instanceof ProgressionError || cause instanceof PlatformError ? cause.code : 'runtime';
  const messages: Record<string, string> = {
    conflict: 'Прогресс изменился в другом окне. Загрузите последнее подтверждённое сохранение.',
    session: 'Эта встреча уже завершена или прервана в другом окне. Загрузите подтверждённый прогресс.',
    'stale-build': 'Сохранение уже открыла другая версия игры. Закройте все окна RESTORE и откройте игру снова.',
    'build-mismatch': 'Обновление ещё не завершено. Закройте все окна RESTORE и откройте игру снова.',
    storage: 'Не удалось подтвердить запись на устройстве. Игра приостановлена; попробуйте сохранить ещё раз.',
    closed: 'Соединение с сохранением закрыто. Откройте игру снова.',
    corrupt: 'Сохранение не удалось прочитать. Оно оставлено без изменений; автоматического сброса нет.',
    'future-schema': 'Для этого сохранения нужна более новая версия игры. Откройте её при доступном интернете.',
    'content-mismatch': 'Данные игры и сохранения не совпадают. Сохранение оставлено без изменений.',
    worker: 'Не удалось подготовить оболочку игры. Проверьте соединение и откройте её снова.',
    unavailable: 'Для этой версии нужен браузер с поддержкой сохранений и автономного запуска. Откройте ссылку в Safari.',
    runtime: 'Игра остановилась. Последнее подтверждённое сохранение осталось на устройстве. Откройте игру снова.'
  };
  return { code, message: messages[code] ?? (cause instanceof Error ? cause.message : 'Не удалось выполнить действие.'), detail: cause instanceof Error ? cause.message : String(cause) };
}
function fail(cause: unknown): void {
  queuedModalClose=null;
  const detail = errorText(cause); error = { code: detail.code, message: detail.message };
  resetInputs(); sound.pause(); show('loading', false);
  text('error-title', detail.code === 'storage' ? 'Сохранение не подтверждено' : 'Игра приостановлена');
  text('error-text', detail.message); text('error-detail', 'Код: ' + detail.code);
  show('retry', !!pending && detail.code === 'storage'); show('reconcile', !!store && (detail.code === 'conflict' || detail.code === 'session'));
  show('error-panel', true); updateUI();
}
function canAct(): boolean { return ready && !updateHold && !saving && !pending && !error && !disposed; }
function canQueueHero(): boolean { return ready && !updateHold && !error && !disposed && backgroundCheckpoint(); }
function canQueueScout(): boolean { return ready && !updateHold && !error && !disposed && saving && pending?.operation.action.type === 'checkpoint' && !!state && (state.phase === 'world' || state.phase === 'scout'); }
function applyCommitted(result: CommitResult): void {
  if (state && (state.phase === 'world' || state.phase === 'scout') && result.save.session) throw new ProgressionError('conflict', 'Another window started a battle before this acknowledgement');
  save = result.save; lastCommit = { id: result.receipt.id, outcome: result.receipt.outcome, duplicate: result.duplicate };
  if (state && !state.practice && state.phase !== 'arena') applyProgress(state, toProgressView(save));
}
async function executePending(): Promise<void> {
  if (!pending || saving || !store || !save || disposed) return;
  const current = pending, background = current.operation.action.type === 'checkpoint' && state?.phase === 'world'||current.operation.action.type==='checkpoint-battle';
  saving = true; error = null; show('error-panel', false);
  if (!background) { resetInputs(); if(current.operation.action.type!=='finish-encounter')sound.pause(); }
  updateUI();
  try {
    if (['equip', 'costume', 'squad','develop'].includes(current.operation.action.type)) {
      // Check the ordinary domain action, then prepare its images before any
      // durable mutation. An unavailable offline outfit leaves the old save intact.
      const projected = applyAction(save, current.operation.action, gameContent,ledger,false,Date.now()).save;
      try { await renderer!.prepareAssets(toProgressView(projected)); }
      catch {
        pending = null;
        notice('Не удалось загрузить этот образ. Подключитесь к интернету и попробуйте снова. Прежний выбор сохранён.');
        return;
      }
      if (disposed) return;
    }
    if(current.operation.action.type==='begin-encounter'){
      const encounter=getDefinition(gameContent.encounters,current.operation.action.encounterId);
      if(encounter.enemySpawns.some(spawn=>['wolf','bestiary','dragon'].includes(getDefinition(gameContent.enemies,spawn.enemyId).art??''))){
        // Validation and pack identity precede the durable entry, never the reverse.
        applyAction(save,current.operation.action,gameContent,ledger,false,Date.now());
        preparingEncounter=true;updateUI();
        try{await renderer!.prepareEncounter(encounter.id);}
        catch{
          if(pending===current){pending=null;notice('Не удалось подготовить противников. Повторите при доступной сети. Бой не начат.');}
          return;
        }
        finally{preparingEncounter=false;}
        if(disposed||pending!==current||userPaused||document.hidden||state?.phase!=='scout'||state.encounterId!==encounter.id){if(pending===current)pending=null;return;}
      }
    }
    const result = current.purchase
      ? await commerce!.purchase({ operationId: current.operation.id, expectedRevision: current.operation.expectedRevision, offerId: (current.operation.action as { offerId: string }).offerId })
      : await store.execute(current.operation);
    // ACK and every visible entitlement follow the completed state+receipt transaction.
    save = result.save; lastCommit = { id: result.receipt.id, outcome: result.receipt.outcome, duplicate: result.duplicate };
    pending = null;
    current.after(result);
  } catch (cause) {
    // The operation ID and payload survive a retry; a committed-but-unseen result is replay-safe.
    queuedHeroId = null;
    queuedScoutAction = null;
    queuedEncounterId = null;
    fail(cause);
  } finally {
    preparingEncounter=false;renderer?.releasePreparedAssets();renderer?.releaseEncounterPreparation();
    saving = false; if (!background) clock.reset(); syncAudio(); updateUI();
    // Keep a tap made during a background checkpoint. Submit it only after the
    // current ACK, through the ordinary guarded transaction with its new revision.
    const closingModal=queuedModalClose;queuedModalClose=null;
    if(closingModal&&closingModal===modal&&!error&&!disposed)openModal(null);
    const heroId = queuedHeroId; queuedHeroId = null;
    if (heroId && !error && !disposed && state?.phase === 'world') swap(heroId);
    const scoutAction=queuedScoutAction;queuedScoutAction=null;
    if(scoutAction&&!error&&!disposed)navigateScout(scoutAction);
    const encounterId=queuedEncounterId;queuedEncounterId=null;
    // Only the same still-open scout can consume a deliberately queued click.
    // begin-encounter uses the new ACKed revision; no reservation/save bypass.
    if(encounterId&&!error&&!disposed&&!userPaused&&!modal&&!document.hidden&&state?.phase==='scout'&&state.encounterId===encounterId)startEncounter();
  }
}
function perform(action: SaveAction, after: (result: CommitResult) => void = applyCommitted, purchase = false): void {
  if (!canAct() || !save) return;
  if(state?.practice&&action.type!=='settings')return;
  pending = { operation: { id: id(), expectedRevision: save.revision, action: structuredClone(action) }, after, purchase };
  commitTask = executePending();
}
function checkpointChanged(): boolean { return !!state && !!save && canonical(getCheckpoint(state)) !== canonical(save.checkpoint); }
function saveWorld(): void {
  if (!canAct() || !state || !save || !['world', 'scout'].includes(state.phase) || !checkpointChanged()) return;
  perform({ type: 'checkpoint', checkpoint: getCheckpoint(state) });
}
function saveBattle(force=false):void{
  if(state?.practice)return;
  if(!canAct()||state?.phase!=='arena'||!save?.session?.attempt)return;
  const previous=save.session.attempt.resume;
  const waveChanged=previous.waveIndex!==(state.waveIndex??null)||previous.waveArrival?.tick!==state.waveArrival?.tick;
  const pathChanged=previous.arenaId===THICKET&&(previous.visitedPlaces.length!==state.visitedPlaces?.length||
    previous.enemies.some((e,i)=>e.hp>0&&!state!.enemies[i]?.hp));
  if(!force&&!waveChanged&&!pathChanged&&state.tick-previous.tick<180)return;
  if(state.tick<=save.session.attempt.resume.tick)return;
  perform({type:'checkpoint-battle',sessionId:save.session.id,runId,resume:captureBattle(state)},result=>{
    if(result.save.session?.attempt?.runId!==runId)throw new ProgressionError('session','Attempt resumed in another window');
  });
}
const recipient=element<HTMLSelectElement>('recipient');
recipient.onchange=()=>updateUI();
function startEncounter(): void {
  if (state?.phase === 'scout' && state.encounterId && !userPaused && !modal && !document.hidden && canQueueScout()) { queuedEncounterId = state.encounterId; return; }
  if (!canAct() || !state || state.phase !== 'scout' || !state.encounterId || userPaused || modal || document.hidden) return;
  const sessionId = 'battle-' + crypto.randomUUID(), encounterId = state.encounterId;
  const encounter=getDefinition(gameContent.encounters,encounterId),attempt=encounter.tacticalRules==='reference-v1';
  const target=save?.growth&&encounter.activity?recipient.value:undefined;
  if(target!==undefined&&!save!.heroes[target])return;
  if(attempt&&attemptQuote(save!,ledger,Date.now())!.available<ledger.attempts!.cost){notice('Недостаточно энергии. Восстановление бесплатное.');return;}
  perform({ type: 'begin-encounter', sessionId, encounterId, checkpoint: getCheckpoint(state),...(target?{target}:{}),...(attempt?{runId}:{}) }, result => {
    if (!state || result.save.session?.id !== sessionId || result.save.session.encounterId !== encounterId) throw new ProgressionError('session', 'Encounter changed before entry acknowledgement');
    if(result.save.session.attempt)state=restoreBattle(gameContent,toProgressView(result.save),result.save.session.attempt.resume);
    else{applyProgress(state,toProgressView(result.save));if(!command(state,{type:'enter'}))throw new ProgressionError('session','Committed encounter could not be entered');}
    mapUI.reset();
    if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
    text('notice', '');
    modal = null; combatCues.reset(state); clock.reset();
  });
}
function finishEncounter(): void {
  if(state?.practice)return;
  if (!canAct() || !state?.result || state.result.committed || !save) return;
  const result = state.result;
  if (!save.session || save.session.encounterId !== result.encounterId) { fail(new ProgressionError('session', 'No matching saved encounter for this result')); return; }
  const before=save;
  const proof=save.session.attempt?{runId,proof:captureBattle(state)}:{};
  const found=proof.proof?.arenaId===THICKET&&proof.proof.visitedPlaces.includes('secret')&&!save.rewardedIds.includes(CACHE);
  perform({ type: 'finish-encounter', sessionId: save.session.id, outcome: result.kind,...proof }, committed => {
    if (committed.save.session || committed.receipt.revision !== committed.save.revision) throw new ProgressionError('conflict', 'Progress changed before this result was acknowledged');
    applyCommitted(committed);
    receipts.set(result,receiptText(gameContent,before,committed.save)+(before.growth&&state?' · '+summary(state):''));
    element('result-text').closest('.bookbody')!.scrollTop=0;
    if(found&&committed.save.rewardedIds.includes(CACHE))result.cacheAwarded=true;
    if (result.kind === 'victory') committedCue = 'victory';
  });
}
function returnToWorld(): void {
  const result=state?.result;
  if (!canAct() || !state || !command(state, { type: 'return' })) return;
  if(result?.committed && result.kind==='victory' && result.firstClear && pages[result.restorationId])
  {
    renderer?.welcome(result.restorationId);
    const scene=scenes[state.content.encounters.find(e=>e.restorationId===result.restorationId)!.id];
    if(scene){sound.play(scene.sound);notice(pages[result.restorationId]!.title+' · '+pages[result.restorationId]!.effect);}
  }
  modal = null; mapUI.reset(); resetInputs(); saveWorld(); updateUI();
}
function navigateScout(action:'scout'|'decline'):void {
  queuedEncounterId=null;
  if(!state||userPaused||modal||document.hidden)return;
  if(action==='decline'&&preparingEncounter&&state.phase==='scout'){
    pending=null;renderer?.cancelEncounterPreparation();command(state,{type:'decline'});resetInputs();updateUI();return;
  }
  // A checkpoint may begin between native pointer-down and click. Keep this
  // non-durable navigation intent until its ACK; never enter a battle or grant
  // anything here. Other pending operation types keep the existing guard.
  if(canQueueScout()){queuedScoutAction=action;return;}
  if(!canAct()||!save)return;
  const site=action==='scout'?getView(state).encounter:null;
  const id=site?outingAt(save,site.id)?.id:undefined;
  if(command(state,{type:action,id})){resetInputs();updateUI();}
}
function scout(): void { navigateScout('scout'); }
function swap(heroId: string): void {
  if (!state || (userPaused && modal !== 'collection')) return;
  if (canQueueHero()) { if (state.progress.squad.includes(heroId)) queuedHeroId = heroId; return; }
  if (!canAct()) return;
  if (state.phase === 'arena') { if(command(state, { type: 'swap', id: heroId }))controls.clear(); updateUI(); return; }
  if (state.phase === 'world' || state.phase === 'scout') {
    perform({ type: 'checkpoint', checkpoint: { ...getCheckpoint(state), activeHeroId: heroId } });
  }
}
async function adoptIfNeeded(): Promise<void> {
  if (!store || !platform) return;
  const control = await store.readControl();
  if (control.activeBuildId !== __PWA_BUILD_ID__) {
    try { await store.adoptActivatedBuild(control.activeBuildId, await proveActiveBuild(platform.registration)); }
    catch(cause) {
      // Concurrent windows can adopt the same activated build. Keep strict CAS;
      // accept only an already identical owner and another fresh worker proof.
      if(!(cause instanceof ProgressionError)||cause.code!=='stale-build'||(await store.readControl()).activeBuildId!==__PWA_BUILD_ID__)throw cause;
      await proveActiveBuild(platform.registration);
    }
  }
}
async function loadCurrent(): Promise<void> {
  if (!store) return;
  try { save = await store.load(); }
  catch (cause) {
    if (!(cause instanceof ProgressionError) || cause.code !== 'stale-build') throw cause;
    await adoptIfNeeded(); save = await store.load();
  }
  await adoptIfNeeded();
  if(store.diagnostics().recoveredAttemptId)notice('Повреждённую точку боя восстановить нельзя. Резерв энергии возвращён один раз; постоянный прогресс сохранён.');
  if (save.session && !save.session.attempt) {
    const recovery = await store.execute({ id: id(), expectedRevision: save.revision, action: { type: 'finish-encounter', sessionId: save.session.id, outcome: 'interrupted' } });
    save = recovery.save; lastCommit = { id: recovery.receipt.id, outcome: recovery.receipt.outcome, duplicate: recovery.duplicate };
    notice('Незавершённый бой прерван. Вы вернулись к месту входа; прежний прогресс сохранён.');
  }
}
async function resumeExisting():Promise<void>{
  if(!save?.session?.attempt||!store||!renderer)return;
  const session=save.session,attempt=session.attempt!;userPaused=true;resetInputs();
  // Verify a recoverable snapshot and all needed textures before taking ownership.
  const resumed=restoreBattle(gameContent,toProgressView(save),attempt.resume);
  try{
    await renderer.prepareEncounter(session.encounterId,resumed.content);
    if(disposed)return;
    const result=await store.execute({id:id(),expectedRevision:save.revision,action:{type:'resume-encounter',sessionId:session.id,runId}});
    if(result.save.session?.attempt?.runId!==runId)throw new ProgressionError('session','Attempt resume lost ownership');
    save=result.save;lastCommit={id:result.receipt.id,outcome:result.receipt.outcome,duplicate:result.duplicate};
    state=restoreBattle(gameContent,toProgressView(save),save.session!.attempt!.resume);mapUI.reset();combatCues.reset(state);clock.reset();
    text('pause-text','Та же попытка восстановлена из последней подтверждённой точки. Продолжите бой.');
  }finally{renderer.releaseEncounterPreparation();}
}
async function reconcile(): Promise<void> {
  if (saving || !store) return;
  saving = true; pending = null;
  try {
    await loadCurrent(); ordinaryScout=null;state = createState(gameContent, toProgressView(save!));
    error = null; modal = null; userPaused = false; combatCues.reset(state); show('error-panel', false);
    if(save?.session?.attempt)await resumeExisting();
    renderer?.setFps(save!.settings.fps); renderer?.resume(); notice('Подтверждённое сохранение загружено. Можно продолжать.');
  } catch (cause) { fail(cause); }
  finally { saving = false; resetInputs(); syncAudio(); updateUI(); }
}

function heroNameLabel(heroId:string,hp:number,max:number):string {return getDefinition(gameContent.heroes,heroId).name+' · '+Math.ceil(hp)+' из '+max+(hp<=0?' · павший':'');}
function updateSquad(): void {
  if (!state || !save) return;
  const signature = state.progress.squad.join('|');
  if (signature !== squadSignature) {
    squadSignature = signature; element('squad').replaceChildren();
    for (const heroId of state.progress.squad) {
      const hero = getDefinition(gameContent.heroes, heroId), b = document.createElement('button');
      b.className = 'hero-button'; b.id = 'hero-' + heroId; b.dataset.hero = heroId;
      const name = document.createElement('span'); name.className = 'hero-name'; name.textContent = hero.id==='ivan'?'Иван':hero.id==='yaga'?'Яга':hero.name;
      const hp = document.createElement('span'); hp.className = 'hero-hp';
      const bar = document.createElement('span'); bar.className = 'hero-health';
      const face = document.createElement('span'); face.className='portrait'; face.innerHTML=portrait(hero.id,hero.name);
      const signs=document.createElement('div');signs.className='reserve-signs';signs.hidden=true;
      b.append(face, name, hp, bar, signs); b.addEventListener('click', () => swap(heroId)); element('squad').append(b);
    }
  }
  for (const heroId of state.progress.squad) {
    const b = button('hero-' + heroId), hp = state.heroHp[heroId] ?? 0;
    const max = heroMaxHp(gameContent,save,heroId);
    b.classList.toggle('wounded', hp>0&&hp<max*.35);
    b.setAttribute('aria-label', heroNameLabel(heroId, hp, max));
    b.classList.toggle('active', state.activeHeroId === heroId); b.classList.toggle('dead', hp <= 0);
    b.setAttribute('aria-pressed', String(state.activeHeroId === heroId));
    b.disabled = !(canAct() || canQueueHero()) || state.phase === 'result' || !!modal || userPaused || (state.phase === 'arena' && (hp <= 0 || state.swapCooldown > 0));
    b.querySelector('.hero-hp')!.textContent = Math.ceil(hp) + '/' + max;
    (b.querySelector('.hero-health') as HTMLElement).style.width = Math.max(0, hp / max * 100) + '%';
  }
}
function renderRoster(): void {
  if (save && state) collectionUI.render({save,content:gameContent,busy:!canAct(),canClose:canAct()||canQueueModalClose(),factoryMode});
}
function renderUpgrades(): void {
  if (!save || !state) return;
  const signature = canonical([save.items, save.balances, saving]); if (signature === upgradeSignature) return; upgradeSignature = signature;
  text('stock','Припасы · '+save.balances.supplies);
  element('upgrade-items').replaceChildren();
  for (const [itemId, item] of Object.entries(save.items)) {
    const {weapon, owner} = itemProfile(gameContent, save, itemId), quote = getUpgradeQuote(save, itemId,ledger);
    const row = document.createElement('div'); row.className = 'upgrade-card'; row.dataset.item = itemId;
    const description = document.createElement('div'), heading = document.createElement('h3'), info = document.createElement('p');
    heading.textContent = weapon.name + ' · ур. ' + item.level;
    info.textContent = (owner?.name ?? 'Свободный экземпляр') + ' · ' + upgradeDetails(item.level, quote, save.balances[quote.resourceId]!, ledger.upgrade.maximumLevel);
    description.append(heading, info);
    const improve = document.createElement('button'); improve.className = 'secondary'; improve.id = 'upgrade-' + itemId;
    improve.textContent = item.level >= ledger.upgrade.maximumLevel ? 'Максимум' : 'Ур. '+quote.nextLevel+' · '+quote.amount+' ◇'; improve.disabled = saving || !quote.available;
    improve.addEventListener('click', () => {
      if (!state || !getView(state).canUpgrade) return;
      perform({ type: 'upgrade-item', itemId }, result => { applyCommitted(result); notice('Оружие улучшено. Изменение сохранено.'); });
    }); row.append(description, improve); element('upgrade-items').append(row);
  }
}
const mapUI=new MapUI(element('map-places'),element('map-hint'),element('route-compass'));
// A new ACK replaces the snapshot. Count successful outings once against
// that snapshot and keep the preview, default entry and result in sync.
let rotationSave:SaveSnapshot|null=null,rotationSite='',rotation:ReturnType<typeof availableActivities>;
function outingAt(save:SaveSnapshot,site:string,index=0){
  if(save!==rotationSave||site!==rotationSite){
    rotationSave=save;rotationSite=site;
    rotation=availableActivities(gameContent,save,site);
  }
  return rotation[index];
}
// Refresh at recovery boundaries or on clock rollback. Entry still
// validates against a fresh quote at confirmation.
let quoteSave:SaveSnapshot|null=null, quotedAt=0,quoteUntil=0,quote:ReturnType<typeof attemptQuote>=null;
function energyDisplay(save:SaveSnapshot,now:number) {
  if(save===quoteSave && now>=quotedAt && now<quoteUntil)return quote;
  quoteSave=save;quotedAt=now;
  quote=attemptQuote(save,ledger,now);
  show('energy',!!quote);
  if(!quote)return null;
  const {available,capacity,nextAt,readyAt,cost}=quote;
  const label=available+'/'+capacity;
  text('energy','ϟ '+label);
  element('energy').setAttribute('aria-label','Энергия '+label);
  const wait=available<cost?' · До боя '+battleWait(readyAt,now):'';
  text('map-energy','Энергия '+label+wait+' · Бои долины бесплатны');
  quoteUntil=Math.min(now+(available<cost?1000:60000),available<capacity?nextAt:Infinity);
  return quote;
}
function updateUI(): void {
  if (!state || !save) return;
  const now=Date.now(),energy=energyDisplay(save,now);
  mapUI.update(state,modal==='map',renderer?.mapTextures(),save.session?.attempt?save.session.attempt.rewardTable:ledger.version);
  const view = getView(state), combat = state.phase === 'arena', currentError = !!error;
  element('app').dataset.phase=state.phase;
  text('region-name', getDefinition(gameContent.regions, state.regionId).name); text('supplies', String(save.balances.supplies ?? 0));
  const destination=state.regionId===WORLD_MAP.id?worldDestination(gameContent,state.progress.restoredIds):null;
  const next=destination?gameContent.encounters.find(e=>e.id===destination.encounterId)??null:view.nextEncounter;
  const travel=!destination && state.regionId==='borderland' && state.progress.restoredIds.includes('old-forge');
  const tip=mapUI.manual&&!combat?'':tips.read(state,view);
  text('tip',tip);
  element('lesson').classList.toggle('pointing',tips.bearing!==null);
  if(tips.bearing!==null)element('lesson').style.setProperty('--tip-angle',tips.bearing+'rad');
  show('lesson',!!tip && !modal && !userPaused && !currentError && (combat||!!element('objective-detail').hidden));
  const liberated=destination&&state.progress.restoredIds.includes('q11-r6');
  text('objective',travel?'Отправьтесь в Лесоречье':liberated?'Свободный перевал':next?.id==='q11-s6'?'Путь к логову открыт':next?next.name:destination?'Путь к логову открыт':'Долина оживает');
  text('objective-hint',travel?'Карта → Отправиться в Лесоречье. '+chapterGuide(save.restoredIds).next:liberated?'Глава завершена. Следующий регион пока закрыт. В разведке доступны Дозор на Околице и Охота в засеке.':next?.id==='q11-s6'?'Логово Горыныча — к востоку от Обзорного холма.':destination&&!next?'Идите к востоку от Обзорного холма. Баня и двор остаются добровольными.':destination&&state.progress.restoredIds.includes('q11-r1')&&!state.progress.restoredIds.includes('q11-r3')&&!state.progress.restoredIds.includes('q11-r4')?'Выберите засеку или чащу. Для Дозора разведайте Околицу снова.':next?(view.canScout&&view.encounter?.id===next.id?'Разведайте угрозу и решите, готовы ли войти.':next.objective):'Используйте мастерскую и попробуйте другой стиль боя.');
  const tracked=gameContent.encounters.find(e=>e.regionId===state!.regionId&&scenes[e.id]?.place===mapUI.manual);
  if(tracked&&!combat){
    text('objective',tracked.name);
    text('objective-hint',!tracked.requiredRestoredIds?.every(id=>save!.restoredIds.includes(id))&&tracked.requiredRestoredIds?chapterGuide(save.restoredIds).next:
       save.restoredIds.includes(tracked.restorationId)?'Место свободно · возможен повтор':tracked.objective);
  }
  show('story-panel',modal==='story'&&!currentError);
  const local=conversation(state);
  show('talk',!!local);
  if(local)text('talk',local.label+('look' in local?(local.look?' · Осмотреть':' · Поговорить'):''));
  show('journey', !combat && state.phase !== 'result'); show('battle-top', combat); const warning=view.boss?.telegraph;
  const namedMove=warning?.move&&eliteLabels[warning.move];
  const heart=state.enemies.find(e=>e.definitionId===SOURCE&&e.telegraph);
  const dragon=!!state.tactics?.dragon;
  show('dragon-life',dragon);
  if(dragon){
    const bar=element<HTMLProgressElement>('dragon-life');
    bar.max=view.maxBossHp;bar.value=view.bossHp;
  }
  text('battle-name', dragon?(namedMove??'Горыныч')+' · '+state.enemies.filter(e=>e.hp>0).length+'/3':heart?(heart.echoPending?'Эхо печати':'Удар чар'):state.waveArrival?'Волна '+((state.waveIndex??0)+2)+' · '+Math.ceil((state.waveArrival.tick-state.tick)/60)+' с':(namedMove?(warning?.second?'Второй свист':namedMove):(view.encounter?.name ?? '')) + (view.wave ? ' · '+view.wave.current+'/'+view.wave.total : ''));
  const note=combat?combatNote(state):null;
  const aim=combat&&view.aim?skillPreview(state,view.aim.skill):null;
  const danger=combat&&!aim?combatOpening(state):undefined;
  const hint=combat&&!note&&!aim&&!state.waveArrival?('Авто · '+skillPreview(state,'auto').detail):'';
  text('combat-note',aim?.detail??danger??note?.text??hint);
  show('combat-note',!!(aim||danger||note||hint));
  show('combat-actions', combat); show('world-help', !combat); show('explore', state.phase === 'world' && (view.canScout || !view.service));
  button('explore').disabled = !view.canScout || !(canAct()||canQueueScout()) || userPaused || !!modal;
  const repeat=state.progress.restoredIds.includes(view.encounter?.restorationId??'');
  const extra=view.canScout&&repeat&&view.encounter?outingAt(save,view.encounter.id):null;
  const label=extra?outingName(extra):'Повтор';
  text('explore', view.canScout ? (repeat?'Разведать · '+label:scenes[view.encounter!.id]?.action??'Разведать') : 'Подойдите к цели');
  show('workshop-open', state.phase === 'world' && !!view.service); button('workshop-open').disabled = !canAct() || userPaused || !!modal;
  show('cancel-aim', !!view.aim); button('retreat').disabled = !canRetreat();
  text('collection-open',save.growth&&unclaimed(save).length?'Герои · '+unclaimed(save).length:'Герои');
  button('collection-open').disabled = !view.canEquip || !canAct() || userPaused;
  button('guide-open').disabled=button('collection-open').disabled;
  show('guide-panel',modal==='guide'&&!currentError);
  button('party-open').disabled = button('collection-open').disabled;
  button('settings-open').disabled = !canAct();
  button('ability1').disabled = !view.canAbility1 || paused(); button('ability2').disabled = !view.canAbility2 || paused(); button('ultimate').disabled = !view.canUltimate || paused(); button('dodge').disabled = !combat || state.dodgeCharges <= 0 || paused();
  for (const [j,key] of (['ability1','ability2','ultimate'] as const).entries()) {
    const control=button(key),name=skillIcons[view.hero.id]![j]!;
    if(save.growth){
      if(control.dataset.kit!==view.hero.id){
        control.querySelector('svg')!.outerHTML=skillIcon(view.hero.id,j,'ico');
        control.dataset.kit=view.hero.id;
      }
    }else{
      if(control.dataset.kit){control.querySelector('svg')!.outerHTML=icon(name);delete control.dataset.kit}
      const use=control.querySelector('use')!,href=artURL('symbols')+'#'+(['wave','ward','bulwark','charms','circlecharm','vortex','doublearrow'].includes(name)?'r5-':'')+name;
      if(use.getAttribute('href')!==href)use.setAttribute('href',href);
    }
    const ability=getAbility(state,key);
    const progress=key==='ultimate'?view.ultimate/view.ultimateMax:readiness(view.cooldowns[key],ability);
    const fill=Math.max(0,Math.min(1,progress))*100+'%';if(control.style.getPropertyValue('--progress')!==fill)control.style.setProperty('--progress',fill);
    const label=view.hero.id==='ivan'?ability.name:skillLabels[view.hero.id]?.[j]??ability.name;
    if(control.querySelector('span')!.textContent!==label)control.querySelector('span')!.textContent=label;
    const preview=combat?(view.aim?.skill===key?aim:skillPreview(state,key)):null;
    const reach=preview?.status??'';
    if(control.dataset.reach!==reach)control.dataset.reach=reach;
    const timer=key==='ultimate'?(progress<1?Math.floor(progress*100)+'%':''):view.cooldowns[key]>0?view.cooldowns[key].toFixed(1):'';
    const badge=timer||preview?.short||'';
    const small=control.querySelector('small')!;
    if(small.textContent!==badge)small.textContent=badge;
    const ready=timer?(key==='ultimate'?'заряд '+timer:'готовность через '+timer+' с'):reach==='locked'?'закрыто':'готово';
    const description=ability.name+' · '+ready+(preview?' · '+preview.detail:'');
    if(control.getAttribute('aria-label')!==description)control.setAttribute('aria-label',description);
  }
  text('dodge-count', String(view.dodgeCharges)); text('hp-label', Math.ceil(view.hp) + ' / ' + view.maxHp);
  updateSquad();
  displayBattle(state,view.targetId,inputEnabled(),id=>{
    if(state&&inputEnabled()&&command(state,{type:'target',id:state.targetId===id?undefined:id}))updateUI();
  });
  show('practice-panel',modal==='practice'&&!currentError);
  if(state.practice)text('practice-mark',practiceLabel+exercise(state));
  show('practice-mark',!!state.practice&&combat);
  show('practice-result',!!state.practice&&!!state.result&&performance.now()>=resultRevealAt&&!currentError&&!modal&&!userPaused);
  for(const id of ['practice-open','practice-again','practice-start','practice-change','practice-close','practice-exit'])button(id).disabled=!canAct();
  if(state.practice&&state.result){
    const t=state.practice;
    text('practice-outcome',state.result.kind==='victory'?'Победа':state.result.kind==='defeat'?'Поражение':'Отступление');
    text('practice-stats',getDefinition(gameContent.encounters,state.result.encounterId).name+' · '+(state.tick/60).toFixed(1)+' с · в строю '+Object.values(state.heroHp).filter(hp=>hp>0).length+'/'+t.team.length);
    text('practice-hp',t.team.map(({hero})=>getDefinition(gameContent.heroes,hero).name+' · '+Math.ceil(state!.heroHp[hero]!)+' ОЗ').join(' / '));
    text('practice-reactions','Парирования · '+t.parries+' / Уклонения · '+t.dodges+exercise(state)+' · '+summary(state));
  }
  if(state.phase!=='scout')recipient.dataset.key='';
  show('scout-panel', state.phase === 'scout' && !modal && !currentError && !userPaused);
  if (state.phase === 'scout' && view.encounter) {
    const encounter = view.encounter;
    show('practice-open',repeat&&!factoryMode&&!labMode&&!trial&&!regionMode);
    const preferTraining=repeat&&!encounter.activity&&!(encounter.arenaId===THICKET&&!save.rewardedIds.includes(CACHE));
    button('practice-open').className=preferTraining?'primary':'secondary';
    button('enter').className=preferTraining?'secondary':'primary';
    const image=element<HTMLImageElement>('scout-portrait');
    const foe=encounter.enemySpawns.find(p=>p.enemyId in bestiaryData)?.enemyId;
    if(image.dataset.encounter!==encounter.id){
      image.dataset.encounter=encounter.id;
      image.closest('.bookbody')!.scrollTop=0;
      const sheet=!!foe;
      image.classList.toggle('foe-strip',sheet);
      const lair=encounter.id==='q11-s6';
      image.classList.toggle('dragon-portrait',lair);
      image.src=lair?import.meta.env.BASE_URL+creatureData.assets.find(a=>a.key==='creature-heads-a')!.file:sheet?artURL('bestiary-scout'):artURL('sentinel');
      image.style.setProperty('--frame',String(foe?Object.keys(bestiaryData).indexOf(foe):0));
    }
    const enemies=encounter.enemySpawns.map(e=>getDefinition(gameContent.enemies,e.enemyId).name).join(', ');
    if(image.alt!==enemies)image.alt=enemies;
    const quote=encounter.tacticalRules==='reference-v1'?energy:null;
    const cost=quote?quote.cost+' энергии':'бесплатно';
    const site=encounter.activity?.site??encounter.id;
    const extra=outingAt(save,site);
    const needsTarget=!!(save.growth&&encounter.activity);
    show('recipient-picker',needsTarget);
    if(needsTarget){
      const ids=Object.keys(save.heroes),key=JSON.stringify([ids,encounter.id]);
      if(recipient.dataset.key!==key){
       recipient.dataset.key=key;
       recipient.replaceChildren(new Option('Выберите героя',''),...ids.map(id=>new Option(getDefinition(gameContent.heroes,id).name+' · '+save!.growth!.book[id]!.fragments+' фр.',id)));
      }
      recipient.disabled=!canAct();
    }else recipient.dataset.key='';
    show('scout-modes',!!extra);
    show('ordinary-repeat',!!extra);
    for(const [index,id] of ['activity','alternative','ordinary-repeat'].entries()){
      const choice=outingAt(save,site,index);
      show(id,index===2?!!extra:!!choice);
      button(id).disabled=!canAct();
      button(id).setAttribute('aria-pressed',String((choice?.id??site)===encounter.id));
      text(id,choice?choice.name.split(' · ').at(-1)+' · '+cost+' · +'+(save.growth?awardQuote(choice,save.rewardedIds)!.resources.supplies:choice.activity!.supplies)+' прип.':'Исследовать повторно · '+cost+' · без награды');
    }
    text('scout-title', encounter.name);
    const picture=element('scout-place-icon'),page=pages[encounter.restorationId];
    show('scout-place-icon',!!page);
    if(page&&picture.dataset.site!==encounter.restorationId){
      renderer?.illustrate(picture.querySelector('canvas')!,encounter.restorationId);
      picture.dataset.site=encounter.restorationId;
    }
    picture.classList.toggle('restored',repeat);
    text('scout-consequence',encounter.activity?(site==='q11-s1'?'Защитите дома от двух волн. В Дозоре больше знаний для навыков.':'Уберите угрозу с дороги. Охота даёт больше материалов для мастерской.'):!repeat&&scenes[encounter.id]?storyLine(encounter.id,false,save.restoredIds):repeat?'Место останется свободным при любом исходе.':page?.effect??getDefinition(gameContent.restorations,encounter.restorationId).description);
    text('scout-status',preparingEncounter?'Готовим встречу…':repeat?'Место восстановлено':'После победы');
    const partyKey=save.checkpoint.squadIds.join('|');
    if(element('scout-party').dataset.signature!==partyKey){element('scout-party').dataset.signature=partyKey;element('scout-party').innerHTML=save.checkpoint.squadIds.map(id=>'<div>'+portrait(id,getDefinition(gameContent.heroes,id).name)+'<span>'+getDefinition(gameContent.heroes,id).name+'</span></div>').join('');}
    text('scout-enemies', encounter.id==='q11-s6'?'Змей Горыныч':'Противники: '+enemies);
    text('scout-threat',scoutTactic(encounter,save.checkpoint.squadIds)+readyAdvice(save,encounter));
    text('scout-objective',repeat&&encounter.id==='q11-s5'?'Победите Лихо Одноглазое. Злыдня можно обойти.':
      repeat&&encounter.regionId==='borderland'?'Победите стража.':encounter.objective);
    text('scout-reward',scoutReward(gameContent,save,encounter));
    show('scout-cost',!!quote);
    const wait=quote&&quote.available<quote.cost?'До боя '+battleWait(quote.readyAt,now):'';
    if(quote)text('scout-cost','Энергия '+quote.available+'/'+quote.capacity+' · вход и отступление '+quote.cost+' · поражение '+quote.defeatCost+'. После закрытия продолжается та же попытка.');
    text('enter',needsTarget&&!recipient.value?'Выберите героя':wait||(repeat?outingName(encounter):'Войти')+' · '+cost);
    button('enter').disabled = needsTarget&&!recipient.value||!(canAct()||canQueueScout())||!!quote&&quote.available<quote.cost; button('decline').disabled = !(canAct()||canQueueScout()||preparingEncounter); button('scout-prepare').disabled = !canAct();
  }
  show('result-panel', modal==='receipt'&&!currentError||!state.practice&&state.phase === 'result' && performance.now() >= resultRevealAt && !currentError && !modal && !userPaused);
  if(modal==='receipt'){
   show('arrival',false);show('claim-result',!!save.growth&&!!unclaimed(save).length);
   button('return').disabled=!canAct();
  }
  if(!state.result&&element('arrival').childElementCount){newArrival.clear();element('arrival').replaceChildren()}
  if (state.result&&!state.practice) {
    const result = state.result, restored = getDefinition(gameContent.restorations, result.restorationId);
    const reward=getDefinition(gameContent.rewards,result.rewardId);
    const seal=element('result-seal');
    const badge=result.kind!=='victory'?'flag':result.firstClear&&result.committed&&reward.recruit?reward.recruit.hero:
      restored.kind==='workshop'?'crush':restored.id==='old-bridge'?'miniBridge':'flag';
    if(seal.dataset.badge!==badge){
      seal.dataset.badge=badge;
      seal.innerHTML=badge===reward.recruit?.hero?portrait(badge,getDefinition(gameContent.heroes,badge).name):icon(badge);
    }
    text('result-kicker',result.committed?'ЛЕТОПИСЬ · ПОДТВЕРЖДЕНО':'ЛЕТОПИСЬ · СОХРАНЕНИЕ');
    text('result-title', result.kind === 'victory' ? result.committed ? result.firstClear?'Место снова живёт':'Повторная победа' : 'Победа — сохраняем результат' : result.kind === 'retreat' ? 'Отряд отступил' : 'Поражение');
    const encounter=getDefinition(gameContent.encounters,result.encounterId);
    const won=result.kind==='victory';
    const nextOuting=result.committed?outingAt(save,encounter.activity?.site??encounter.id):null;
    const onward=result.firstClear&&state.regionId===WORLD_MAP.id&&won?
      chapterGuide(save.restoredIds).next+(nextOuting?' Ещё доступно · '+nextOuting.name:''):nextOuting?.name??(won&&state.regionId===WORLD_MAP.id?
      (save.restoredIds.includes('q11-r6')?'Дозор на Околице, Охота у засеки и Книга существ.':chapterGuide(save.restoredIds).next):'');
    show('result-next',result.committed&&!!onward);
    text('result-next',onward?'Доступно дальше · '+onward:'');
    if(encounter.activity&&won&&result.committed)text('result-title',encounter.activity.site==='q11-s1'?'Дозор завершён':'Охота завершена');
    const story=result.firstClear?restored.description:encounter.activity?encounter.name+(encounter.waveSpawnIds?' · Все волны отбиты.':' · Главная цель повержена.'):'Место по-прежнему свободно.';
    text('result-text',won?result.committed?story:'Подтверждаем результат на устройстве.':
      (result.kind==='defeat'?'Все герои пали.':'Вы покинули бой.')+' Награды нет. Прежние достижения сохранены.');
    text('result-reward',receipts.get(result)??'Записываем результат на устройство…');
    const page=result.committed&&result.kind==='victory'&&result.firstClear&&pages[restored.id];
    const picture=element('homecoming');
    show('homecoming',!!page);
    show('resident',!!page);
    show('result-seal',!page||!!reward.recruit);
    if(page){
      if(picture.dataset.site!==restored.id){
        renderer?.illustrate(picture.querySelector('canvas')!,restored.id);
        picture.dataset.site=restored.id;
      }
      text('result-title',page.title);
      text('resident',scenes[encounter.id]?storyLine(encounter.id,true,save.restoredIds,save.checkpoint.squadIds):page.voice);
      if(restored.id==='old-bridge')text('result-text',save.restoredIds.includes('old-forge')?'Мост открыт. До мастерской теперь ближе.':'Прямая дорога открыта. Перейдите мост к угасшей мастерской.');
      if(restored.id==='old-forge')text('result-text',save.restoredIds.includes('q11-r6')?'Кузня снова снабжает путников. Здесь можно улучшить оружие.':'Теперь снаряжение можно изготовить или улучшить через Героев. Дальше — Карта → Отправиться в Лесоречье.');
      if(restored.id==='q11-r6'){
        text('result-kicker','ЛЕСОРЕЧЬЕ · ГЛАВА ЗАВЕРШЕНА');
        text('result-text','Горыныч повержен. У ворот зажгли огни, семьи встречают освобождённых пленников. Степан ведёт обоз через перевал.');
      }
    }
    const recruit=result.committed&&result.firstClear&&won&&save.growth?reward.recruit?.hero:undefined;
    show('meet',!!recruit);show('arrival',!!recruit);
    if(recruit){
     const panel=element('arrival');
     if(!panel.childElementCount){
      panel.innerHTML=model(recruit,getDefinition(gameContent.heroes,recruit).name)+'<div></div>';
      panel.lastElementChild!.textContent=getDefinition(gameContent.heroes,recruit).name+' · ур. '+save.heroes[recruit]!.level+' · '+getDefinition(gameContent.weapons,save.items[save.equipment[recruit]!]!.definitionId).name+'. '+(recruit==='dobrynya'?'Парирует и отвечает вблизи.':'Оберег защищает каждого в отряде.');
      newArrival.mount(panel,save,gameContent);
     }
     text('meet','Посмотреть героя · '+getDefinition(gameContent.heroes,recruit).name);
     button('meet').dataset.hero=recruit;
    }
    show('claim-result',!!(won&&result.committed&&save.growth&&unclaimed(save).length));
    for(const id of ['meet','claim-result'])button(id).disabled=!view.canReturn||!canAct();
    const retry=encounter.id!=='watch'&&result.kind==='defeat'&&result.committed&&
      (!encounter.activity||availableActivities(gameContent,save,encounter.activity.site).includes(encounter));
    show('retry-paid',retry);show('retry-team',retry);
    text('retry-paid',encounter.tacticalRules?'Повтор · 2 энергии':'Повтор · бесплатно');
    text('return', result.committed ? (recruit?'Продолжить':'Вернуться в мир') : 'Сохраняем…'); button('return').disabled = !view.canReturn || !canAct();
  }
  show('map-panel',modal==='map'&&!currentError);
  button('map-open').disabled=!canReadMap()||state.phase==='result'||state.phase==='scout';
  const inNew=state.regionId===WORLD_MAP.id,atVillage=Math.hypot(state.player.x-WORLD_MAP.spawn.x,state.player.y-WORLD_MAP.spawn.y)<230;
  show('map-travel',state.phase==='world'&&(!inNew||atVillage));
  text('map-travel',inNew?'В долину':'В Лесоречье');button('map-travel').disabled=!canAct();
  show('collection-panel', modal === 'collection' && !currentError); show('workshop-panel', modal === 'workshop' && !currentError); show('settings-panel', modal === 'settings' && !currentError);
  show('pause-panel', userPaused && !modal && !currentError && ready); button('resume').disabled = saving || !!renderer?.diagnostics().contextLost;
  for (const name of ['collection-close','workshop-close','settings-close','map-close']) button(name).disabled = saving&&!canQueueModalClose();
  collectionUI.setVisible(modal === 'collection' && !currentError && !document.hidden);
  if (modal === 'collection' && !document.hidden && !currentError) renderRoster(); if (modal === 'workshop') renderUpgrades();
  if (modal === 'settings') {
    button('fps30').setAttribute('aria-pressed', String(save.settings.fps === 30)); button('fps60').setAttribute('aria-pressed', String(save.settings.fps === 60));
    text('sound', save.settings.sound ? 'Звук включён' : 'Звук выключен'); button('sound').setAttribute('aria-pressed', String(save.settings.sound));
    for (const name of ['fps30','fps60','sound']) button(name).disabled = saving;
    show('direct-clips', !factoryMode);
    text('direct-clips', save.settings.directClips ? 'Персонажи: новые клипы ✓' : 'Персонажи: включить новые клипы');
    button('direct-clips').disabled = !canAct() || combat || state.phase === 'result' || !!state.practice;
    button('settings-back').disabled=saving;
    for(const node of element('settings-panel').querySelectorAll<HTMLButtonElement>('[data-open]'))node.disabled=saving;
    button('mock-grant').disabled = !canAct() || combat || state.phase === 'result' || !!state.practice;
  }
  syncDialogFocus();
}

button('skip-tip').addEventListener('click',()=>{tips.skip();show('lesson',false);});
button('map-open').addEventListener('click',()=>{if(state&&canReadMap()&&['world','arena'].includes(state.phase))openModal('map');});
for(const id of ['mini-map','route-compass'])button(id).addEventListener('click',()=>button('map-open').click());
button('map-close').addEventListener('click',()=>openModal(null));
button('map-travel').addEventListener('click',()=>{
 if(!canAct()||!state||state.phase!=='world')return;
 const destination=state.regionId===WORLD_MAP.id?gameContent.startRegionId:WORLD_MAP.id;
 if(state.regionId===WORLD_MAP.id&&Math.hypot(state.player.x-WORLD_MAP.spawn.x,state.player.y-WORLD_MAP.spawn.y)>=230)return;
 const checkpoint={...getCheckpoint(state),regionId:destination,point:{...getDefinition(gameContent.regions,destination).zone.spawn}};
 perform({type:'checkpoint',checkpoint},result=>{applyCommitted(result);mapUI.reset();modal=null;resetInputs();syncAudio();updateUI();});
});
button('explore').addEventListener('click', scout);
button('decline').addEventListener('click', () => navigateScout('decline'));
button('enter').addEventListener('click', startEncounter);
import {practice,practiceLabel,type Team} from './practice.js';
import {setupPractice,readPractice,setExercise,exercise} from './practice-ui.js';
let ordinaryScout:GameState|null=null;
function changeTeam(){
 if(!state||!save||!state.encounterId||!canAct()||userPaused||modal||(!state.practice&&state.phase!=='scout'))return;
 const e=getDefinition(gameContent.encounters,state.encounterId);
 setupPractice(gameContent,save,e.activity?.site??e.id,e.id,state.practice?.team);
 text('practice-error','');openModal('practice');
}
async function practiceTransition(choice?:{id:string;team:Team}){
 if(!state||!renderer||!canAct()||!store||!save||userPaused||document.hidden)return;
 const origin=ordinaryScout??state;
 if(origin.phase!=='scout'||save.session||(!choice&&!ordinaryScout))return;
 saving=true;resetInputs();updateUI();
 try{
  if(choice){
   const latest=await store.load();
   if(latest.session||latest.revision!==save.revision)throw new ProgressionError('conflict','Progress changed before training');
   const next=practice(gameContent,save,origin.player,choice.id,choice.team);
   await renderer.prepareAssets(next.progress);
   await renderer.prepareEncounter(choice.id,gameContent);
   if(disposed||userPaused||document.hidden)return;
   setExercise(next,state);ordinaryScout=origin;state=next;
  }else{
   await renderer.prepareAssets(origin.progress);
   if(disposed)return;
   state=origin;ordinaryScout=null;command(state,{type:'decline'});
  }
  modal=null;resultRevealAt=0;mapUI.reset();combatCues.reset(state);
 }catch(cause){
  if(cause instanceof ProgressionError&&['conflict','stale-build','session'].includes(cause.code))fail(cause);
  else if(modal==='practice')text('practice-error','Проверьте героев и оружие. Повторы запрещены. Для новых образов может понадобиться сеть.');
  else notice('Образы недоступны. Подключитесь к сети или перезагрузите игру.');
 }finally{
  renderer.releasePreparedAssets();renderer.releaseEncounterPreparation();saving=false;resetInputs();syncAudio();updateUI();
 }
}
button('practice-open').onclick=changeTeam;
button('practice-change').onclick=changeTeam;
button('practice-close').onclick=()=>openModal(null);
button('practice-start').onclick=()=>{if(modal==='practice')void practiceTransition(readPractice());};
button('practice-again').onclick=()=>{
 if(state?.practice&&state.result&&!modal)void practiceTransition({id:state.result.encounterId,team:state.practice.team});
};
button('practice-exit').onclick=()=>{if(state?.practice&&state.result&&!modal)void practiceTransition();};

function retryPaid(edit:boolean){
 if(!state||!canAct()||state.practice||!state.result?.committed||state.result.kind!=='defeat'||userPaused||modal)return;
 const id=state.result.encounterId;
 if(!command(state,{type:'return'}))return;
 mapUI.reset();resetInputs();
 // Reopen the preview only. Confirmation runs the same CAS, quote and reserve.
 if(command(state,{type:'scout',id})){
   if(edit){collectionUI.open('squad');openModal('collection');}
 }else notice('Подойдите к новому месту встречи.');
 updateUI();
}
button('retry-paid').onclick=()=>retryPaid(false);
button('retry-team').onclick=()=>retryPaid(true);
for(const id of ['meet','claim-result'])button(id).onclick=async()=>{
 if(!state||(!state.result?.committed&&modal!=='receipt')||!canAct()||state.practice||!save?.growth)return;
 const hero=button(id).dataset.hero;
 if(modal==='receipt'){collectionUI.open(hero?'hero':'claims',hero);openModal('collection');return}
 returnToWorld();await commitTask;
 if(canAct()&&state.phase==='world'&&getView(state).canEquip&&!modal&&!userPaused){
  returnReceipt=true;collectionUI.open(hero?'hero':'claims',hero);openModal('collection');
 }
};
button('return').addEventListener('click', ()=>modal==='receipt'?openModal(null):returnToWorld());
button('retreat').addEventListener('click', () => { if (canRetreat() && state && command(state, { type: 'retreat' })) { resetInputs(); finishEncounter(); updateUI(); } });
button('cancel-aim').addEventListener('click', () => controls.cancelAim());
button('collection-open').addEventListener('click', () => { if (state && getView(state).canEquip) { collectionUI.open('collection'); openModal('collection'); } });
button('scout-prepare').addEventListener('click', () => { collectionUI.open('squad');openModal('collection'); });
button('party-open').addEventListener('click', () => {if(state&&getView(state).canEquip){collectionUI.open('squad');openModal('collection');}});
button('collection-close').addEventListener('click', () => openModal(null));
button('workshop-open').addEventListener('click', () => { if (state && getView(state).canUpgrade){if(save?.growth){collectionUI.open('equipment',save.checkpoint.activeHeroId);openModal('collection')}else openModal('workshop')} });
button('workshop-close').addEventListener('click', () => openModal(null));
button('guide-open').addEventListener('click',()=>{
 if(!save)return;
 renderGuide(save,artURL('bestiary-scout'));
 openModal('guide');
});
button('guide-close').addEventListener('click',()=>openModal(null));
function selectOuting(ordinary:boolean,index=0){
  if(!state||!save||!canAct()||state.phase!=='scout'||modal||userPaused||document.hidden)return;
  const current=getView(state).encounter!;
  const site=current.activity?.site??current.id;
  const target=ordinary?site:outingAt(save,site,index)?.id;
  if(!target||target===current.id)return;
  if(command(state,{type:'decline'}))command(state,{type:'scout',id:target});
  resetInputs();updateUI();
}
button('alternative').addEventListener('click',()=>selectOuting(false,1));
button('activity').addEventListener('click',()=>selectOuting(false));
button('ordinary-repeat').addEventListener('click',()=>selectOuting(true));
function readStory(topic:string){
 if(!state||!save||!canAct()||state.phase!=='world')return;
 const local=conversation(state);
 storyPage(state,save,topic);openModal('story');
 if(topic==='talk'&&local?.record&&!save.discoveries?.includes(local.key))
   perform({type:'discover',key:local.key,checkpoint:getCheckpoint(state)});
}
button('journal').onclick=()=>readStory('journal');
element('story-body').onclick=event=>{
 const id=(event.target as HTMLElement).closest<HTMLElement>('[data-route]')?.dataset.route;
 if(id&&canAct()){mapUI.manual=id;openModal('map');}
};
button('talk').onclick=()=>readStory('talk');
button('story-close').onclick=button('story-done').onclick=()=>openModal(null);
button('settings-open').addEventListener('click', () => {openModal('settings');preferences.reset()});
button('settings-close').addEventListener('click', () => openModal(null));
for (const fps of [30, 60] as const) button('fps' + fps).addEventListener('click', () => {
  if (save && save.settings.fps !== fps) perform({ type: 'settings', settings: { ...save.settings, fps } }, result => { applyCommitted(result); renderer?.setFps(fps); });
});
button('sound').addEventListener('click', () => {
  if (!save) return; const enabled = !save.settings.sound;
  if (!enabled) void sound.setEnabled(false);
  perform({ type: 'settings', settings: { ...save.settings, sound: enabled } }, applyCommitted);
});
button('direct-clips').addEventListener('click', () => {
  if(modal!=='settings'||!preferences.testing()||!canAct()||state?.practice)return;
  if (!save || !state || state.phase === 'arena' || state.phase === 'result') return;
  const directClips = !save.settings.directClips;
  perform({ type: 'settings', settings: { ...save.settings, directClips } }, result => {
    applyCommitted(result); const url = new URL(location.href); url.searchParams.set('combat', directClips ? 'direct' : 'classic'); if (directClips) url.searchParams.set('art', 'pilot'); location.assign(url.href);
  });
});
button('mock-grant').addEventListener('click', () => {
  if(modal!=='settings'||!preferences.testing()||!canAct()||state?.practice)return;
  if (!state || state.phase === 'arena' || state.phase === 'result') return;
  perform({ type: 'mock-purchase', offerId: 'demo-supplies' }, result => { applyCommitted(result); notice('Тестовые припасы получены. Денег не списано.'); }, true);
});
button('resume').addEventListener('click', () => { if (error || saving || renderer?.diagnostics().contextLost) return; userPaused = false; resetInputs(); renderer?.resume(); sound.resume(); if (save?.settings.sound) void sound.setEnabled(true); updateUI(); });
button('retry').addEventListener('click', () => { void executePending(); });
button('reconcile').addEventListener('click', () => { void reconcile(); });
button('reload').addEventListener('click', () => location.reload());
document.addEventListener('keydown', event => {
  const dialog=Array.from(document.querySelectorAll<HTMLElement>('.cover')).filter(node=>!node.hidden&&!node.inert).at(-1);
  if (!dialog) return;
  if(event.key==='Tab') {
    const nodes=Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')).filter(node=>node.getClientRects().length);
    if(!nodes.length)return;const first=nodes[0]!,last=nodes.at(-1)!;
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
  if(event.key==='Escape'&&modal&&canAct()){event.preventDefault();openModal(null);}
});
window.addEventListener('keydown', event => { if (event.key.toLowerCase() === 'e' && !(event.target instanceof Element && event.target.closest('input,select,textarea'))) { event.preventDefault(); scout(); } });
function unlockAudio(): void { if (save?.settings.sound && !paused()) { sound.resume(); void sound.setEnabled(true); } }
document.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
document.addEventListener('keydown', unlockAudio, { capture: true });
function suspend(): void {
  if (!ready || disposed) return; queuedEncounterId=null;if(preparingEncounter){pending=null;renderer?.cancelEncounterPreparation();}userPaused = true; resetInputs(); sound.pause(); saveBattle(true);saveWorld(); updateUI();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { suspend(); renderer?.pause(); } else { renderer?.resume(); clock.reset(); updateUI(); } });
window.addEventListener('blur', suspend);
window.addEventListener('orientationchange', resetInputs);
window.addEventListener('resize', resetInputs);
window.addEventListener('pagehide', event => { suspend(); if (!event.persisted) { disposed = true; platform?.destroy(); controls.destroy(); sound.destroy(); renderer?.destroy(); store?.close(); } });
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
window.addEventListener('error', event => fail(event.error ?? new Error(event.message)));
window.addEventListener('unhandledrejection', event => { event.preventDefault(); fail(event.reason); });
const checkpointTimer = setInterval(saveWorld, 10000);
window.addEventListener('pagehide', event => { if (!event.persisted) clearInterval(checkpointTimer); });

// Read-only diagnostics support real-browser verification; no state mutation or synthetic wins.
Object.defineProperty(window, 'restoreGame', { configurable: false, value: Object.freeze({ snapshot: () => structuredClone({
  navigation:mapUI.diagnostics(),
  ready, buildId: __PWA_BUILD_ID__, buildInfo: __BUILD_INFO__, phase: state?.phase ?? 'loading', paused: paused(), saving, error,
  player: state?.player ?? null, enemies: state?.enemies ?? [], progress: save, view: state ? getView(state) : null,
  tick:state?.tick??0, visitedPlaces:state?.visitedPlaces??[], regionId:state?.regionId, tactics:state?.tactics??null,
  heroCombat: state?.heroCombat ?? {}, heroHp: state?.heroHp ?? {}, result: state?.result ?? null,
  projectiles: state?.projectiles ?? [], pendingAttacks: state?.pendingHits ?? [], events: state?.events ?? [],
  renderer: renderer?.diagnostics() ?? null, controls: controls.diagnostics(), storage: store?.diagnostics() ?? null,
  audio: sound.diagnostics(), clock: { steps: clock.totalSteps, droppedMs: clock.totalDroppedMs }, lastCommit
}) }) });

async function boot(): Promise<void> {
  platform = await preparePlatform(() => show('update-note', true), () => {
    if (ready) fail(new PlatformError('build-mismatch', 'Версия игры изменилась. Закройте все окна RESTORE и откройте игру снова.'));
  }, phase => {
    const messages = {
      registration: 'Проверяем готовность игры…',
      installing: 'Загружаем файлы для первого запуска… Это может занять до двух минут.',
      activating: 'Завершаем подготовку игры…',
      'checking-version': 'Проверяем версию игры…',
      'taking-control': 'Открываем подготовленную игру…',
    };
    text('loading-message', messages[phase]);
  }, {
    canPrepare(){return ready&&!updateHold&&!disposed&&!error&&!saving&&!pending&&!queuedHeroId&&!queuedScoutAction&&!queuedEncounterId&&!!state&&['world','scout'].includes(state.phase);},
    async prepare() {
      if(!ready||updateHold||disposed||error||saving||pending||queuedHeroId||queuedScoutAction||queuedEncounterId||!state||!['world','scout'].includes(state.phase))return false;
      // Start the ordinary durable checkpoint before holding any further input.
      // An existing commit, battle or failed write vetoes this attempt.
      saveWorld();updateHold=true;resetInputs();sound.pause();updateUI();
      await commitTask;
      return !disposed&&!error&&!saving&&!pending&&!!state&&['world','scout'].includes(state.phase);
    },
    release(){if(!updateHold)return;updateHold=false;resetInputs();syncAudio();updateUI();},
    status(status){
      text('update-note',status==='saving'?'Сохраняем прогресс перед обновлением…':status==='updating'?'Открываем новую версию…':status==='blocked'?'Обновление ждёт завершения действий в других окнах игры.':'Новая версия готова. Обновим игру после боя и сохранения.');show('update-note',true);
    }
  });
  store = await openPersistence({ buildId: __PWA_BUILD_ID__, workerProof: platform.proof, dbName: regionMode ? 'restore-bestiary-v1' : trial ? gameContent.configId+'-v1' : labMode ? 'restore-hero-lab-v1' : factoryMode ? 'restore-factory-07-v1' : undefined, content: gameContent, config:ledger, allowMockCommerce: true,
    onBlocked: () => fail(new ProgressionError('closed', 'Закройте другое окно RESTORE, чтобы открыть сохранение.')),
    onVersionChange: () => fail(new ProgressionError('closed', 'Другая версия изменила хранилище.')) });
  await loadCurrent();
  commerce = createMockCommerce(store, 'demo');

  state = createState(gameContent, toProgressView(save!));
  renderer = createRenderer(element('game'), {
    getState: () => state!, isPaused: paused, factoryMode, unified: !factoryMode, fps: save!.settings.fps, directClips: save!.settings.directClips,
    onReady() {
      ready = true;
      if(save?.session?.attempt){
        saving=true;userPaused=true;show('loading',true);text('loading-message','Восстанавливаем незавершённый бой…');
        void resumeExisting().catch(fail).finally(()=>{saving=false;show('loading',false);syncAudio();updateUI();});return;
      }
      show('loading', false); resetInputs(); sound.resume(); updateUI();
      // Scene creation can precede the first presented frame by seconds.
      // Keep recovery information readable until the player actually interacts.
      if (startupNotice) {
        const message = startupNotice;
        startupNotice = '';
        text('notice', message);
        window.addEventListener('pointerdown', () => {
          if (element('notice').textContent === message) text('notice', '');
        }, { once: true, capture: true });
      }
      if(!factoryMode && gameContent.starter.heroIds.some(id=>!save!.heroes[id]))perform({type:'receive-starter-heroes'});
      // Explicit review-link selection becomes the ordinary saved visual preference.
      if (new URLSearchParams(location.search).get('combat') === 'direct' && !save!.settings.directClips) perform({ type: 'settings', settings: { ...save!.settings, directClips: true } });
    },
    onError: fail,
    onContextLost() { suspend(); text('pause-text', 'Графика была приостановлена. Дождитесь восстановления и продолжите.'); },
    onContextRestored() { text('pause-text', 'Изображение восстановлено. Можно продолжить.'); updateUI(); },
    onTarget(targetId) { if (inputEnabled() && state?.phase === 'arena' && command(state, { type: 'target', id: targetId }) && targetId) tips.select(); },
    onFrame(time) {
      if (!state) return;
      if (paused() || state.phase === 'scout' || state.phase === 'result') clock.reset(time);
      else clock.advance(time, dt => { if (!paused() && state && (state.phase === 'world' || state.phase === 'arena')) step(state, controls.consume(), dt, renderer!.moveActors); });
      for (const cue of combatCues.read(state, !paused())) sound.play(cue.kind, cue.tier, cue.id);
      if (state.phase !== 'result') resultRevealAt = 0;
      else if (!resultRevealAt) resultRevealAt = performance.now() + (state.result?.kind === 'retreat' ? 0 : 700);
      if (!state.practice&&state.phase === 'result' && !state.result?.committed && !pending && !saving && !error) finishEncounter();
      else if(state.phase==='arena'&&!paused())saveBattle();
      if (committedCue && !save?.settings.sound) committedCue = null;
      if (committedCue && !saving && !paused() && sound.diagnostics().status === 'running') { sound.play(committedCue); committedCue = null; }
      if (state.phase==='arena'||time - lastUI >= 80) { lastUI = time; updateUI(); }
      else if(!paused()&&save&&mapUI.moved(state))mapUI.update(state,false,renderer?.mapTextures(),save.session?.attempt?save.session.attempt.rewardTable:ledger.version);
    }
  });
}
void boot().catch(fail);

