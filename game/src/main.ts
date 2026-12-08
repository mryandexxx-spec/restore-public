import './style.css';
import { factoryContent, unifiedContent, factoryWeapon, factoryOutfit, isFactoryHero } from './factory-content.js';
import { DEFAULT_CONTENT, COMBAT_KIT, getDefinition } from './content.js';
import { createState, applyProgress, command, getCheckpoint, getView, step, type GameState } from './core.js';
import { DEMO_LEDGER, ProgressionError, applyAction, canonical, getUpgradeQuote, toProgressView, type CommitResult, type Operation, type SaveAction, type SaveSnapshot } from './progression.js';
import { openPersistence, type GameStore } from './persistence.js';
import { createMockCommerce } from './mock-commerce.js';
import type { CommercePort } from './commerce.js';
import { preparePlatform, proveActiveBuild, PlatformError, type PlatformHandle } from './pwa.js';
import { FixedClock } from './clock.js';
import { SoundPort } from './audio.js';
import { CombatCues } from './combat-cues.js';
import { Controls } from './input.js';
import { createRenderer, type RendererHandle } from './renderer.js';

const factoryMode = new URLSearchParams(location.search).get('combat') === 'factory';
const gameContent = factoryMode ? factoryContent(DEFAULT_CONTENT) : unifiedContent(DEFAULT_CONTENT);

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
text('build-label', 'Версия ' + __BUILD_INFO__.appVersion + ' · сборка ' + buildShort);
element('release-label').title = 'Версия ' + __BUILD_INFO__.appVersion + ' · сборка ' + __BUILD_INFO__.sourceSha;
const id = () => 'op-' + crypto.randomUUID();
let showPilotPortrait = new URLSearchParams(window.location.search).get('art') === 'pilot';
const clock = new FixedClock(), sound = new SoundPort(new URLSearchParams(location.search).get('sensory') === 'before'), combatCues = new CombatCues();
type Modal = 'collection' | 'workshop' | 'settings' | null;
type Pending = { operation: Operation; after(result: CommitResult): void; purchase: boolean };
let state: GameState | null = null, save: SaveSnapshot | null = null, store: GameStore | null = null;
let renderer: RendererHandle | null = null, platform: PlatformHandle | null = null, commerce: CommercePort | null = null;
let ready = false, disposed = false, saving = false, userPaused = false, modal: Modal = null;
let pending: Pending | null = null, error: { code: string; message: string } | null = null;
let queuedHeroId: string | null = null;
let queuedScoutAction: 'scout' | 'decline' | null = null;
let queuedEncounterId: string | null = null;
let lastCommit: { id: string; outcome: string; duplicate: boolean } | null = null;
let lastUI = 0, rosterSignature = '', upgradeSignature = '', squadSignature = '';
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let committedCue: string | null = null;
let resultRevealAt = 0, updateHold = false;
let commitTask:Promise<void> = Promise.resolve();

function backgroundCheckpoint(): boolean { return saving && pending?.operation.action.type === 'checkpoint' && state?.phase === 'world'; }
function paused(): boolean { return updateHold || userPaused || !!modal || document.hidden || !ready || !!error || (saving && !backgroundCheckpoint()) || disposed; }
function inputEnabled(): boolean { return !paused() && !!state && (state.phase === 'world' || state.phase === 'arena'); }
const controls = new Controls(element('joystick'), element('thumb'), inputEnabled, (skill, direction) => {
  if (!state) return; if (skill && direction) command(state, { type: 'aim', skill, direction }); else command(state, { type: 'cancel-aim' });
});
controls.bindAction(button('ability1'), 'ability1'); controls.bindAction(button('ability2'), 'ability2'); controls.bindAction(button('ultimate'), 'ultimate'); controls.bindAction(button('dodge'), 'dodge');

function notice(message: string): void {
  if (noticeTimer) clearTimeout(noticeTimer); text('notice', message); noticeTimer = setTimeout(() => text('notice', ''), 6500);
}
function resetInputs(): void { controls.clear(); clock.reset(); if(state)combatCues.reset(state); }
function syncAudio(): void {
  if (!save?.settings.sound) { void sound.setEnabled(false); return; }
  if (paused()) sound.pause(); else sound.resume();
}
function openModal(next: Modal): void {
  if (!ready || saving || error) return;
  modal = next; resetInputs(); syncAudio(); if (!paused() && save?.settings.sound) void sound.setEnabled(true);
  rosterSignature = upgradeSignature = ''; updateUI();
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
  if (state && state.phase !== 'arena') applyProgress(state, toProgressView(save));
}
async function executePending(): Promise<void> {
  if (!pending || saving || !store || !save || disposed) return;
  const current = pending, background = current.operation.action.type === 'checkpoint' && state?.phase === 'world';
  saving = true; error = null; show('error-panel', false);
  if (!background) { resetInputs(); if(current.operation.action.type!=='finish-encounter')sound.pause(); }
  updateUI();
  try {
    if (['equip', 'costume', 'squad'].includes(current.operation.action.type)) {
      // Check the ordinary domain action, then prepare its images before any
      // durable mutation. An unavailable offline outfit leaves the old save intact.
      const projected = applyAction(save, current.operation.action, gameContent).save;
      try { await renderer!.prepareAssets(toProgressView(projected)); }
      catch {
        pending = null; rosterSignature = '';
        notice('Не удалось загрузить этот образ. Подключитесь к интернету и попробуйте снова. Прежний выбор сохранён.');
        return;
      }
      if (disposed) return;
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
    renderer?.releasePreparedAssets();
    saving = false; if (!background) clock.reset(); syncAudio(); updateUI();
    // Keep a tap made during a background checkpoint. Submit it only after the
    // current ACK, through the ordinary guarded transaction with its new revision.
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
  pending = { operation: { id: id(), expectedRevision: save.revision, action: structuredClone(action) }, after, purchase };
  commitTask = executePending();
}
function checkpointChanged(): boolean { return !!state && !!save && canonical(getCheckpoint(state)) !== canonical(save.checkpoint); }
function saveWorld(): void {
  if (!canAct() || !state || !save || !['world', 'scout'].includes(state.phase) || !checkpointChanged()) return;
  perform({ type: 'checkpoint', checkpoint: getCheckpoint(state) });
}
function startEncounter(): void {
  if (state?.phase === 'scout' && state.encounterId && !userPaused && !modal && !document.hidden && canQueueScout()) { queuedEncounterId = state.encounterId; return; }
  if (!canAct() || !state || state.phase !== 'scout' || !state.encounterId) return;
  const sessionId = 'battle-' + crypto.randomUUID(), encounterId = state.encounterId;
  perform({ type: 'begin-encounter', sessionId, encounterId, checkpoint: getCheckpoint(state) }, result => {
    if (!state || result.save.session?.id !== sessionId || result.save.session.encounterId !== encounterId) throw new ProgressionError('session', 'Encounter changed before entry acknowledgement');
    applyProgress(state, toProgressView(result.save));
    if (!command(state, { type: 'enter' })) throw new ProgressionError('session', 'Committed encounter could not be entered');
    if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
    text('notice', '');
    modal = null; combatCues.reset(state); clock.reset();
  });
}
function finishEncounter(): void {
  if (!canAct() || !state?.result || state.result.committed || !save) return;
  const result = state.result;
  if (!save.session || save.session.encounterId !== result.encounterId) { fail(new ProgressionError('session', 'No matching saved encounter for this result')); return; }
  perform({ type: 'finish-encounter', sessionId: save.session.id, outcome: result.kind }, committed => {
    if (committed.save.session) throw new ProgressionError('conflict', 'Another encounter began before this result was acknowledged');
    applyCommitted(committed);
    if (result.kind === 'victory') committedCue = 'victory';
  });
}
function returnToWorld(): void {
  if (!canAct() || !state || !command(state, { type: 'return' })) return;
  modal = null; resetInputs(); saveWorld(); updateUI();
}
function navigateScout(action:'scout'|'decline'):void {
  queuedEncounterId=null;
  if(!state||userPaused||modal||document.hidden)return;
  // A checkpoint may begin between native pointer-down and click. Keep this
  // non-durable navigation intent until its ACK; never enter a battle or grant
  // anything here. Other pending operation types keep the existing guard.
  if(canQueueScout()){queuedScoutAction=action;return;}
  if(canAct()&&command(state,{type:action})){resetInputs();updateUI();}
}
function scout(): void { navigateScout('scout'); }
function swap(heroId: string): void {
  if (!state || (userPaused && modal !== 'collection')) return;
  if (canQueueHero()) { if (state.progress.squad.includes(heroId)) queuedHeroId = heroId; return; }
  if (!canAct()) return;
  if (state.phase === 'arena') { command(state, { type: 'swap', id: heroId }); updateUI(); return; }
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
  if (save.session) {
    const recovery = await store.execute({ id: id(), expectedRevision: save.revision, action: { type: 'finish-encounter', sessionId: save.session.id, outcome: 'interrupted' } });
    save = recovery.save; lastCommit = { id: recovery.receipt.id, outcome: recovery.receipt.outcome, duplicate: recovery.duplicate };
    notice('Незавершённый бой прерван. Вы вернулись к месту входа; прежний прогресс сохранён.');
  }
}
async function reconcile(): Promise<void> {
  if (saving || !store) return;
  saving = true; pending = null;
  try {
    await loadCurrent(); state = createState(gameContent, toProgressView(save!));
    error = null; modal = null; userPaused = false; combatCues.reset(state); show('error-panel', false);
    renderer?.setFps(save!.settings.fps); renderer?.resume(); notice('Подтверждённое сохранение загружено. Можно продолжать.');
  } catch (cause) { fail(cause); }
  finally { saving = false; resetInputs(); syncAudio(); updateUI(); }
}

function updateSquad(): void {
  if (!state || !save) return;
  const signature = state.progress.squad.join('|');
  if (signature !== squadSignature) {
    squadSignature = signature; element('squad').replaceChildren();
    for (const heroId of state.progress.squad) {
      const hero = getDefinition(gameContent.heroes, heroId), b = document.createElement('button');
      b.className = 'hero-button'; b.id = 'hero-' + heroId; b.dataset.hero = heroId;
      const name = document.createElement('span'); name.className = 'hero-name'; name.textContent = hero.name;
      const hp = document.createElement('span'); hp.className = 'hero-hp';
      const bar = document.createElement('span'); bar.className = 'hero-health';
      b.append(name, hp, bar); b.addEventListener('click', () => swap(heroId)); element('squad').append(b);
    }
  }
  for (const heroId of state.progress.squad) {
    const b = button('hero-' + heroId), hp = state.heroHp[heroId] ?? 0;
    const max = Math.round(getDefinition(gameContent.heroes, heroId).maxHp * (1 + 0.08 * (save.heroes[heroId]!.level - 1)));
    b.classList.toggle('active', state.activeHeroId === heroId); b.classList.toggle('dead', hp <= 0);
    b.setAttribute('aria-pressed', String(state.activeHeroId === heroId));
    b.disabled = !(canAct() || canQueueHero()) || state.phase === 'result' || !!modal || userPaused || (state.phase === 'arena' && (hp <= 0 || state.swapCooldown > 0));
    b.querySelector('.hero-hp')!.textContent = Math.ceil(hp) + '/' + max;
    (b.querySelector('.hero-health') as HTMLElement).style.width = Math.max(0, hp / max * 100) + '%';
  }
}
function renderRoster(): void {
  if (!save || !state) return;
  const signature = canonical([save.equipment, save.items, save.costumes ?? {}, save.checkpoint.squadIds, save.checkpoint.activeHeroId, saving]);
  if (signature === rosterSignature) return; rosterSignature = signature; element('roster').replaceChildren();
  if (!factoryMode && COMBAT_KIT.some(id => !save!.items['probe-' + id])) {
    const kit = document.createElement('button'); kit.id = 'receive-combat-kit'; kit.className = 'secondary'; kit.textContent = 'Взять луки и огненный посох'; kit.disabled = saving;
    kit.addEventListener('click', () => { if (canAct()) perform({ type: 'receive-combat-kit' }, result => { applyCommitted(result); notice('Набор оружия получен бесплатно. Выберите его для Стража или Следопыта.'); }); });
    element('roster').append(kit);
  }
  for (const hero of gameContent.heroes.filter(hero => !!save!.heroes[hero.id])) {
    const card = document.createElement('div'); card.className = 'roster-card'; card.dataset.hero = hero.id;
    const heading = document.createElement('h3'); heading.textContent = hero.name;
    const names = { blade: 'клинок', staff: 'посох', bow: 'лук' };
    const description = document.createElement('p'); description.textContent = hero.passive.name + ' · ' + hero.weaponKinds.map(kind => names[kind]).join(' / ') + ' · уровень ' + save.heroes[hero.id]!.level;
    const select = document.createElement('select'); select.id = 'equipment-' + hero.id; select.setAttribute('aria-label', 'Оружие: ' + hero.name); select.disabled = saving;
    for (const [itemId, item] of Object.entries(save.items)) {
      const definition = getDefinition(gameContent.weapons, item.definitionId), weapon = isFactoryHero(hero.id) ? factoryWeapon(definition) : definition; if (!hero.weaponKinds.includes(weapon.kind)) continue;
      const owner = Object.entries(save.equipment).find(([, equipped]) => equipped === itemId)?.[0];
      const option = document.createElement('option'); option.value = itemId;
      option.textContent = weapon.name + ' · ур. ' + item.level + (owner && owner !== hero.id ? ' · ' + getDefinition(gameContent.heroes, owner).name : owner ? ' · выбран' : ' · свободен');
      option.disabled = !!owner && owner !== hero.id; option.selected = save.equipment[hero.id] === itemId; select.append(option);
    }
    select.addEventListener('change', () => { if (!canAct()) return; perform({ type: 'equip', heroId: hero.id, itemId: select.value }, result => { applyCommitted(result); notice('Оружие сохранено.'); }); });
    const costume = document.createElement('select'); costume.id = 'costume-' + hero.id; costume.setAttribute('aria-label', 'Костюм: ' + hero.name); costume.disabled = saving;
    for (const look of hero.costumes ?? []) { const option = document.createElement('option'); option.value = look; option.textContent = isFactoryHero(hero.id) ? factoryOutfit(hero.id, look)[1] : look === 'forest' ? 'Лесной костюм' : 'Алый костюм'; option.selected = (save.costumes?.[hero.id] ?? 'forest') === look; costume.append(option); }
    costume.addEventListener('change', () => { if (canAct()) perform({ type: 'costume', heroId: hero.id, costume: costume.value as 'forest' | 'scarlet' }); });
    const actions = document.createElement('div'); actions.className = 'button-row';
    const choose = document.createElement('button'); choose.className = 'secondary'; choose.textContent = save.checkpoint.activeHeroId === hero.id ? 'Активный герой' : 'Выбрать героя';
    choose.disabled = saving || !save.checkpoint.squadIds.includes(hero.id); choose.addEventListener('click', () => swap(hero.id)); actions.append(choose);
    const member = document.createElement('button'); member.className = 'quiet'; const selected = save.checkpoint.squadIds.includes(hero.id); member.textContent = selected ? 'В отряде ✓' : 'Взять в отряд';
    member.disabled = saving || (selected && save.checkpoint.squadIds.length === 1) || (!selected && save.checkpoint.squadIds.length >= gameContent.combat.defaultSquadSize);
    member.addEventListener('click', () => {
      if (!save || !canAct()) return;
      const squadIds = selected ? save.checkpoint.squadIds.filter(h => h !== hero.id) : [...save.checkpoint.squadIds, hero.id];
      perform({ type: 'squad', squadIds, activeHeroId: squadIds.includes(save.checkpoint.activeHeroId) ? save.checkpoint.activeHeroId : squadIds[0]! });
    }); actions.append(member);
    if (showPilotPortrait && hero.id === 'vanguard') {
      const identity = document.createElement('div'); identity.className = 'roster-identity';
      const portrait = document.createElement('img'); portrait.className = 'roster-portrait';
      portrait.src = import.meta.env.BASE_URL + 'actors/guardian-portrait.webp';
      portrait.alt = 'Портрет героя «' + hero.name + '»'; portrait.width = 64; portrait.height = 64;
      portrait.decoding = 'async'; portrait.draggable = false;
      const copy = document.createElement('div'); copy.className = 'roster-identity-copy'; copy.append(heading, description);
      identity.append(portrait, copy); card.append(identity, select, actions);
    } else card.append(heading, description, select, actions);
    if (hero.costumes?.length) card.append(costume);
    const equipped = getDefinition(gameContent.weapons, save.items[save.equipment[hero.id]!]!.definitionId);
    if (equipped.kind !== 'blade') { const hint = document.createElement('p'); hint.textContent = 'Автоатака: 1 снаряд · первая способность: 2 · ульта: ' + (equipped.appearance === 'composite' ? 'серия из 3' : 'веер из 3') + ' · дальность ' + equipped.range; card.append(hint); }
    element('roster').append(card);
  }
}
function renderUpgrades(): void {
  if (!save || !state) return;
  const signature = canonical([save.items, save.balances, saving]); if (signature === upgradeSignature) return; upgradeSignature = signature;
  element('upgrade-items').replaceChildren();
  for (const [itemId, item] of Object.entries(save.items)) {
    const weapon = getDefinition(gameContent.weapons, item.definitionId), quote = getUpgradeQuote(save, itemId), owner = Object.entries(save.equipment).find(([, value]) => value === itemId)?.[0];
    const row = document.createElement('div'); row.className = 'upgrade-card'; row.dataset.item = itemId;
    const description = document.createElement('div'), heading = document.createElement('h3'), info = document.createElement('p');
    heading.textContent = weapon.name + ' · ур. ' + item.level; info.textContent = owner ? getDefinition(gameContent.heroes, owner).name : 'Свободный экземпляр'; description.append(heading, info);
    const improve = document.createElement('button'); improve.className = 'secondary'; improve.id = 'upgrade-' + itemId;
    improve.textContent = item.level >= DEMO_LEDGER.upgrade.maximumLevel ? 'Максимум' : '+' + 1 + ' · ' + quote.amount + ' ◇'; improve.disabled = saving || !quote.available;
    improve.addEventListener('click', () => {
      if (!state || !getView(state).canUpgrade) return;
      perform({ type: 'upgrade-item', itemId }, result => { applyCommitted(result); notice('Оружие улучшено. Изменение сохранено.'); });
    }); row.append(description, improve); element('upgrade-items').append(row);
  }
}
function updateUI(): void {
  if (!state || !save) return;
  const view = getView(state), combat = state.phase === 'arena', currentError = !!error;
  text('region-name', getDefinition(gameContent.regions, state.regionId).name); text('supplies', String(save.balances.supplies ?? 0));
  const next = view.nextEncounter;
  text('objective', next ? next.name : 'Долина оживает');
  text('objective-hint', next ? (view.canScout && view.encounter?.id === next.id ? 'Разведайте угрозу и решите, готовы ли войти.' : next.objective) : 'Используйте мастерскую и попробуйте другой стиль боя.');
  element('objective').parentElement!.hidden = combat || state.phase === 'result'; show('battle-top', combat); text('battle-name', view.encounter?.name ?? '');
  show('combat-actions', combat); show('world-help', !combat); show('explore', state.phase === 'world' && (view.canScout || !view.service));
  button('explore').disabled = !view.canScout || !(canAct()||canQueueScout()) || userPaused || !!modal;
  text('explore', view.canScout ? 'Разведать' + (state.progress.rewardedIds.includes(view.encounter!.rewardId) ? ' · повтор' : '') : 'Подойдите к цели');
  show('workshop-open', state.phase === 'world' && !!view.service); button('workshop-open').disabled = !canAct() || userPaused || !!modal;
  show('cancel-aim', !!view.aim); button('retreat').disabled = !canAct() || !!modal || userPaused;
  button('collection-open').disabled = !view.canEquip || !canAct() || userPaused;
  button('settings-open').disabled = !canAct();
  button('ability1').disabled = !view.canAbility1 || paused(); button('ability2').disabled = !view.canAbility2 || paused(); button('ultimate').disabled = !view.canUltimate || paused(); button('dodge').disabled = !combat || state.dodgeCharges <= 0 || paused();
  button('ability1').querySelector('span')!.textContent = view.hero.skills.ability1.name; button('ability2').querySelector('span')!.textContent = view.hero.skills.ability2.name;
  button('ability1').querySelector('small')!.textContent = view.cooldowns.ability1 > 0 ? view.cooldowns.ability1.toFixed(1) : 'I';
  button('ability2').querySelector('small')!.textContent = view.cooldowns.ability2 > 0 ? view.cooldowns.ability2.toFixed(1) : 'II';
  button('ultimate').querySelector('small')!.textContent = Math.floor(view.ultimate / view.ultimateMax * 100) + '%';
  text('dodge-count', String(view.dodgeCharges)); text('hp-label', Math.ceil(view.hp) + ' / ' + view.maxHp);
  updateSquad();
  show('scout-panel', state.phase === 'scout' && !modal && !currentError && !userPaused);
  if (state.phase === 'scout' && view.encounter) {
    const encounter = view.encounter, reward = getDefinition(gameContent.rewards, encounter.rewardId);
    text('scout-title', encounter.name); text('scout-enemies', 'Противники: ' + encounter.enemySpawns.map(e => getDefinition(gameContent.enemies, e.enemyId).name).join(', '));
    text('scout-threat', encounter.threat); text('scout-objective', encounter.objective);
    text('scout-reward', save.rewardedIds.includes(encounter.rewardId) ? 'Повторный бой без награды первого освобождения.' : 'Первое освобождение: +' + (reward.resources.supplies ?? 0) + ' припасов и восстановление места.');
    button('enter').disabled = !(canAct()||canQueueScout()); button('decline').disabled = !(canAct()||canQueueScout()); button('scout-prepare').disabled = !canAct();
  }
  show('result-panel', state.phase === 'result' && performance.now() >= resultRevealAt && !currentError && !modal && !userPaused);
  if (state.result) {
    const result = state.result, restored = getDefinition(gameContent.restorations, result.restorationId);
    text('result-title', result.kind === 'victory' ? result.committed ? 'Место снова живёт' : 'Победа — сохраняем результат' : result.kind === 'retreat' ? 'Возвращение к дороге' : 'Отряд отступил');
    text('result-text', result.kind === 'victory' ? result.committed ? restored.description : 'Подтверждаем награду и восстановление на устройстве.' : 'Награда за этот бой не начислена. Прежние достижения остались с вами.');
    text('result-reward', result.committed ? result.kind === 'victory' ? result.firstClear ? 'Получено ' + getDefinition(gameContent.rewards, result.rewardId).resources.supplies + ' припасов. Восстановление сохранено.' : 'Первая награда уже получена. Сохранённое восстановление осталось с вами.' : 'Результат сохранён. Следующий обычный бой начнётся с полным здоровьем.' : 'Записываем результат на устройство…');
    text('return', result.committed ? 'Вернуться в мир' : 'Сохраняем…'); button('return').disabled = !view.canReturn || !canAct();
  }
  show('collection-panel', modal === 'collection' && !currentError); show('workshop-panel', modal === 'workshop' && !currentError); show('settings-panel', modal === 'settings' && !currentError);
  show('pause-panel', userPaused && !modal && !currentError && ready); button('resume').disabled = saving || !!renderer?.diagnostics().contextLost;
  for (const name of ['collection-close','workshop-close','settings-close']) button(name).disabled = saving;
  if (modal === 'collection') renderRoster(); if (modal === 'workshop') renderUpgrades();
  if (modal === 'settings') {
    button('fps30').setAttribute('aria-pressed', String(save.settings.fps === 30)); button('fps60').setAttribute('aria-pressed', String(save.settings.fps === 60));
    text('sound', save.settings.sound ? 'Звук включён' : 'Звук выключен'); button('sound').setAttribute('aria-pressed', String(save.settings.sound));
    for (const name of ['fps30','fps60','sound']) button(name).disabled = saving;
    show('direct-clips', !factoryMode);
    text('direct-clips', save.settings.directClips ? 'Персонажи: новые клипы ✓' : 'Персонажи: включить новые клипы');
    button('direct-clips').disabled = saving || combat || state.phase === 'result';
    button('mock-grant').disabled = saving || combat || state.phase === 'result';
  }
}

button('explore').addEventListener('click', scout);
button('decline').addEventListener('click', () => navigateScout('decline'));
button('enter').addEventListener('click', startEncounter);
button('return').addEventListener('click', returnToWorld);
button('retreat').addEventListener('click', () => { if (canAct() && state && command(state, { type: 'retreat' })) { resetInputs(); finishEncounter(); updateUI(); } });
button('cancel-aim').addEventListener('click', () => controls.cancelAim());
button('collection-open').addEventListener('click', () => { if (state && getView(state).canEquip) openModal('collection'); });
button('scout-prepare').addEventListener('click', () => openModal('collection'));
button('collection-close').addEventListener('click', () => openModal(null));
button('workshop-open').addEventListener('click', () => { if (state && getView(state).canUpgrade) openModal('workshop'); });
button('workshop-close').addEventListener('click', () => openModal(null));
button('settings-open').addEventListener('click', () => openModal('settings'));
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
  if (!save || !state || state.phase === 'arena' || state.phase === 'result') return;
  const directClips = !save.settings.directClips;
  perform({ type: 'settings', settings: { ...save.settings, directClips } }, result => {
    applyCommitted(result); const url = new URL(location.href); url.searchParams.set('combat', directClips ? 'direct' : 'classic'); if (directClips) url.searchParams.set('art', 'pilot'); location.assign(url.href);
  });
});
button('mock-grant').addEventListener('click', () => {
  if (!state || state.phase === 'arena' || state.phase === 'result') return;
  perform({ type: 'mock-purchase', offerId: 'demo-supplies' }, result => { applyCommitted(result); notice('Тестовые припасы получены. Денег не списано.'); }, true);
});
button('resume').addEventListener('click', () => { if (error || saving || renderer?.diagnostics().contextLost) return; userPaused = false; resetInputs(); renderer?.resume(); sound.resume(); if (save?.settings.sound) void sound.setEnabled(true); updateUI(); });
button('retry').addEventListener('click', () => { void executePending(); });
button('reconcile').addEventListener('click', () => { void reconcile(); });
button('reload').addEventListener('click', () => location.reload());
window.addEventListener('keydown', event => { if (event.key.toLowerCase() === 'e' && !(event.target instanceof Element && event.target.closest('input,select,textarea'))) { event.preventDefault(); scout(); } });
function unlockAudio(): void { if (save?.settings.sound && !paused()) { sound.resume(); void sound.setEnabled(true); } }
document.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
document.addEventListener('keydown', unlockAudio, { capture: true });
function suspend(): void {
  if (!ready || disposed) return; queuedEncounterId=null;userPaused = true; resetInputs(); sound.pause(); saveWorld(); updateUI();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { suspend(); renderer?.pause(); } else { renderer?.resume(); clock.reset(); updateUI(); } });
window.addEventListener('blur', suspend);
window.addEventListener('pagehide', event => { suspend(); if (!event.persisted) { disposed = true; platform?.destroy(); controls.destroy(); sound.destroy(); renderer?.destroy(); store?.close(); } });
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
window.addEventListener('error', event => fail(event.error ?? new Error(event.message)));
window.addEventListener('unhandledrejection', event => { event.preventDefault(); fail(event.reason); });
const checkpointTimer = setInterval(saveWorld, 10000);
window.addEventListener('pagehide', event => { if (!event.persisted) clearInterval(checkpointTimer); });

// Read-only diagnostics support real-browser verification; no state mutation or synthetic wins.
Object.defineProperty(window, 'restoreGame', { configurable: false, value: Object.freeze({ snapshot: () => structuredClone({
  ready, buildId: __PWA_BUILD_ID__, buildInfo: __BUILD_INFO__, phase: state?.phase ?? 'loading', paused: paused(), saving, error,
  player: state?.player ?? null, enemies: state?.enemies ?? [], progress: save, view: state ? getView(state) : null,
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
  store = await openPersistence({ buildId: __PWA_BUILD_ID__, workerProof: platform.proof, dbName: factoryMode ? 'restore-factory-07-v1' : undefined, content: gameContent, allowMockCommerce: true,
    onBlocked: () => fail(new ProgressionError('closed', 'Закройте другое окно RESTORE, чтобы открыть сохранение.')),
    onVersionChange: () => fail(new ProgressionError('closed', 'Другая версия изменила хранилище.')) });
  await loadCurrent();
  commerce = createMockCommerce(store, 'demo');
  showPilotPortrait ||= save!.settings.directClips === true;
  state = createState(gameContent, toProgressView(save!));
  renderer = createRenderer(element('game'), {
    getState: () => state!, isPaused: paused, factoryMode, unified: !factoryMode, fps: save!.settings.fps, directClips: save!.settings.directClips,
    onReady() {
      ready = true; show('loading', false); resetInputs(); sound.resume(); updateUI();
      if(!factoryMode && gameContent.starter.heroIds.some(id=>!save!.heroes[id]))perform({type:'receive-starter-heroes'});
      // Explicit review-link selection becomes the ordinary saved visual preference.
      if (new URLSearchParams(location.search).get('combat') === 'direct' && !save!.settings.directClips) perform({ type: 'settings', settings: { ...save!.settings, directClips: true } });
    },
    onError: fail,
    onContextLost() { suspend(); text('pause-text', 'Графика была приостановлена. Дождитесь восстановления и продолжите.'); },
    onContextRestored() { text('pause-text', 'Изображение восстановлено. Можно продолжить.'); updateUI(); },
    onTarget(targetId) { if (inputEnabled() && state?.phase === 'arena') command(state, { type: 'target', id: targetId }); },
    onFrame(time) {
      if (!state) return;
      if (paused() || state.phase === 'scout' || state.phase === 'result') clock.reset(time);
      else clock.advance(time, dt => { if (!paused() && state && (state.phase === 'world' || state.phase === 'arena')) step(state, controls.consume(), dt, renderer!.moveActors); });
      for (const cue of combatCues.read(state, !paused())) sound.play(cue.kind, cue.tier, cue.id);
      if (state.phase !== 'result') resultRevealAt = 0;
      else if (!resultRevealAt) resultRevealAt = performance.now() + (state.result?.kind === 'retreat' ? 0 : 700);
      if (state.phase === 'result' && !state.result?.committed && !pending && !saving && !error) finishEncounter();
      if (committedCue && !save?.settings.sound) committedCue = null;
      if (committedCue && !saving && !paused() && sound.diagnostics().status === 'running') { sound.play(committedCue); committedCue = null; }
      if (time - lastUI >= 80) { lastUI = time; updateUI(); }
    }
  });
}
void boot().catch(fail);

