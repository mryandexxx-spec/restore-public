import {ProgressionError,fail,record,integer,own} from './validation.js';
export * from './validation.js';
import {initializeGrowth,registerHero,grantVictory,develop,validateGrowth,type Develop,type Growth} from './growth.js';
import {recipes} from './equipment.js';
import {RULE_VERSION,historicalAwards,thresholds,validateRates,cacheSupplies} from './rewards.js';
import {activityMode} from './chapter.js';
import {canRecord,observations,scenes} from './story.js';
import {activityAt,availableActivities,pool} from './activities.js';
import {guide,observeBattle,type Species} from './field-guide.js';
import {LAIR} from './gorynych.js';
import {THICKET,CACHE} from './thicket.js';
import {encounterUnlocked} from './content.js';
import {initialBattle,restoreBattle,type BattleResume} from './battle-resume.js';
import { DEFAULT_CONTENT, COMBAT_KIT, canApproachEncounter, canStand, getDefinition, getWorldZone, validId, validateContent, type Content, type Costume, type ProgressView, type Vec2 } from './content.js';

/** Durable game rules. No browser, renderer, payment SDK or storage dependency. */
export const SAVE_SCHEMA = 2;
export interface Checkpoint { regionId: string; point: Vec2; activeHeroId: string; squadIds: string[] }
export interface Settings { fps: 30 | 60; sound: boolean; directClips?: boolean }
export interface OwnedHero { level: number }
export interface OwnedItem { definitionId: string; level: number }
export interface Reservation { resourceId: string; amount: number; status: 'reserved' | 'committed' | 'refunded' }
export interface AttemptRecord { edition?:3; encounterId:string; cost:number; defeatCost:number; status:'reserved'|'settled'|'released'; spent?:number; outcome?:'victory'|'defeat'|'retreat'; fault?:'invalid-battle-checkpoint' }
// Set only at reservation. Before 0.1.14, attempts had no reward table tag.
// Neither a new checkpoint nor a change of window can reprice a reserved battle.
export interface AttemptState { runId:string; resume:BattleResume; rewardTable?:2|3 }
export interface EncounterSession { beforeActivities?:true; target?:string; id: string; encounterId: string; checkpoint: Checkpoint; attempt?:AttemptState }
export interface AttemptPolicy { resourceId:string; capacity:number; startingGrant:number; recoveryMs:number; cost:number; defeatCost:number }
/** Reserved contracts for later systems: no summon or expedition settlement action in this build. */
export interface TargetCounter { targetId: string; count: number }
export interface CollectionCounters { pity: Record<string, number>; target: Record<string, TargetCounter> }
export interface ExpeditionRun { id: string; formatId: string; stage: number; temporaryResources: Record<string, number>; temporaryEffects: string[] }
export interface SaveSnapshot {
  growth?:Growth; schema: 2; contentFamilyId: string; contentVersion: number; configId: string; configVersion: number;
  revision: number; savedAt: number; checkpoint: Checkpoint; settings: Settings;
  heroes: Record<string, OwnedHero>; items: Record<string, OwnedItem>; equipment: Record<string, string>;
  restoredIds: string[]; rewardedIds: string[]; balances: Record<string, number>; reservations: Record<string, Reservation>;
  session: EncounterSession | null; counters: CollectionCounters; expedition: null;
  discoveries?:string[];
  costumes?: Record<string, Costume>;
  guide?:Partial<Record<Species,number>>;
  offers?:Record<string,string[]>;
  energyAt?:number; attemptLedger?:Record<string,AttemptRecord>;
}
export interface LedgerConfig { chapter?:true;
  id: string; version: number;
  resources: { id: string; initialAmount: number; introducedVersion?: number }[];
  upgrade: { resourceId: string; costPerLevel: number; maximumLevel: number };
  mockOffers: { id: string; resourceId: string; amount: number }[];
  attempts?:AttemptPolicy;
}
/** Public demonstrator values only. They are not prices or the production economy. */
export const DEMO_LEDGER: LedgerConfig = {
  id: 'foundation-demo-ledger', version: 1,
  resources: [{ id: 'supplies', initialAmount: 0 }],
  upgrade: { resourceId: 'supplies', costPerLevel: 3, maximumLevel: 5 },
  mockOffers: [{ id: 'demo-supplies', resourceId: 'supplies', amount: 4 }]
};
/** Qualification-only renewable resource; no production economy or paid replenishment. */
export const Q2_LEDGER:LedgerConfig={...DEMO_LEDGER,version:2,resources:[...DEMO_LEDGER.resources,{id:'energy',initialAmount:20,introducedVersion:2}],attempts:{resourceId:'energy',capacity:20,startingGrant:20,recoveryMs:300000,cost:2,defeatCost:1}};
export const CHAPTER_LEDGER:LedgerConfig={...Q2_LEDGER,chapter:true,version:RULE_VERSION,resources:[...Q2_LEDGER.resources,
 ...['teaching','skill','craft'].map(id=>({id,initialAmount:0,introducedVersion:RULE_VERSION}))]};
export type SaveAction =
  | {type:'develop';change:Develop}
  | {type:'discover';key:string;checkpoint:Checkpoint}
  | { type: 'receive-combat-kit' }
  | { type: 'receive-starter-heroes' }
  | { type: 'costume'; heroId: string; costume: Costume }
  | { type: 'checkpoint'; checkpoint: Checkpoint }
  | { type: 'begin-encounter'; target?:string; sessionId: string; encounterId: string; checkpoint: Checkpoint; runId?:string }
  | { type:'resume-encounter'; sessionId:string; runId:string }
  | { type:'checkpoint-battle'; sessionId:string; runId:string; resume:BattleResume }
  | { type: 'finish-encounter'; sessionId: string; outcome: 'victory' | 'defeat' | 'retreat' | 'interrupted'; runId?:string; proof?:BattleResume }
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
  if(config.chapter){
    if(config.version!==RULE_VERSION||content.configId!=='restore-foundation'||!config.attempts)fail('invalid','Invalid campaign profile');
    validateRates(content);
  }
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
  if(config.attempts){const a=config.attempts;if(!resources.has(a.resourceId)||!positiveInteger(a.capacity)||!positiveInteger(a.startingGrant)||a.startingGrant>a.capacity||!positiveInteger(a.recoveryMs)||!positiveInteger(a.cost)||!positiveInteger(a.defeatCost)||a.defeatCost>=a.cost||a.cost>a.capacity||config.resources.find(r=>r.id===a.resourceId)?.initialAmount!==a.startingGrant||config.mockOffers.some(o=>o.resourceId===a.resourceId)||config.upgrade.resourceId===a.resourceId||content.rewards.some(r=>own(r.resources,a.resourceId)))fail('invalid','Invalid attempt policy');}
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
    if (!(config.chapter&&value.configVersion===RULE_VERSION&&recipes.some(r=>r.slot!=='weapon'&&r.id===item.definitionId))&&!content.weapons.some(definition => definition.id === item.definitionId)) fail('content-mismatch', 'Owned weapon definition is unavailable');
  }
  if (!uniqueIds(value.restoredIds) || !uniqueIds(value.rewardedIds)) fail('corrupt', 'Invalid restoration or reward ownership');
  if (value.restoredIds.some(id => !content.restorations.some(definition => definition.id === id)) || value.rewardedIds.some(id => !content.rewards.some(definition => definition.id === id))) fail('content-mismatch', 'Saved restoration or reward definition is unavailable');
  const restored = value.restoredIds, rewarded = value.rewardedIds;
  if (restored.some(id => !content.encounters.some(e => e.restorationId === id && rewarded.includes(e.rewardId))) || rewarded.some(id => {
    const parent=getDefinition(content.rewards,id).bonusFor;
    return parent?!rewarded.includes(parent):!content.encounters.some(e=>e.rewardId===id&&restored.includes(e.restorationId));
  })) fail('corrupt', 'Restoration and first-clear reward ownership disagree');
  const save = value as unknown as SaveSnapshot;
  if(config.chapter&&save.configVersion===RULE_VERSION)validateGrowth(save,content);
  else if(own(save,'growth')||config.chapter&&['skill','craft','teaching'].some(k=>own(save.balances??{},k)))fail('corrupt','Unexpected chapter fields');
  if(save.offers!==undefined){
   if(!record(save.offers))fail('corrupt','Invalid selection');
   for(const [site,ids] of Object.entries(save.offers)){
    const choices=pool(content,site);
    if(!uniqueIds(ids)||ids.length!==2||!ids.every(id=>choices.some(e=>e.id===id&&e.edition&&restored.includes(e.restorationId))))fail('corrupt','Invalid activity selection');
   }
  }
  if(save.discoveries!==undefined&&(!uniqueIds(save.discoveries)||save.discoveries.some(id=>!Object.hasOwn(observations,id)&&!scenes[id]?.local)))fail('corrupt','Invalid journal evidence');
  if(value.guide!==undefined&&(!record(value.guide)||Object.entries(value.guide).some(([id,count])=>!own(guide,id)||!integer(count))))fail('corrupt','Invalid field guide');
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
  if(config.attempts&&Object.values(save.reservations).some(r=>r.resourceId===config.attempts!.resourceId))fail('corrupt','Attempt energy cannot use generic reservations');
  if(config.attempts&&save.configVersion>=2)validateAttemptLedger(save,content,config.attempts);
  else if(value.energyAt!==undefined||value.attemptLedger!==undefined)fail('content-mismatch','Attempt ledger requires its configuration');
  if (value.session !== null) {
    const session = value.session;
    if (!record(session) || !validId(session.id) || !validId(session.encounterId)) fail('corrupt', 'Malformed encounter session');
    const encounter = content.encounters.find(e => e.id === session.encounterId);
    if (!encounter) fail('content-mismatch', 'Active encounter is unavailable');
    validateCheckpoint(session.checkpoint, content, save);
    if (session.checkpoint.regionId !== encounter.regionId || canonical(session.checkpoint) !== canonical(save.checkpoint)) fail('corrupt', 'Encounter return point and world checkpoint disagree');
    readySquad(save);
    if(own(session,'beforeActivities')&&(session.beforeActivities!==true||save.growth||encounter.activity||save.contentVersion<8))fail('corrupt','Unexpected prior award marker');
    if(save.growth&&encounter.activity){
      if(!validId(session.target)||!own(save.heroes,session.target))fail('corrupt','Missing fragment recipient');
    }else if(own(session,'target'))fail('corrupt','Unexpected fragment recipient');
    if(save.growth&&encounter.tacticalRules&&(!record(session.attempt)||!record(session.attempt.resume)||session.attempt.resume.edition!==encounter.edition))fail('corrupt','Unexpected chapter edition');
    if(save.growth&&!!encounter.tacticalRules!==!!session.attempt)fail('corrupt','Missing versioned attempt');
    if(session.attempt!==undefined){
      if(!config.attempts||!record(session.attempt)||!validId(session.attempt.runId)||encounter.tacticalRules!=='reference-v1')fail('corrupt','Invalid attempt session');
      if(save.growth?session.attempt.rewardTable!==RULE_VERSION:own(session.attempt,'rewardTable')&&session.attempt.rewardTable!==2)fail('corrupt','Unknown reward table');
      if(encounter.activity&&!(save.session!.attempt!.resume?.edition?
       availableActivities(content,save,encounter.activity.site).includes(encounter):
       !save.offers?.[encounter.activity.site]&&activityAt(content,save,encounter.activity.site)===encounter))fail('corrupt','Reserved activity is out of rotation');
      try{const battle=restoreBattle(content,toProgressView(save),session.attempt.resume);if(battle.encounterId!==session.encounterId)fail('corrupt','Attempt encounter mismatch');}catch(cause){fail('corrupt',cause instanceof Error?cause.message:'Invalid battle checkpoint');}
    }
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
  if(config.attempts){save.energyAt=now;save.attemptLedger={};}
  if(config.chapter)initializeGrowth(save,content);
  validateSave(save, content, config); return save;
}
function validateAttemptLedger(save:SaveSnapshot,content:Content,policy:AttemptPolicy):void{
 if(!integer(save.energyAt)||!record(save.attemptLedger)||!integer(save.balances[policy.resourceId]))fail('corrupt','Attempt ledger missing');
 let held=0;
 for(const [id,a] of Object.entries(save.attemptLedger)){
  if(!validId(id)||!record(a)||!content.encounters.some(e=>e.id===a.encounterId&&e.tacticalRules==='reference-v1')||!positiveInteger(a.cost)||a.cost>policy.capacity||!positiveInteger(a.defeatCost)||a.defeatCost>=a.cost)fail('corrupt','Malformed attempt');
  if(a.edition!==undefined&&a.edition!==3)fail('corrupt','Unknown attempt edition');
   if(a.status==='reserved'){
   if(a.edition!==save.session?.attempt?.resume?.edition||
      a.edition===3&&(save.session?.attempt?.rewardTable!==(save.growth?RULE_VERSION:2)||a.cost!==policy.cost||a.defeatCost!==policy.defeatCost))fail('corrupt','Attempt terms changed');
   if(save.session?.id!==id||!save.session.attempt||save.session.encounterId!==a.encounterId||a.spent!==undefined||a.outcome!==undefined||a.fault!==undefined)fail('corrupt','Orphan attempt reserve');
   held+=a.cost;
  }else if(a.status==='settled'){
   if(!['victory','defeat','retreat'].includes(a.outcome??'')||a.spent!==(a.outcome==='defeat'?a.defeatCost:a.cost)||save.session?.id===id||a.fault!==undefined)fail('corrupt','Malformed settled attempt');
  }else if(a.status==='released'){
   if(a.spent!==0||a.outcome!==undefined||a.fault!=='invalid-battle-checkpoint'||save.session?.id===id)fail('corrupt','Malformed released attempt');
  }else fail('corrupt','Unknown attempt status');
 }
 if(save.session?.attempt&&save.attemptLedger[save.session.id]?.status!=='reserved')fail('corrupt','Missing attempt reservation');
 if(!integer(held)||save.balances[policy.resourceId]!+held>policy.capacity)fail('corrupt','Energy cap exceeded');
}
function initializeAttempts(save:SaveSnapshot,config:LedgerConfig):void{
 const p=config.attempts;
 if(!p||save.configVersion>=2)return;
 // Explicit one-time qualification starter allocation, not generic resource migration.
 save.balances[p.resourceId]=p.startingGrant;save.energyAt=save.savedAt;save.attemptLedger={};
}
function refreshEnergy(save:SaveSnapshot,policy:AttemptPolicy,now:number):void{
 const held=save.session?.attempt?save.attemptLedger![save.session.id]!.cost:0;
 const cap=policy.capacity-held,old=save.energyAt!,at=Math.max(old,now),balance=save.balances[policy.resourceId]!;
 if(balance>=cap){save.energyAt=at;return;}
 const earned=Math.min(cap-balance,Math.floor((at-old)/policy.recoveryMs));
 save.balances[policy.resourceId]=balance+earned;
 save.energyAt=balance+earned===cap?at:old+earned*policy.recoveryMs;
}
export function attemptQuote(save:SaveSnapshot,config:LedgerConfig=Q2_LEDGER,now=save.savedAt){
 const p=config.attempts;if(!p)return null;
 // Both functions write only balances and top-level fields. A held
 // reservation is read by id, so do not clone the full lifetime journal.
 const copy={...save,balances:{...save.balances}};
 initializeAttempts(copy,config);refreshEnergy(copy,p,now);
 const available=copy.balances[p.resourceId]!,missing=p.cost-available;
 return {available,capacity:p.capacity,cost:p.cost,defeatCost:p.defeatCost,nextAt:copy.energyAt!+p.recoveryMs,
  readyAt:missing>0?copy.energyAt!+missing*p.recoveryMs:now};
}
/** The schema-1 predecessor is a synthetic migration fixture, never a deployed game or qualify save. */
function migratePreviousSave(value: unknown, content: Content = DEFAULT_CONTENT, config: LedgerConfig = DEMO_LEDGER): { save: SaveSnapshot; migrated: boolean } {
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
// This grant shares the first-clear transaction. Preserve equipped items and the
// chosen squad, including when an older save already earned the same entitlement.
function recruitFor(save:SaveSnapshot,content:Content,rewardId:string):boolean{
 const recruit=getDefinition(content.rewards,rewardId).recruit;
 if(!recruit||own(save.heroes,recruit.hero))return false;
 const item='recruit-'+recruit.hero;
 if(own(save.items,item))fail('conflict','Recruit item ID occupied');
 save.heroes[recruit.hero]={level:1};if(save.growth)registerHero(save,recruit.hero,thresholds[3]);save.items[item]={definitionId:recruit.weapon,level:1};
 save.equipment[recruit.hero]=item;
 return true;
}
export function migrateSave(value:unknown,content:Content=DEFAULT_CONTENT,config:LedgerConfig=DEMO_LEDGER):{save:SaveSnapshot;migrated:boolean}{
 if(config.chapter&&record(value)&&integer(value.configVersion)&&value.configVersion<RULE_VERSION){
  if(record(value.items)&&Object.values(value.items).some(item=>record(item)&&['heavy-blade','ward-mirror'].includes(String(item.definitionId))))fail('corrupt','Unknown legacy weapon');
  if(own(value,'growth'))fail('corrupt','Ambiguous migration');
  const old=migrateSave(value,content,Q2_LEDGER);
  if(old.save.session){
   if(Number(value.contentVersion)<8&&old.save.contentVersion>=8)old.save.session.beforeActivities=true;
   return old;
  }
  const save=structuredClone(old.save);
  for(const id of save.rewardedIds)recruitFor(save,content,id);
  for(const r of config.resources)if(!own(save.balances,r.id))save.balances[r.id]=0;
  initializeGrowth(save,historicalAwards(content,Number(value.contentVersion)));
  save.configVersion=RULE_VERSION;
  save.contentVersion=content.configVersion;
  if(!old.migrated)save.revision++;
  validateSave(save,content,config);return {save,migrated:true};
 }
 const prior=migratePreviousSave(value,content,config);
 const upgrade=config.attempts&&prior.save.configVersion<2;
 const save=structuredClone(prior.save);
 let recruited=false;
 if(record(value)&&Number(value.contentVersion)<content.configVersion){
   for(const id of save.rewardedIds)if(recruitFor(save,content,id))recruited=true;
 }
 if(!upgrade&&!recruited)return prior;
 if(upgrade)initializeAttempts(save,config);
 if(recruited)save.contentVersion=content.configVersion;
 if(!prior.migrated){if(save.revision===Number.MAX_SAFE_INTEGER)fail('invalid','Save revision overflow');save.revision++;}
 save.configVersion=config.version;validateSave(save,content,config);return{save,migrated:true};
}
export function toProgressView(save: SaveSnapshot): ProgressView {
  return structuredClone({ ...(save.growth?{growth:save.growth}:{}),regionId: save.checkpoint.regionId, point: save.checkpoint.point, squad: save.checkpoint.squadIds, activeHeroId: save.checkpoint.activeHeroId, heroes: save.heroes, items: save.items, equipment: save.equipment, restoredIds: save.restoredIds, rewardedIds: save.rewardedIds, ...(save.costumes ? { costumes: save.costumes } : {}) });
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
  if(save.growth)fail('invalid','Use chapter material quote');
  checkId(itemId); const item = own(save.items, itemId) ? save.items[itemId] : undefined;
  if (!item) fail('equipment', 'Upgrade requires an owned item');
  const amount = config.upgrade.costPerLevel * item.level;
  if (!positiveInteger(amount) || !positiveInteger(item.level + 1)) fail('balance', 'Upgrade arithmetic overflow');
  return { resourceId: config.upgrade.resourceId, amount, nextLevel: item.level + 1, available: item.level < config.upgrade.maximumLevel && (save.balances[config.upgrade.resourceId] ?? 0) >= amount };
}
// Changes that persist across section retirement cannot be reversed by a newer snapshot.
function checkTrail(previous:BattleResume,next:BattleResume){
  if(previous.edition!==next.edition)fail('session','Encounter edition changed');
  // A later tick cannot undo a defeated wave or move its announced arrival.
  // A living upyr can heal, so monotonic HP is not universal.
  const a=previous.waveArrival,b=next.waveArrival;
  if(previous.waveIndex!==null&&(
    next.waveIndex===null||next.waveIndex<previous.waveIndex||
    previous.enemies.some(e=>e.hp===0&&!next.enemies.some(n=>n.id===e.id&&n.hp===0))||
    a&&(next.waveIndex===previous.waveIndex?
      !b||a.tick!==b.tick||a.x!==b.x||a.y!==b.y:next.tick<a.tick)
  ))fail('session','Attempt reversed a wave or changed its announced arrival');
  if(previous.arenaId!==THICKET&&previous.arenaId!==LAIR)return;
  if(previous.visitedPlaces.some(id=>!next.visitedPlaces.includes(id))||
    previous.enemies.some(e=>next.enemies.some(n=>e.id===n.id&&n.hp>e.hp)))
    fail('session','Attempt lost a discovery or restored a guardian');
}

/** Applies one command to a copy. Adapter adds revision/time and writes save+receipt atomically. */
export function applyAction(current: SaveSnapshot, action: SaveAction, content: Content = DEFAULT_CONTENT, config: LedgerConfig = DEMO_LEDGER, mockAllowed = false,now=current.savedAt): { save: SaveSnapshot; outcome: string } {
  validateSave(current, content, config);
  if (!record(action) || typeof action.type !== 'string') fail('invalid', 'Unknown progression action');
  if(config.chapter&&!current.growth){
    if(!current.session)fail('conflict','Load and migrate before writing');
    const history=historicalAwards(content,current.session.beforeActivities?7:current.contentVersion);
    const result=applyAction(current,action,history,Q2_LEDGER,mockAllowed,now);
    if(history!==content&&result.save.session)result.save.session.beforeActivities=true;
    if(!result.save.session){
      const migrated=migrateSave(result.save,history,config);
      migrated.save.revision=current.revision; // outer transaction owns the single revision
      result.save=migrated.save;
    }
    return result;
  }
  const save = structuredClone(current);timestamp(now);initializeAttempts(save,config);
  if(config.attempts)refreshEnergy(save,config.attempts,now);
  // Compatible resource additions start at zero on an existing save, never at the new-game grant.
  for (const resource of config.resources) if (!own(save.balances, resource.id)) save.balances[resource.id] = 0;
  save.contentVersion = content.configVersion; save.configVersion = config.version;
  let outcome: string;
  switch (action.type) {
    case 'develop': {
      idle(save);outcome=develop(save,action.change,content);break;
    }
    case 'receive-starter-heroes': {
      idle(save);let added=0;
      for(const heroId of content.starter.heroIds) if(!own(save.heroes,heroId)) {
        const definitionId=content.starter.equipment[heroId]!,itemId='starter-'+heroId;
        if(own(save.items,itemId))fail('conflict','Starter item ID is occupied');
        save.heroes[heroId]={level:1};if(save.growth)registerHero(save,heroId);save.items[itemId]={definitionId,level:1};save.equipment[heroId]=itemId;added++;
      }
      outcome=added?'starter-heroes-received':'starter-heroes-already-owned';break;
    }
    case 'receive-combat-kit': {
      if(save.growth)fail('invalid','Kit outside ordinary profile');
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
    case 'discover': {
      idle(save);validateCheckpoint(action.checkpoint,content,save);
      if(!validId(action.key)||!canRecord(content,action.checkpoint.point,action.checkpoint.regionId,action.key))fail('invalid','Witness out of reach');
      const seen=save.discoveries??=[];
      if(!seen.includes(action.key))seen.push(action.key);
      save.checkpoint=copyCheckpoint(action.checkpoint);outcome='discovery';break;
    }
    case 'checkpoint':
      idle(save); validateCheckpoint(action.checkpoint, content, save);
      save.checkpoint = copyCheckpoint(action.checkpoint); outcome = 'checkpoint'; break;
    case 'begin-encounter': {
      idle(save); checkId(action.sessionId); checkId(action.encounterId); validateCheckpoint(action.checkpoint, content, save);
      const encounter = content.encounters.find(e => e.id === action.encounterId);
      if (!encounter || encounter.regionId !== action.checkpoint.regionId) fail('content-mismatch', 'Encounter is unavailable in this region');
      if (!encounterUnlocked(encounter,save.restoredIds)) fail('session','Complete the road prerequisites first');
      if(encounter.activity&&(!config.attempts||!availableActivities(content,save,encounter.activity.site).includes(encounter)))fail('session','Activity unavailable');
      if (!canApproachEncounter(action.checkpoint.point, encounter)) fail('session', 'Move to the encounter before entering');
      save.checkpoint = copyCheckpoint(action.checkpoint); readySquad(save);
      save.session = { id: action.sessionId, encounterId: encounter.id, checkpoint: copyCheckpoint(save.checkpoint) };
      if(save.growth&&encounter.activity){
        if(!validId(action.target)||!own(save.heroes,action.target))fail('invalid','Choose an owned hero');
        save.session.target=action.target;
      }else if(own(action,'target'))fail('invalid','Unexpected target');
      if(config.attempts&&activityMode(encounter)!=='prologue'){
        const p=config.attempts;checkId(action.runId);
        if(own(save.attemptLedger!,action.sessionId))fail('session','Attempt ID already used');
        if(save.balances[p.resourceId]!<p.cost)fail('balance','Insufficient attempt energy');
        const resume=initialBattle(content,toProgressView(save),encounter.id);
        save.balances[p.resourceId]!-=p.cost;
        save.attemptLedger![action.sessionId]={...(encounter.edition?{edition:encounter.edition}:{}),encounterId:encounter.id,cost:p.cost,defeatCost:p.defeatCost,status:'reserved'};
        save.session.attempt={runId:action.runId,resume,rewardTable:save.growth?RULE_VERSION:2};
        observeBattle(save,resume);
      }
      outcome='encounter-entered';break;
    }
    case 'resume-encounter':{
      checkId(action.sessionId);checkId(action.runId);
      if(!save.session?.attempt||save.session.id!==action.sessionId)fail('session','No resumable attempt');
      save.session.attempt.runId=action.runId;outcome='encounter-resumed';break;
    }
    case 'checkpoint-battle':{
      checkId(action.sessionId);checkId(action.runId);
      if(!save.session?.attempt||save.session.id!==action.sessionId||save.session.attempt.runId!==action.runId)fail('session','Attempt belongs to another window');
      const stage=getDefinition(content.encounters,save.session.encounterId);
      const arena=save.session.attempt.resume.arenaId??stage.previous?.arenaId??stage.arenaId;
      try{
        const s=restoreBattle(content,toProgressView(save),action.resume);
        checkTrail(save.session.attempt.resume,action.resume);
        if(action.resume.arenaId!==arena||s.encounterId!==save.session.encounterId||s.tick<save.session.attempt.resume.tick)fail('session','Stale battle checkpoint');
      }catch(cause){if(cause instanceof ProgressionError)throw cause;fail('invalid',cause instanceof Error?cause.message:'Invalid battle checkpoint');}
      observeBattle(save,action.resume);
      save.session.attempt.resume=structuredClone(action.resume);outcome='battle-checkpoint';break;
    }
    case 'finish-encounter': {
      checkId(action.sessionId);
      if (!['victory', 'defeat', 'retreat', 'interrupted'].includes(action.outcome)) fail('invalid', 'Invalid encounter outcome');
      if (!save.session || save.session.id !== action.sessionId) fail('session', 'No matching active encounter');
      const encounter = getDefinition(content.encounters, save.session.encounterId);
      if(save.session.attempt){
        if(!config.attempts||save.session.attempt.runId!==action.runId||action.outcome==='interrupted')fail('session','Resume the same attempt; closing the app is not a technical failure');
        if(!action.proof)fail('session','Missing terminal battle proof');
        try{
          const s=restoreBattle(content,toProgressView(save),action.proof,action.outcome);
          checkTrail(save.session.attempt.resume,action.proof);
          if(action.proof.arenaId!==(save.session.attempt.resume.arenaId??encounter.previous?.arenaId??encounter.arenaId)||s.encounterId!==encounter.id||s.tick<save.session.attempt.resume.tick)fail('session','Stale terminal proof');
        }catch(cause){if(cause instanceof ProgressionError)throw cause;fail('invalid',cause instanceof Error?cause.message:'Invalid terminal proof');}
        observeBattle(save,action.proof,action.outcome==='victory');
        const reservation=save.attemptLedger![action.sessionId]!;
        if(reservation.status!=='reserved')fail('session','Attempt already settled');
        const spent=action.outcome==='defeat'?reservation.defeatCost:reservation.cost;
        credit(save,config.attempts.resourceId,reservation.cost-spent);
        if(action.outcome==='victory'&&encounter.activity){
          const site=encounter.activity.site,choices=pool(content,site);
          if(choices.length===3&&choices.every(e=>e.edition)){
            const pair=availableActivities(content,save,site);
            const third=choices.find(e=>!pair.includes(e))!;
            // Retired single patrol has no one-to-one successor.
            if(pair.includes(encounter))(save.offers??={})[site]=[pair.find(e=>e!==encounter)!.id,third.id];
          }
        }
        Object.assign(reservation,{status:'settled',spent,outcome:action.outcome});
        // Time while fully reserved cannot be reused after settlement.
        if(save.balances[config.attempts.resourceId]===config.attempts.capacity)save.energyAt=Math.max(save.energyAt!,now);
      }else if(action.runId!==undefined||action.proof!==undefined)fail('invalid','Legacy encounter has no attempt proof');
      save.checkpoint = structuredClone(save.session.checkpoint);
      if (action.outcome === 'victory') {
        if(save.growth)grantVictory(save,content);
        if(encounter.activity){
          if(!save.session.attempt||!save.rewardedIds.includes(encounter.rewardId))fail('session','Activity requires a cleared site and proof');
          const legacySupplies=encounter.id==='watch'?1:2;
          if(!save.growth)credit(save,'supplies',save.session.attempt.rewardTable===2?encounter.activity.supplies:legacySupplies);
          outcome='activity-clear';
        }else if (save.rewardedIds.includes(encounter.rewardId)) outcome = 'already-claimed';
        else {
          const reward = getDefinition(content.rewards, encounter.rewardId);
          if(!save.growth)for (const [resourceId, amount] of Object.entries(reward.resources)) credit(save, resourceId, amount);
          recruitFor(save,content,reward.id);
          save.rewardedIds.push(reward.id); if (!save.restoredIds.includes(encounter.restorationId)) save.restoredIds.push(encounter.restorationId);
          outcome = 'first-clear';
        }
        if(!encounter.activity&&action.proof?.arenaId===THICKET&&action.proof.visitedPlaces.includes('secret')&&!save.rewardedIds.includes(CACHE)){
          const bonus=getDefinition(content.rewards,CACHE);
          if(bonus.bonusFor!==encounter.rewardId)fail('invalid','Wrong secret entitlement');
          credit(save,'supplies',cacheSupplies(content,save.session.attempt?.rewardTable));
          save.rewardedIds.push(CACHE);
        }
      } else outcome = 'encounter-' + action.outcome;
      save.session = null; break;
    }
    case 'equip': {
      if(save.growth)fail('invalid','Use slot transfer');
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
      if(save.growth)fail('invalid','Use material quote');
      idle(save);
      if (!content.restorations.some(restoration => restoration.kind === 'workshop' && save.restoredIds.includes(restoration.id))) fail('equipment', 'Restore a workshop before improving equipment');
      const quote = getUpgradeQuote(save, action.itemId, config);
      if (save.items[action.itemId]!.level >= config.upgrade.maximumLevel) fail('equipment', 'Item reached this configuration upgrade limit');
      if (!quote.available) fail('balance', 'Not enough available supplies');
      save.balances[quote.resourceId] -= quote.amount; save.items[action.itemId]!.level = quote.nextLevel; outcome = 'item-upgraded'; break;
    }
    case 'reserve': {
      checkId(action.reservationId); checkId(action.resourceId);
      if(config.attempts?.resourceId===action.resourceId)fail('invalid','Energy belongs to encounter settlement');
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
      if(config.attempts?.resourceId===reservation.resourceId)fail('invalid','Energy belongs to encounter settlement');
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
