import {encounterUnlocked} from './content.js';
import { DEFAULT_CONTENT, COMBAT_KIT, canApproachEncounter, canStand, getDefinition, getWorldZone, validId, validateContent, type Content, type Costume, type ProgressView, type Vec2 } from './content.js';

/** Durable game rules. No browser, renderer, payment SDK or storage dependency. */
export const SAVE_SCHEMA = 2;
export type GameErrorCode = 'invalid' | 'corrupt' | 'future-schema' | 'content-mismatch' | 'conflict' | 'mismatch' | 'balance' | 'reservation' | 'equipment' | 'busy' | 'session' | 'closed' | 'storage' | 'stale-build' | 'mock-disabled';
export class ProgressionError extends Error {
  constructor(public readonly code: GameErrorCode, message: string, cause?: unknown) { super(message, { cause }); this.name = 'ProgressionError'; }
}
export interface Checkpoint { regionId: string; point: Vec2; activeHeroId: string; squadIds: string[] }
export interface Settings { fps: 30 | 60; sound: boolean; directClips?: boolean }
export interface OwnedHero { level: number }
export interface OwnedItem { definitionId: string; level: number }
export interface Reservation { resourceId: string; amount: number; status: 'reserved' | 'committed' | 'refunded' }
export interface EncounterSession { id: string; encounterId: string; checkpoint: Checkpoint }
/** Reserved contracts for later systems: no summon or expedition settlement action in this build. */
export interface TargetCounter { targetId: string; count: number }
export interface CollectionCounters { pity: Record<string, number>; target: Record<string, TargetCounter> }
export interface ExpeditionRun { id: string; formatId: string; stage: number; temporaryResources: Record<string, number>; temporaryEffects: string[] }
export interface SaveSnapshot {
  schema: 2; contentFamilyId: string; contentVersion: number; configId: string; configVersion: number;
  revision: number; savedAt: number; checkpoint: Checkpoint; settings: Settings;
  heroes: Record<string, OwnedHero>; items: Record<string, OwnedItem>; equipment: Record<string, string>;
  restoredIds: string[]; rewardedIds: string[]; balances: Record<string, number>; reservations: Record<string, Reservation>;
  session: EncounterSession | null; counters: CollectionCounters; expedition: null;
  costumes?: Record<string, Costume>;
}
export interface LedgerConfig {
  id: string; version: number;
  resources: { id: string; initialAmount: number; introducedVersion?: number }[];
  upgrade: { resourceId: string; costPerLevel: number; maximumLevel: number };
  mockOffers: { id: string; resourceId: string; amount: number }[];
}
/** Public demonstrator values only. They are not prices or the production economy. */
export const DEMO_LEDGER: LedgerConfig = {
  id: 'foundation-demo-ledger', version: 1,
  resources: [{ id: 'supplies', initialAmount: 0 }],
  upgrade: { resourceId: 'supplies', costPerLevel: 3, maximumLevel: 5 },
  mockOffers: [{ id: 'demo-supplies', resourceId: 'supplies', amount: 4 }]
};
export type SaveAction =
  | { type: 'receive-combat-kit' }
  | { type: 'receive-starter-heroes' }
  | { type: 'costume'; heroId: string; costume: Costume }
  | { type: 'checkpoint'; checkpoint: Checkpoint }
  | { type: 'begin-encounter'; sessionId: string; encounterId: string; checkpoint: Checkpoint }
  | { type: 'finish-encounter'; sessionId: string; outcome: 'victory' | 'defeat' | 'retreat' | 'interrupted' }
  | { type: 'equip'; heroId: string; itemId: string | null }
  | { type: 'squad'; squadIds: string[]; activeHeroId: string }
  | { type: 'upgrade-item'; itemId: string }
  | { type: 'reserve'; reservationId: string; resourceId: string; amount: number }
  | { type: 'settle'; reservationId: string; outcome: 'commit' | 'refund' }
  | { type: 'settings'; settings: Settings }
  | { type: 'mock-purchase'; offerId: string };
export interface Operation { id: string; expectedRevision: number; action: SaveAction }
export interface Receipt { id: string; payload: string; revision: number; outcome: string; committedAt: number }
export interface CommitResult { save: SaveSnapshot; receipt: Receipt; duplicate: boolean }

type Data = Record<string, unknown>;
export const record = (value: unknown): value is Data => value !== null && typeof value === 'object' && !Array.isArray(value);
export const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
export const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
export function fail(code: GameErrorCode, message: string): never { throw new ProgressionError(code, message); }
export function checkId(value: unknown): asserts value is string { if (!validId(value)) fail('invalid', 'Invalid stable ID'); }
export function timestamp(now: unknown): asserts now is number { if (!integer(now)) fail('invalid', 'Invalid wall-clock timestamp'); }
export function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (record(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return fail('invalid', 'Operation must contain finite JSON values');
}
function uniqueIds(value: unknown): value is string[] { return Array.isArray(value) && value.every(validId) && new Set(value).size === value.length; }
function positiveInteger(value: unknown): value is number { return integer(value) && value > 0; }
function validateSettings(value: unknown): asserts value is Settings {
  if (!record(value) || (value.fps !== 30 && value.fps !== 60) || typeof value.sound !== 'boolean' || (value.directClips !== undefined && typeof value.directClips !== 'boolean')) fail('corrupt', 'Malformed preferences');
}
export function validateConfig(config: LedgerConfig, content: Content = DEFAULT_CONTENT): void {
  if (!config || !validId(config.id) || !positiveInteger(config.version) || !Array.isArray(config.resources) || !config.resources.length) fail('invalid', 'Invalid ledger configuration');
  const resources = new Set<string>();
  for (const resource of config.resources) {
    if (!resource || !validId(resource.id) || resources.has(resource.id) || !integer(resource.initialAmount) || !positiveInteger(resource.introducedVersion ?? 1) || (resource.introducedVersion ?? 1) > config.version) fail('invalid', 'Invalid resource definition');
    resources.add(resource.id);
  }
  if (!config.upgrade || !resources.has(config.upgrade.resourceId) || !positiveInteger(config.upgrade.costPerLevel) || !positiveInteger(config.upgrade.maximumLevel)) fail('invalid', 'Invalid upgrade configuration');
  const offers = new Set<string>();
  if (!Array.isArray(config.mockOffers)) fail('invalid', 'Invalid mock offers');
  for (const offer of config.mockOffers) {
    if (!offer || !validId(offer.id) || offers.has(offer.id) || !resources.has(offer.resourceId) || !positiveInteger(offer.amount)) fail('invalid', 'Invalid mock offer');
    offers.add(offer.id);
  }
  for (const reward of content.rewards) for (const [resourceId, amount] of Object.entries(reward.resources)) {
    if (!resources.has(resourceId) || !integer(amount)) fail('invalid', 'Reward uses unavailable resource');
  }
}
function validateSquad(squad: unknown, active: unknown, heroes: Record<string, OwnedHero>, content: Content): asserts squad is string[] {
  if (!uniqueIds(squad) || !squad.length || squad.length > content.combat.defaultSquadSize || !validId(active) || !squad.includes(active) || squad.some(id => !own(heroes, id))) fail('corrupt', 'Invalid owned squad');
}
export function validateCheckpoint(value: unknown, content: Content, save: Pick<SaveSnapshot, 'heroes' | 'restoredIds'>): asserts value is Checkpoint {
  if (!record(value) || !validId(value.regionId) || !record(value.point) || typeof value.point.x !== 'number' || typeof value.point.y !== 'number') fail('corrupt', 'Malformed world checkpoint');
  if (!content.regions.some(region => region.id === value.regionId)) fail('content-mismatch', 'Saved region is unavailable');
  validateSquad(value.squadIds, value.activeHeroId, save.heroes, content);
  const zone = getWorldZone(content, value.regionId, save.restoredIds);
  if (!canStand({ x: value.point.x, y: value.point.y }, 18, zone.walls, zone.bounds)) fail('content-mismatch', 'Saved world point is obstructed or unavailable');
}
function validateEquipment(save: Pick<SaveSnapshot, 'heroes' | 'items' | 'equipment'>, content: Content): void {
  const equipped = new Set<string>();
  for (const [heroId, itemId] of Object.entries(save.equipment)) {
    if (!own(save.heroes, heroId) || !validId(itemId) || !own(save.items, itemId) || equipped.has(itemId)) fail('corrupt', 'Equipment ownership is invalid');
    const hero = getDefinition(content.heroes, heroId), weapon = getDefinition(content.weapons, save.items[itemId]!.definitionId);
    if (!hero.weaponKinds.includes(weapon.kind)) fail('corrupt', 'Equipped weapon is incompatible');
    equipped.add(itemId);
  }
}
function readySquad(save: SaveSnapshot): void {
  if (save.checkpoint.squadIds.some(heroId => !own(save.equipment, heroId))) fail('equipment', 'Equip every selected hero before entering combat');
}
function copyCheckpoint(value: Checkpoint): Checkpoint {
  return { regionId: value.regionId, point: { x: value.point.x, y: value.point.y }, activeHeroId: value.activeHeroId, squadIds: [...value.squadIds] };
}
export function validateSave(value: unknown, content: Content = DEFAULT_CONTENT, config: LedgerConfig = DEMO_LEDGER): asserts value is SaveSnapshot {
  if (!record(value)) fail('corrupt', 'Save is missing or malformed');
  if (integer(value.schema) && value.schema > SAVE_SCHEMA) fail('future-schema', 'Save requires a newer application');
  if (value.schema !== SAVE_SCHEMA) fail('corrupt', 'Unsupported save schema');
  if (value.contentFamilyId !== content.configId || value.configId !== config.id) fail('content-mismatch', 'Save belongs to a different content or economy family');
  if (!positiveInteger(value.contentVersion) || !positiveInteger(value.configVersion) || value.contentVersion > content.configVersion || value.configVersion > config.version) fail('content-mismatch', 'Save needs a newer compatible configuration');
  if (!integer(value.revision) || !integer(value.savedAt) || !record(value.heroes) || !Object.keys(value.heroes).length || !record(value.items) || !Object.keys(value.items).length || !record(value.equipment)) fail('corrupt', 'Malformed progression record');
  for (const [id, hero] of Object.entries(value.heroes)) {
    if (!validId(id) || !record(hero) || !positiveInteger(hero.level)) fail('corrupt', 'Invalid owned hero');
    if (!content.heroes.some(definition => definition.id === id)) fail('content-mismatch', 'Owned hero definition is unavailable');
  }
  for (const [id, item] of Object.entries(value.items)) {
    if (!validId(id) || !record(item) || !positiveInteger(item.level) || !validId(item.definitionId)) fail('corrupt', 'Invalid owned item');
    if (!content.weapons.some(definition => definition.id === item.definitionId)) fail('content-mismatch', 'Owned weapon definition is unavailable');
  }
  if (!uniqueIds(value.restoredIds) || !uniqueIds(value.rewardedIds)) fail('corrupt', 'Invalid restoration or reward ownership');
  if (value.restoredIds.some(id => !content.restorations.some(definition => definition.id === id)) || value.rewardedIds.some(id => !content.rewards.some(definition => definition.id === id))) fail('content-mismatch', 'Saved restoration or reward definition is unavailable');
  const restored = value.restoredIds, rewarded = value.rewardedIds;
  if (restored.some(id => !content.encounters.some(e => e.restorationId === id && rewarded.includes(e.rewardId))) || rewarded.some(id => !content.encounters.some(e => e.rewardId === id && restored.includes(e.restorationId)))) fail('corrupt', 'Restoration and first-clear reward ownership disagree');
  const save = value as unknown as SaveSnapshot;
  if (value.costumes !== undefined) {
    if (!record(value.costumes)) fail('corrupt', 'Malformed costumes');
    for (const [heroId, costume] of Object.entries(value.costumes)) if (!own(save.heroes, heroId) || !getDefinition(content.heroes, heroId).costumes?.includes(costume as Costume)) fail('corrupt', 'Unavailable costume');
  }
  validateEquipment(save, content); validateCheckpoint(value.checkpoint, content, save); validateSettings(value.settings); readySquad(save);
  if (!record(value.balances) || !record(value.reservations)) fail('corrupt', 'Ledger is missing');
  for (const [id, amount] of Object.entries(value.balances)) {
    if (!validId(id) || !config.resources.some(resource => resource.id === id)) fail('content-mismatch', 'Saved resource is unavailable');
    if (!integer(amount)) fail('corrupt', 'Balance must be a nonnegative safe integer');
  }
  for (const resource of config.resources) if ((resource.introducedVersion ?? 1) <= value.configVersion && !own(value.balances, resource.id)) fail('corrupt', 'Required resource balance is missing');
  for (const [id, reservation] of Object.entries(value.reservations)) {
    if (!validId(id) || !record(reservation) || typeof reservation.resourceId !== 'string' || !config.resources.some(resource => resource.id === reservation.resourceId) || !positiveInteger(reservation.amount) || !['reserved', 'committed', 'refunded'].includes(String(reservation.status))) fail('corrupt', 'Invalid resource reservation');
  }
  if (value.session !== null) {
    const session = value.session;
    if (!record(session) || !validId(session.id) || !validId(session.encounterId)) fail('corrupt', 'Malformed encounter session');
    const encounter = content.encounters.find(e => e.id === session.encounterId);
    if (!encounter) fail('content-mismatch', 'Active encounter is unavailable');
    validateCheckpoint(session.checkpoint, content, save);
    if (session.checkpoint.regionId !== encounter.regionId || canonical(session.checkpoint) !== canonical(save.checkpoint)) fail('corrupt', 'Encounter return point and world checkpoint disagree');
    readySquad(save);
  }
  if (!record(value.counters) || !record(value.counters.pity) || !record(value.counters.target)) fail('corrupt', 'Collection counters are missing');
  for (const [id, count] of Object.entries(value.counters.pity)) if (!validId(id) || !integer(count)) fail('corrupt', 'Invalid independent pity counter');
  for (const [id, counter] of Object.entries(value.counters.target)) if (!validId(id) || !record(counter) || !validId(counter.targetId) || !integer(counter.count)) fail('corrupt', 'Invalid independent target counter');
  if (value.expedition !== null) fail('content-mismatch', 'This build cannot resume an expedition; its data is preserved');
}
export function initialSave(content: Content = DEFAULT_CONTENT, config: LedgerConfig = DEMO_LEDGER, now = Date.now()): SaveSnapshot {
  validateContent(content); validateConfig(config, content); timestamp(now);
  const heroes: Record<string, OwnedHero> = {}, items: Record<string, OwnedItem> = {}, equipment: Record<string, string> = {};
  for (const heroId of content.starter.heroIds) heroes[heroId] = { level: 1 };
  for (const [heroId, weaponId] of Object.entries(content.starter.equipment)) {
    const itemId = 'starter-' + heroId; checkId(itemId);
    items[itemId] = { definitionId: weaponId, level: 1 }; equipment[heroId] = itemId;
  }
  for (const weaponId of content.starter.spareWeaponIds) { const itemId = 'spare-' + weaponId; checkId(itemId); items[itemId] = { definitionId: weaponId, level: 1 }; }
  const squadIds = [...content.starter.squadIds], region = getDefinition(content.regions, content.startRegionId);
  const save: SaveSnapshot = {
    schema: SAVE_SCHEMA, contentFamilyId: content.configId, contentVersion: content.configVersion, configId: config.id, configVersion: config.version,
    revision: 0, savedAt: now, checkpoint: { regionId: region.id, point: { ...region.zone.spawn }, activeHeroId: squadIds[0]!, squadIds },
    settings: { fps: 60, sound: true }, heroes, items, equipment, restoredIds: [], rewardedIds: [],
    balances: Object.fromEntries(config.resources.map(resource => [resource.id, resource.initialAmount])), reservations: {}, session: null,
    counters: { pity: {}, target: {} }, expedition: null
  };
  validateSave(save, content, config); return save;
}
/** The schema-1 predecessor is a synthetic migration fixture, never a deployed game or qualify save. */
export function migrateSave(value: unknown, content: Content = DEFAULT_CONTENT, config: LedgerConfig = DEMO_LEDGER): { save: SaveSnapshot; migrated: boolean } {
  if(record(value)&&value.schema===SAVE_SCHEMA&&typeof value.contentVersion==='number'&&value.contentVersion<content.configVersion&&content.regions.some(r=>r.previousGeometry?.some(g=>g.version===value.contentVersion))) {
    // Validate the ENTIRE old record against the explicitly retained old geometry
    // before relocating anything. This is not a general corrupt-save repair.
    const previous=structuredClone(content);
    for(const region of previous.regions){const old=region.previousGeometry?.find(g=>g.version===value.contentVersion);if(old){region.zone=old.zone;region.gates=old.gates;}}
    validateSave(value,previous,config);
    if(value.revision===Number.MAX_SAFE_INTEGER)fail('invalid','Save revision overflow');
    const save=structuredClone(value) as unknown as SaveSnapshot;
    const checkpoint=save.checkpoint,zone=getWorldZone(content,checkpoint.regionId,save.restoredIds);
    if(!canStand(checkpoint.point,18,zone.walls,zone.bounds)) {
      const old=checkpoint.point;let safe:Vec2|null=null;
      for(let radius=2;radius<=256&&!safe;radius+=2)for(let angle=0;angle<32;angle++) {
        const p={x:old.x+Math.cos(angle*Math.PI/16)*radius,y:old.y+Math.sin(angle*Math.PI/16)*radius};
        if(canStand(p,18,zone.walls,zone.bounds)){safe=p;break;}
      }
      if(!safe)fail('content-mismatch','No nearby safe shore for the recorded geometry transition');
      checkpoint.point=safe;
      if(save.session)save.session.checkpoint=copyCheckpoint(checkpoint);
    }
    save.contentVersion=content.configVersion;save.revision+=1;
    validateSave(save,content,config);return{save,migrated:true};
  }
  if (!record(value) || value.schema !== 1) { validateSave(value, content, config); return { save: value, migrated: false }; }
  if (!integer(value.revision) || value.revision === Number.MAX_SAFE_INTEGER || own(value, 'counters')) fail('corrupt', 'Malformed legacy save');
  const migrated: unknown = { ...value, schema: SAVE_SCHEMA, revision: value.revision + 1, counters: { pity: {}, target: {} } };
  validateSave(migrated, content, config); return { save: migrated, migrated: true };
}
export function toProgressView(save: SaveSnapshot): ProgressView {
  return structuredClone({ regionId: save.checkpoint.regionId, point: save.checkpoint.point, squad: save.checkpoint.squadIds, activeHeroId: save.checkpoint.activeHeroId, heroes: save.heroes, items: save.items, equipment: save.equipment, restoredIds: save.restoredIds, rewardedIds: save.rewardedIds, ...(save.costumes ? { costumes: save.costumes } : {}) });
}
export function elapsedSince(savedAt: number, now = Date.now(), maximumMs = 86_400_000): { rawMs: number; elapsedMs: number; reason: 'normal' | 'clock-backward' | 'clamped' } {
  timestamp(savedAt); timestamp(now); timestamp(maximumMs);
  const rawMs = now - savedAt;
  return { rawMs, elapsedMs: Math.max(0, Math.min(maximumMs, rawMs)), reason: rawMs < 0 ? 'clock-backward' : rawMs > maximumMs ? 'clamped' : 'normal' };
}
/** A time boundary helper only. It never advances counters, grants resources or simulates offline combat. */
export function resetWindow(now: number, durationMs: number, offsetMs = 0): number {
  timestamp(now); if (!positiveInteger(durationMs) || !integer(offsetMs) || offsetMs >= durationMs) fail('invalid', 'Invalid reset window');
  return Math.floor((now - offsetMs) / durationMs);
}
function credit(save: SaveSnapshot, resourceId: string, amount: number): void {
  const next = (save.balances[resourceId] ?? 0) + amount;
  if (!integer(next)) fail('balance', 'Resource arithmetic overflow'); save.balances[resourceId] = next;
}
function idle(save: SaveSnapshot): void { if (save.session || save.expedition) fail('busy', 'Collection changes require returning from combat'); }
export function getUpgradeQuote(save: SaveSnapshot, itemId: string, config: LedgerConfig = DEMO_LEDGER): { resourceId: string; amount: number; nextLevel: number; available: boolean } {
  checkId(itemId); const item = own(save.items, itemId) ? save.items[itemId] : undefined;
  if (!item) fail('equipment', 'Upgrade requires an owned item');
  const amount = config.upgrade.costPerLevel * item.level;
  if (!positiveInteger(amount) || !positiveInteger(item.level + 1)) fail('balance', 'Upgrade arithmetic overflow');
  return { resourceId: config.upgrade.resourceId, amount, nextLevel: item.level + 1, available: item.level < config.upgrade.maximumLevel && (save.balances[config.upgrade.resourceId] ?? 0) >= amount };
}
/** Applies one command to a copy. Adapter adds revision/time and writes save+receipt atomically. */
export function applyAction(current: SaveSnapshot, action: SaveAction, content: Content = DEFAULT_CONTENT, config: LedgerConfig = DEMO_LEDGER, mockAllowed = false): { save: SaveSnapshot; outcome: string } {
  validateSave(current, content, config);
  if (!record(action) || typeof action.type !== 'string') fail('invalid', 'Unknown progression action');
  const save = structuredClone(current);
  // Compatible resource additions start at zero on an existing save, never at the new-game grant.
  for (const resource of config.resources) if (!own(save.balances, resource.id)) save.balances[resource.id] = 0;
  save.contentVersion = content.configVersion; save.configVersion = config.version;
  let outcome: string;
  switch (action.type) {
    case 'receive-starter-heroes': {
      idle(save);let added=0;
      for(const heroId of content.starter.heroIds) if(!own(save.heroes,heroId)) {
        const definitionId=content.starter.equipment[heroId]!,itemId='starter-'+heroId;
        if(own(save.items,itemId))fail('conflict','Starter item ID is occupied');
        save.heroes[heroId]={level:1};save.items[itemId]={definitionId,level:1};save.equipment[heroId]=itemId;added++;
      }
      outcome=added?'starter-heroes-received':'starter-heroes-already-owned';break;
    }
    case 'receive-combat-kit': {
      idle(save);
      let added = 0;
      for (const definitionId of COMBAT_KIT) {
        getDefinition(content.weapons, definitionId);
        const itemId = 'probe-' + definitionId, previous = save.items[itemId];
        if (previous && previous.definitionId !== definitionId) fail('conflict', 'Combat kit instance ID is already occupied');
        if (!previous) { save.items[itemId] = { definitionId, level: 1 }; added++; }
      }
      outcome = added ? 'combat-kit-received' : 'combat-kit-already-owned'; break;
    }
    case 'costume': {
      idle(save); checkId(action.heroId);
      if (!own(save.heroes, action.heroId) || !getDefinition(content.heroes, action.heroId).costumes?.includes(action.costume)) fail('equipment', 'Costume is unavailable for this hero');
      (save.costumes ??= {})[action.heroId] = action.costume; outcome = 'costume'; break;
    }
    case 'checkpoint':
      idle(save); validateCheckpoint(action.checkpoint, content, save);
      save.checkpoint = copyCheckpoint(action.checkpoint); outcome = 'checkpoint'; break;
    case 'begin-encounter': {
      idle(save); checkId(action.sessionId); checkId(action.encounterId); validateCheckpoint(action.checkpoint, content, save);
      const encounter = content.encounters.find(e => e.id === action.encounterId);
      if (!encounter || encounter.regionId !== action.checkpoint.regionId) fail('content-mismatch', 'Encounter is unavailable in this region');
      if (!encounterUnlocked(encounter,save.restoredIds)) fail('session','Complete the road prerequisites first');
      if (!canApproachEncounter(action.checkpoint.point, encounter)) fail('session', 'Move to the encounter before entering');
      save.checkpoint = copyCheckpoint(action.checkpoint); readySquad(save);
      save.session = { id: action.sessionId, encounterId: encounter.id, checkpoint: copyCheckpoint(save.checkpoint) }; outcome = 'encounter-entered'; break;
    }
    case 'finish-encounter': {
      checkId(action.sessionId);
      if (!['victory', 'defeat', 'retreat', 'interrupted'].includes(action.outcome)) fail('invalid', 'Invalid encounter outcome');
      if (!save.session || save.session.id !== action.sessionId) fail('session', 'No matching active encounter');
      const encounter = getDefinition(content.encounters, save.session.encounterId);
      save.checkpoint = structuredClone(save.session.checkpoint);
      if (action.outcome === 'victory') {
        if (save.rewardedIds.includes(encounter.rewardId)) outcome = 'already-claimed';
        else {
          const reward = getDefinition(content.rewards, encounter.rewardId);
          for (const [resourceId, amount] of Object.entries(reward.resources)) credit(save, resourceId, amount);
          save.rewardedIds.push(reward.id); if (!save.restoredIds.includes(encounter.restorationId)) save.restoredIds.push(encounter.restorationId);
          outcome = 'first-clear';
        }
      } else outcome = 'encounter-' + action.outcome;
      save.session = null; break;
    }
    case 'equip': {
      idle(save); checkId(action.heroId);
      if (!own(save.heroes, action.heroId)) fail('equipment', 'Hero is not owned');
      if (action.itemId === null) {
        if (save.checkpoint.squadIds.includes(action.heroId)) fail('equipment', 'Choose another owned weapon or remove this hero from the squad before unequipping');
        delete save.equipment[action.heroId]; outcome = 'unequipped'; break;
      }
      checkId(action.itemId);
      const item = own(save.items, action.itemId) ? save.items[action.itemId] : undefined;
      if (!item) fail('equipment', 'Item is not owned');
      const hero = getDefinition(content.heroes, action.heroId), weapon = getDefinition(content.weapons, item.definitionId);
      if (!hero.weaponKinds.includes(weapon.kind)) fail('equipment', 'Weapon is incompatible with hero');
      if (Object.entries(save.equipment).some(([heroId, itemId]) => heroId !== action.heroId && itemId === action.itemId)) fail('equipment', 'This instance is equipped by another hero');
      save.equipment[action.heroId] = action.itemId; outcome = 'equipped'; break;
    }
    case 'squad':
      idle(save); validateSquad(action.squadIds, action.activeHeroId, save.heroes, content);
      save.checkpoint.squadIds = [...action.squadIds]; save.checkpoint.activeHeroId = action.activeHeroId; readySquad(save); outcome = 'squad'; break;
    case 'upgrade-item': {
      idle(save);
      if (!content.restorations.some(restoration => restoration.kind === 'workshop' && save.restoredIds.includes(restoration.id))) fail('equipment', 'Restore a workshop before improving equipment');
      const quote = getUpgradeQuote(save, action.itemId, config);
      if (save.items[action.itemId]!.level >= config.upgrade.maximumLevel) fail('equipment', 'Item reached this configuration upgrade limit');
      if (!quote.available) fail('balance', 'Not enough available supplies');
      save.balances[quote.resourceId] -= quote.amount; save.items[action.itemId]!.level = quote.nextLevel; outcome = 'item-upgraded'; break;
    }
    case 'reserve': {
      checkId(action.reservationId); checkId(action.resourceId);
      if (!own(save.balances, action.resourceId) || !positiveInteger(action.amount)) fail('invalid', 'Invalid reservation amount or resource');
      const previous = own(save.reservations, action.reservationId) ? save.reservations[action.reservationId] : undefined;
      if (previous) {
        if (previous.resourceId !== action.resourceId || previous.amount !== action.amount) fail('mismatch', 'Reservation has a different payload');
        outcome = 'reservation-' + previous.status; break;
      }
      if (save.balances[action.resourceId]! < action.amount) fail('balance', 'Insufficient available balance');
      save.balances[action.resourceId] -= action.amount; save.reservations[action.reservationId] = { resourceId: action.resourceId, amount: action.amount, status: 'reserved' };
      outcome = 'reservation-reserved'; break;
    }
    case 'settle': {
      checkId(action.reservationId);
      if (action.outcome !== 'commit' && action.outcome !== 'refund') fail('invalid', 'Invalid reservation outcome');
      const reservation = own(save.reservations, action.reservationId) ? save.reservations[action.reservationId] : undefined;
      if (!reservation) fail('reservation', 'Reservation not found');
      const target = action.outcome === 'commit' ? 'committed' : 'refunded';
      if (reservation.status === target) { outcome = 'reservation-' + target; break; }
      if (reservation.status !== 'reserved') fail('reservation', 'Reservation already has the opposite final outcome');
      if (target === 'refunded') credit(save, reservation.resourceId, reservation.amount);
      reservation.status = target; outcome = 'reservation-' + target; break;
    }
    case 'settings': validateSettings(action.settings); save.settings = structuredClone(action.settings); outcome = 'settings'; break;
    case 'mock-purchase': {
      if (!mockAllowed) fail('mock-disabled', 'Mock grants are disabled in this application');
      const offer = config.mockOffers.find(entry => entry.id === action.offerId);
      if (!offer) fail('invalid', 'Unknown mock offer');
      credit(save, offer.resourceId, offer.amount); outcome = 'mock-granted'; break;
    }
    default: return fail('invalid', 'Unknown progression action');
  }
  validateSave(save, content, config); return { save, outcome };
}
