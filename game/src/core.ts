import {spawnHp} from './rhythm.js';
import {resolved,startLog} from './resolution.js';
import * as rules from './stats.js';
import {recipes} from './equipment.js';
import {heroMaxHp,ownedDamageScale,referenceAbility,skillReach} from './stats.js';
export {ownedDamageScale,weaponLevelMultiplier,referenceAbility,skillReach} from './stats.js';
import {THICKET,SEAL,SOURCE,echo,pulse,pursuit,engage,type Watch} from './thicket.js';
import {observe,ECHO_DELAY} from './elite.js';
import {advanceHazards,dangerBusy,clearSource,release,threatened,warning as makeWarning,type Field,type HostileShot} from './hostile.js';
import {cycleFor,drainAmount,approach,moves,patterns,type EnemyCycle,type Move} from './bestiary.js';
import {getMap,sessionGates} from './graybox-layout.js';
import {encounterUnlocked} from './content.js';
import { projectileBodyContact } from './projectile-body.js';
import { encounterArtContact, WOLF_BITE_SECONDS, WOLF_RECOVERY_SECONDS } from './encounter-art-model.js';
import { factoryWeapon } from './factory-content.js';
/** Fixed-step gameplay. Persistent rewards, collection and money belong to the ledger. */
import {
  type Content, type ProgressView, type Vec2, type Rect, type ZoneDef, type HeroDef, type WeaponDef, type EncounterDef,
  getDefinition, getWorldZone, validateContent, validId, canStand, circleHitsRect, canApproachEncounter, type SkillDef
} from './content.js';
export type { Content, ProgressView, Vec2, Rect, ZoneDef, HeroDef, WeaponDef, EncounterDef } from './content.js';
export { DEFAULT_CONTENT, canStand, circleHitsRect } from './content.js';

import { segmentCircle, segmentRect, shotPattern, type Projectile, type ProjectileContact, type ShotPattern, type ContactTag } from './projectiles.js';
import type { ProjectileSpec } from './content.js';

import {LAIR,direct,type Director} from './gorynych.js';
export const FIXED_DT = 1 / 60;
export type Pose = 'idle' | 'walk' | 'attack' | 'skill' | 'dodge' | 'hit' | 'dead';
export interface Actor extends Vec2 { id: string; radius: number; hp: number; maxHp: number; facing: Vec2; pose: Pose; poseTime: number; poseRemaining: number; heroId?: string; weaponId?: string; action?: { clip: 'bow' | 'cast' | 'sword'; windup: number; cycle: number; duration: number; direction: Vec2 } }
export interface Telegraph extends Vec2 { move?: Move; early?:boolean; second?:boolean; start?:Vec2; radius: number; remaining: number; duration: number; issuedTick?: number }
export interface TacticalStatus { markUntil: number; slowUntil: number; slowLockUntil: number; exposeUntil: number; stunUntil: number; controlLockUntil: number }
export interface Enemy extends Actor { watch?:Watch; echoPending?:boolean; definitionId: string; kind: 'boss' | 'mob' | 'object'; art?: 'wolf' | 'source' | 'bestiary' | 'dragon'; cycle?:EnemyCycle; color: number; damage: number; attackCooldown: number; telegraph: Telegraph | null; status?: TacticalStatus }
export type FeedbackTier = 'auto' | 'skill' | 'ultimate';
/** Immutable presentation facts; never consulted by gameplay or persistence. */
export interface HitFeedback { sourceId: string; targetId: string; heroId?: string; damage: number; fatal: boolean; direction: Vec2; tier: FeedbackTier }
export interface Effect extends Vec2 { id: number; kind: 'slash' | 'pulse' | 'telegraph' | 'hit' | 'bolt' | 'projectile-expire' | 'dodge-dust'; radius: number; ttl: number; maxTtl: number; color: number; angle?: number; parried?: boolean; tell?:Move; healed?:number; projectile?: ProjectileContact; feedback?: HitFeedback; tier?: FeedbackTier; heroId?: string; melee?: boolean; sourceId?: string }
export interface GameEvent { id: number; tick: number; type: 'scout' | 'enter' | 'attack' | 'hit' | 'skill' | 'dodge' | 'swap' | 'result' | 'return' | 'release'; sourceId?: string; targetId?: string }
export interface HeroCombatState {
  cooldowns: { auto: number; ability1: number; ability2: number }; ultimate: number;
  wideUntil?:number; shield?: { triggered?:boolean; hp: number; until: number; chargeLeft: number; source?: string }; focusUntil?: number;
  snared?:{until:number;lockUntil:number};
  curse?:{owner:string;until:number};
  parryUntil?: number; boostUntil?: number; feastUntil?: number; wardBudget?: number;
}
export interface CharmZone extends Vec2 { bound?:boolean; owner: string; radius: number; damage: number; pulses: number; nextTick: number }
export interface TacticalState { dragon?:Director; incoming?:HostileShot[]; fields?:Field[]; zones: CharmZone[]; evade?: { heroId: string; until: number; threats: { enemyId: string; issuedTick: number }[] } }
export const CHARM_RADIUS = rules.CHARM_RADIUS;
export const zoneRadius=(s:GameState)=>rules.charmRadius(s.progress,s.activeHeroId);
export interface Cooldowns { auto: number; ability1: number; ability2: number; dodge: number; swap: number }
export interface PendingHit {
  shot?: { spec: ProjectileSpec; emitter?: Vec2; count: number; total: number; index: number; pattern: ShotPattern; color: number; attackId: number };
  remaining: number; targetId: string | null; damage: number; range: number;
  kind: 'blade' | 'bolt' | 'wave' | 'ward' | 'ultimate'; heroId: string; direction: Vec2; coneCos: number;
  support?: 'thread' | 'feast'; contactTag?: ContactTag; shield?: boolean; zoneAt?: Vec2;
}
export interface Result { cacheAwarded?:boolean; kind: 'victory' | 'defeat' | 'retreat'; encounterId: string; rewardId: string; restorationId: string; firstClear: boolean; committed: boolean }
export type AimSkill = 'ability1' | 'ability2' | 'ultimate';
export interface Aim { skill: AimSkill; direction: Vec2; fraction?: number }
// Ephemeral UI only. Never persisted, never used to resolve an attack.
export interface CombatNote { text:string; until:number; priority:number }
export interface GameState {
  practice?:{team:import('./practice.js').Team;parries:number;dodges:number};
  phase: 'world' | 'scout' | 'arena' | 'result'; tick: number; time: number; content: Content; progress: ProgressView; regionId: string;
  player: Actor; enemies: Enemy[]; effects: Effect[]; events: GameEvent[]; eventSerial: number; effectSerial: number;
  activeHeroId: string; selectedWeaponId: string; heroHp: Record<string, number>; heroCombat: Record<string, HeroCombatState>;
  tactics?: TacticalState;
  waveArrival?: Vec2 & {tick:number}; currentContent?:Content;
  visitedPlaces?: string[]; waveIndex?: number; encounterId: string | null; returnPoint: Vec2 | null; result: Result | null;
  targetId: string | null; aim: Aim | null; pendingHits: PendingHit[]; projectiles: Projectile[]; projectileSerial: number; attackSerial: number;
  dodgeCharges: number; dodgeRechargeRemaining: number; dodgeRemaining: number; dodgeDirection: Vec2; invulnerableFor: number; swapCooldown: number;
  message: string; movementCalls: number; movementMode: 'reference' | 'adapter';
}
export interface Input { x: number; y: number; ability1?: boolean; ability2?: boolean; ultimate?: boolean; dodge?: boolean; aim?: Vec2; aimSkill?: AimSkill; aimFraction?: number }
export type Command =
  | { type: 'scout' | 'decline' | 'enter' | 'retreat' | 'return' | 'swap' | 'target'; id?: string }
  | { type: 'aim'; skill: AimSkill; direction: Vec2; fraction?: number }
  | { type: 'cancel-aim' };
export interface MovementRequest extends Vec2 { id: string; radius: number; vx: number; vy: number }
export type MovementPort = (requests: readonly MovementRequest[], walls: readonly Rect[], bounds: Rect, dt: number) => Record<string, Vec2>;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
function unit(v: Vec2): Vec2 { const l = Math.hypot(v.x, v.y); return l > 0.00001 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 }; }
function freshHeroCombat(c: Content): HeroCombatState { return { cooldowns: { auto: 0, ability1: 0, ability2: 0 }, ultimate: c.combat.ultimateStart }; }
const level = (n: number) => Number.isSafeInteger(n) && n >= 1;

/** Additional content is compatible; owned references must still resolve. No starter grants occur here. */
function validateProgress(content: Content, progress: ProgressView): void {
  if (!progress || !progress.point || !Array.isArray(progress.squad) || !progress.squad.length || progress.squad.length > content.combat.defaultSquadSize || new Set(progress.squad).size !== progress.squad.length || !progress.squad.includes(progress.activeHeroId)) throw new Error('Invalid squad projection');
  const region = getDefinition(content.regions, progress.regionId);
  if (!progress.heroes || !progress.items || !progress.equipment || !Array.isArray(progress.restoredIds) || !Array.isArray(progress.rewardedIds)) throw new Error('Invalid progress projection');
  for (const [id, owned] of Object.entries(progress.heroes)) {
    getDefinition(content.heroes, id);
    if (!validId(id) || !owned || !level(owned.level)) throw new Error('Invalid owned hero');
    heroMaxHp(content, progress, id);
  }
  for (const [id, item] of Object.entries(progress.items)) {
    if (!validId(id) || !item || !level(item.level)) throw new Error('Invalid owned item');
    if(!progress.growth||!recipes.some(r=>r.id===item.definitionId&&r.slot!=='weapon'))getDefinition(content.weapons, item.definitionId);
  }
  if (progress.costumes && Object.entries(progress.costumes).some(([id, costume]) => !progress.heroes[id] || !getDefinition(content.heroes, id).costumes?.includes(costume))) throw new Error('Invalid costume projection');
  const equipped = new Set<string>();
  for (const [heroId, instanceId] of Object.entries(progress.equipment)) {
    const hero = getDefinition(content.heroes, heroId), item = progress.items[instanceId];
    if (!progress.heroes[heroId] || !item || equipped.has(instanceId) || !hero.weaponKinds.includes(getDefinition(content.weapons, item.definitionId).kind)) throw new Error('Invalid or duplicate equipment ownership');
    const weapon = getDefinition(content.weapons, item.definitionId), scale = ownedDamageScale(content, progress, heroId);
    const attackDamage = Math.round(weapon.damage * scale * (hero.passive.kind === 'power' ? 1 + hero.passive.amount : 1));
    if (!Number.isFinite(scale) || !Number.isSafeInteger(attackDamage) || attackDamage < 0) throw new Error('Derived attack damage exceeds safe arithmetic');
    for (const skill of [hero.skills.ability1, hero.skills.ability2, hero.skills.ultimate]) {
      const skillDamage = Math.round(skill.damage * scale);
      if (!Number.isSafeInteger(skillDamage) || skillDamage < 0) throw new Error('Derived skill damage exceeds safe arithmetic');
    }
    equipped.add(instanceId);
  }
  for (const id of progress.squad) if (!progress.heroes[id] || !progress.equipment[id]) throw new Error('Squad must own compatible equipment');
  if (new Set(progress.restoredIds).size !== progress.restoredIds.length || new Set(progress.rewardedIds).size !== progress.rewardedIds.length) throw new Error('Duplicate progress IDs');
  for (const id of progress.restoredIds) getDefinition(content.restorations, id);
  for (const id of progress.rewardedIds) getDefinition(content.rewards, id);
  if (!canStand(progress.point, 18, getWorldZone(content, progress.regionId, progress.restoredIds).walls, region.zone.bounds)) throw new Error('Invalid checkpoint position');
}
export function createState(content: Content, progress: ProgressView): GameState {
  validateContent(content); validateProgress(content, progress);
  const c = structuredClone(content), p = structuredClone(progress), hero = getDefinition(c.heroes, p.activeHeroId);
  const item = p.items[p.equipment[hero.id]!]!, weapon = getDefinition(c.weapons, item.definitionId);
  const heroHp: Record<string, number> = {}, heroCombat: Record<string, HeroCombatState> = {};
  p.squad.forEach(id => { heroHp[id] = heroMaxHp(c, p, id); heroCombat[id] = freshHeroCombat(c); });
  const maxHp = heroHp[hero.id]!;
  return {
    phase: 'world', tick: 0, time: 0, content: c, progress: p, regionId: p.regionId,
    player: { id: 'player', ...p.point, radius: 18, hp: maxHp, maxHp, facing: { x: 1, y: 0 }, pose: 'idle', poseTime: 0, poseRemaining: 0, heroId: hero.id, weaponId: weapon.id },
    enemies: [], effects: [], events: [], eventSerial: 0, effectSerial: 0,
    activeHeroId: hero.id, selectedWeaponId: weapon.id, heroHp, heroCombat, encounterId: null, returnPoint: null, result: null,
    targetId: null, aim: null, pendingHits: [], projectiles: [], projectileSerial: 0, attackSerial: 0, dodgeCharges: c.combat.dodgeCharges, dodgeRechargeRemaining: 0,
    dodgeRemaining: 0, dodgeDirection: { x: 1, y: 0 }, invulnerableFor: 0, swapCooldown: 0,
    message: 'Подойдите к переправе или исследуйте дорогу к мастерской.', movementCalls: 0, movementMode: 'reference'
  };
}
export function getActiveHero(s: GameState): HeroDef { return getDefinition(s.content.heroes, s.activeHeroId); }
function grip(s:GameState){
 const base=getDefinition(s.content.weapons,s.selectedWeaponId);
 const w=getActiveHero(s).weaponProfile==='factory'?factoryWeapon(base):base;
 return s.progress.growth&&w!==base?{...w,name:base.name}:w;
}
export function getWeapon(s: GameState): WeaponDef {return rules.autoWeapon(grip(s),s.progress,s.activeHeroId)}
/** Reference encounter tuning; no permanent ownership, equipment or legacy skill mutation. */
export function tacticalEnabled(s: GameState): boolean { return !!s.progress.growth||getEncounter(s)?.tacticalRules === 'reference-v1'; }
export function getAbility(s: GameState, which: AimSkill): SkillDef {
  return rules.resolveAbility(getActiveHero(s),s.progress,which,tacticalEnabled(s));
}
export function canAimSecond(s: GameState): boolean { return tacticalEnabled(s) && ['ivan','yaga','dobrynya','vasilisa'].includes(s.activeHeroId); }
export function getSkillRange(s: GameState, which: AimSkill): number {
  return skillReach(s.activeHeroId, grip(s), which, getAbility(s,which), tacticalEnabled(s));
}
/** The preview and committed cast use the same bounded, collision-safe placement. */
export function charmPlacement(s: GameState, direction: Vec2, fraction = 1): Vec2 {
  const zone = getZone(s), ray = unit(direction), range = getSkillRange(s,'ability2') * clamp(finite(fraction) ? fraction : 1,0,1);
  let point = {x:s.player.x,y:s.player.y};
  const count = Math.max(1,Math.ceil(range/8));
  for (let i=1;i<=count;i++) {
    const next = {x:s.player.x+ray.x*range*i/count,y:s.player.y+ray.y*range*i/count};
    if (!canStand(next,6,zone.walls,zone.bounds) || !clearLine(point,next,zone.walls)) break;
    point=next;
  }
  return point;
}
export function getEncounter(s: GameState): EncounterDef | null { return s.content.encounters.find(e => e.id === s.encounterId) ?? null; }
export function getZone(s: GameState): ZoneDef {
  const encounter = getEncounter(s);
  if ((s.phase === 'arena' || s.phase === 'result') && encounter) {
    const zone=getDefinition(s.content.arenas,encounter.arenaId).zone,map=getMap(encounter.arenaId);
    return map?{...zone,walls:[...zone.walls,...sessionGates(map,s.visitedPlaces??[])]}:zone;
  }
  return getWorldZone(s.content,s.regionId,s.progress.restoredIds);
}
export function getCheckpoint(s: GameState): { regionId: string; point: Vec2; activeHeroId: string; squadIds: string[] } {
  const point = s.returnPoint && (s.phase === 'arena' || s.phase === 'result') ? s.returnPoint : s.player;
  return { regionId: s.regionId, point: { x: point.x, y: point.y }, activeHeroId: s.activeHeroId, squadIds: [...s.progress.squad] };
}
export function nearby(s: GameState): EncounterDef | null {
  return s.content.encounters.filter(e => !e.activity && e.regionId === s.regionId && canApproachEncounter(s.player, e) && encounterUnlocked(e,s.progress.restoredIds)).sort((a, b) => distance(s.player, a) - distance(s.player, b))[0] ?? null;
}
export function getView(s: GameState) {
  const heads=s.tactics?.dragon?s.enemies:null;
  const boss = heads?.find(e=>e.telegraph) ?? s.enemies.find(e => e.kind === 'boss' && e.hp > 0) ?? s.enemies.find(e => e.kind === 'boss') ?? null, combat = s.heroCombat[s.activeHeroId]!;
  const encounter = getEncounter(s) ?? nearby(s), hero = getActiveHero(s), weapon = getWeapon(s);
  const cooldowns: Cooldowns = { ...combat.cooldowns, swap: s.swapCooldown, dodge: s.dodgeCharges > 0 ? 0 : s.dodgeRechargeRemaining };
  const service = s.content.restorations.find(r => r.regionId === s.regionId && r.kind === 'workshop' && s.progress.restoredIds.includes(r.id) && (distance(s.player, r.point) <= 165 || (r.id==='q11-r5'&&encounter?.restorationId===r.id&&canApproachEncounter(s.player,encounter)))) ?? null;
  return {
    phase: s.phase, hero, weapon, hp: s.player.hp, maxHp: s.player.maxHp, boss, bossHp: heads?.reduce((sum,e)=>sum+e.hp,0) ?? boss?.hp ?? 0, maxBossHp: heads?.reduce((sum,e)=>sum+e.maxHp,0) ?? boss?.maxHp ?? 0,
    encounter, cooldowns, ultimate: combat.ultimate, ultimateMax: s.content.combat.ultimateMax,
    wave: encounter?.waveSpawnIds && s.waveIndex !== undefined ? { current: s.waveIndex + 1, total: encounter.waveSpawnIds.length } : null,
    tactical: s.tactics ? { shield: combat.shield && combat.shield.until > s.tick ? combat.shield.hp : 0, focus: (combat.focusUntil ?? 0) > s.tick } : null,
    dodgeCharges: s.dodgeCharges, maxDodgeCharges: s.content.combat.dodgeCharges, dodgeRechargeRemaining: s.dodgeRechargeRemaining,
    weaponLevel: s.progress.items[s.progress.equipment[s.activeHeroId]!]!.level,
    targetId: s.phase === 'arena' ? targetFor(s, weapon.range)?.id ?? null : null, manualTargetId: s.targetId,
    aim: s.aim, message: s.message, result: s.result, service,
    nextEncounter: s.content.encounters.find(e => e.regionId === s.regionId && encounterUnlocked(e,s.progress.restoredIds) && !s.progress.rewardedIds.includes(e.rewardId)) ?? null,
    canScout: s.phase === 'world' && nearby(s) !== null, canEnter: s.phase === 'scout', canDecline: s.phase === 'scout',
    canRetreat: s.phase === 'arena', canReturn: s.phase === 'result' && !!s.result?.committed,
    canSwap: s.phase !== 'result' && s.swapCooldown <= 0, canEquip: s.phase === 'world' || s.phase === 'scout',
    canUpgrade: s.phase === 'world' && service !== null,
    canAbility1: s.phase === 'arena' && combat.cooldowns.ability1 <= 0 && s.dodgeRemaining <= 0,
    canAbility2: s.phase === 'arena' && combat.cooldowns.ability2 <= 0 && s.dodgeRemaining <= 0,
    canUltimate: s.phase === 'arena' && combat.ultimate >= s.content.combat.ultimateMax && s.dodgeRemaining <= 0
  };
}

function event(s: GameState, type: GameEvent['type'], sourceId = 'player', targetId?: string): void {
  const entry: GameEvent = { id: ++s.eventSerial, tick: s.tick, type, sourceId };
  if (targetId !== undefined) entry.targetId = targetId;
  s.events.push(entry); if (s.events.length > 32) s.events.splice(0, s.events.length - 32);
}
function effect(s: GameState, kind: Effect['kind'], at: Vec2, radius: number, duration: number, color: number, angle = 0): Effect {
  const entry: Effect = { id: ++s.effectSerial, kind, x: at.x, y: at.y, radius, ttl: duration, maxTtl: duration, color, angle };
  s.effects.push(entry);
  if (s.effects.length > 128) s.effects.splice(0, s.effects.length - 128);
  return entry;
}
function pose(actor: Actor, next: Pose, duration: number): void { actor.pose = next; actor.poseTime = 0; actor.poseRemaining = duration; delete actor.action; }
function selectHero(s: GameState, id: string): void {
  delete s.heroCombat[s.activeHeroId]!.parryUntil;
  s.heroHp[s.activeHeroId] = s.player.hp;
  const hero = getDefinition(s.content.heroes, id), item = s.progress.items[s.progress.equipment[id]!]!;
  s.activeHeroId = hero.id; s.selectedWeaponId = item.definitionId;
  s.player.heroId = id; s.player.weaponId = item.definitionId; s.player.maxHp = heroMaxHp(s.content, s.progress, id); s.player.hp = s.heroHp[id]!;
  s.pendingHits = []; s.aim = null; s.dodgeRemaining = 0; pose(s.player, 'idle', 0);
  if (s.tactics) { delete s.tactics.evade; s.invulnerableFor = 0; }
}
function resetCombat(s: GameState): void {
  for (const id of s.progress.squad) { s.heroHp[id] = heroMaxHp(s.content, s.progress, id); s.heroCombat[id] = freshHeroCombat(s.content); }
  s.player.maxHp = heroMaxHp(s.content, s.progress, s.activeHeroId); s.player.hp = s.player.maxHp;
  s.dodgeCharges = s.content.combat.dodgeCharges; s.dodgeRechargeRemaining = 0; s.dodgeRemaining = 0; s.invulnerableFor = 0; s.swapCooldown = 0;
  s.pendingHits = []; s.projectiles = []; s.targetId = null; s.aim = null;
  delete s.tactics;
}
/** Call only with a projection returned after a durable transaction commits. */
export function applyProgress(s: GameState, progress: ProgressView): void {
  if (s.phase === 'arena') throw new Error('Cannot replace progress during combat');
  validateProgress(s.content, progress);
  if (s.phase === 'result' && s.result?.kind === 'victory' && (!progress.rewardedIds.includes(s.result.rewardId) || !progress.restoredIds.includes(s.result.restorationId))) throw new Error('Victory is not committed');
  const changedRegion = progress.regionId !== s.regionId;
  if (changedRegion && s.phase === 'result') throw new Error('Cannot change result region');
  s.progress = structuredClone(progress); s.regionId = progress.regionId;
  if (s.phase === 'result' && s.result) {
    s.result.committed = true;
    s.message = s.result.kind === 'victory' ? (s.result.firstClear ? 'Победа сохранена. Место восстановлено, награда получена.' : 'Победа сохранена. Первая награда уже получена ранее.') : 'Результат сохранён. Прежний прогресс остаётся с вами.';
    return;
  }
  s.activeHeroId = progress.activeHeroId;
  const item = progress.items[progress.equipment[s.activeHeroId]!]!;
  s.selectedWeaponId = item.definitionId; s.player.heroId = s.activeHeroId; s.player.weaponId = item.definitionId;
  if (changedRegion) { s.player.x = progress.point.x; s.player.y = progress.point.y; s.phase = 'world'; s.encounterId = null; }
  resetCombat(s);
}
function finish(s: GameState, kind: Result['kind']): void {
  const encounter = getEncounter(s);
  if (s.phase !== 'arena' || !encounter) return;
  s.result = { kind, encounterId: encounter.id, rewardId: encounter.rewardId, restorationId: encounter.restorationId, firstClear: kind === 'victory' && !s.progress.rewardedIds.includes(encounter.rewardId), committed: false };
  s.phase = 'result'; s.pendingHits = []; s.projectiles = []; s.aim = null; s.dodgeRemaining = 0;
  if (s.tactics) { delete s.tactics.incoming;delete s.tactics.fields;s.tactics.zones=[]; delete s.tactics.evade; }
  s.enemies.forEach(e => { e.telegraph = null; });
  s.message = kind === 'victory' ? 'Победа. Сохраняем результат…' : kind === 'retreat' ? 'Отступление. Сохраняем возвращение…' : 'Отряд выбыл. Сохраняем возвращение…';
  event(s, 'result');
}

function spawnWave(s: GameState, encounter: EncounterDef, index: number): Enemy[] {
  const ids = encounter.waveSpawnIds?.[index];
  if (encounter.waveSpawnIds && !ids) throw new Error('Invalid wave index');
  return encounter.enemySpawns.filter(spawn => !ids || ids.includes(spawn.id)).map(spawn => {
    const def = getDefinition(s.content.enemies, spawn.enemyId),hp=spawnHp(def.maxHp,!!s.progress.growth,encounter.id,spawn.id);
    return { ...(encounter.arenaId===THICKET&&def.kind==='mob'?{watch:{mode:'guard' as const,last:{x:spawn.x,y:spawn.y},until:0}}:{}), id: 'enemy:' + encounter.id + ':' + spawn.id, definitionId: def.id, x: spawn.x, y: spawn.y, radius: def.radius, hp, maxHp: hp, facing: { x: -1, y: 0 }, pose: 'idle' as const, poseTime: 0, poseRemaining: 0, kind: def.kind, ...(def.art?{art:def.art}:{}), ...(def.art==='bestiary'?{cycle:cycleFor(def.id)}:{}), color: def.color, damage: def.damage, attackCooldown: 1, telegraph: null };
  });
}
// One committed lane determines both flanks, including after reload.
export function arrivalPoints(s:GameState){
 const a=s.waveArrival;
 if(!a)return [];
 const e=getEncounter(s);
 return e?.edition&&e.activity&&e.waveSpawnIds?[a,{x:a.x,y:e.enemySpawns[2]!.y}]:[a];
}
/** A single authoritative objective transition per tick. No rewards or combat reset between waves. */
function advanceObjective(s: GameState): boolean {
  const encounter = getEncounter(s);
  if (!encounter || s.phase !== 'arena') return false;
  const waves = encounter.waveSpawnIds, index = s.waveIndex ?? 0;
  const last = !waves || index === waves.length - 1;
  const ids = last && encounter.objectiveSpawnIds ? encounter.objectiveSpawnIds : waves?.[index];
  // Every named target must exist and be defeated; a missing target is never a victory.
  const cleared = ids ? ids.length > 0 && ids.every(id => s.enemies.some(e => e.id === 'enemy:' + encounter.id + ':' + id && e.hp <= 0))
    : s.enemies.length > 0 && s.enemies.every(e => e.hp <= 0);
  if (!cleared) return false;
  if (waves && !last) {
    // Retain defeated actors for existing death presentation. All living combat state,
    // projectile and cooldown clocks remain in this same fixed-step session.
    if(encounter.waveWarningTicks){
      if(!s.waveArrival){
        const spawn=encounter.enemySpawns.find(p=>p.id===waves[index+1]![0])!;
        // Announce a fixed lane away from the party. Do not track a moving hero.
        const lane=encounter.activity&&encounter.edition?
          {x:s.player.x>512?122:spawn.x,y:spawn.y}:distance(s.player,spawn)<350?getZone(s).spawn:spawn;
        s.waveArrival={tick:s.tick+encounter.waveWarningTicks,x:lane.x,y:lane.y};
        s.targetId=null;
      }
      if(s.tick<s.waveArrival.tick)return true;
    }
    s.waveIndex = index + 1;
    const arriving=spawnWave(s, encounter, s.waveIndex);
    if(s.waveArrival){
      arrivalPoints(s).forEach(({x,y},i)=>Object.assign(arriving[i]!,{x,y}));
      delete s.waveArrival;
    }
    s.enemies.push(...arriving);
    s.targetId = null;
    s.message = 'Волна ' + (s.waveIndex + 1) + ' из ' + waves.length;
  } else finish(s, 'victory');
  return true;
}

export function command(s: GameState, action: Command): boolean {
  if (action.type === 'scout') {
    if (s.phase !== 'world') return false;
    const encounter = action.id ? s.content.encounters.find(e => e.id === action.id && e.regionId === s.regionId) : nearby(s);
    if (!encounter || !canApproachEncounter(s.player, encounter) || !encounterUnlocked(encounter,s.progress.restoredIds)) return false;
    s.encounterId = encounter.id; s.phase = 'scout'; s.message = encounter.threat;
    event(s, 'scout', 'player', encounter.id); return true;
  }
  if (action.type === 'decline') {
    if (s.phase !== 'scout') return false;
    s.phase = 'world'; s.encounterId = null; s.message = 'Можно исследовать карту дальше.'; return true;
  }
  if (action.type === 'enter') {
    const encounter = getEncounter(s);
    if (s.phase !== 'scout' || !encounter || !canApproachEncounter(s.player, encounter) || !encounterUnlocked(encounter,s.progress.restoredIds)) return false;
    s.returnPoint = { x: s.player.x, y: s.player.y };
    const arena = getDefinition(s.content.arenas, encounter.arenaId).zone;
    resetCombat(s); s.player.x = arena.spawn.x; s.player.y = arena.spawn.y; s.player.facing = { x: 1, y: 0 }; pose(s.player, 'idle', 0);
    if (encounter.waveSpawnIds) s.waveIndex = 0; else delete s.waveIndex;
    s.enemies = spawnWave(s, encounter, 0);
    startLog(s); s.phase = 'arena'; notes.delete(s); s.result = null; s.effects = [];
    if (s.progress.growth||encounter.tacticalRules === 'reference-v1') s.tactics = {zones:[]};
    if(encounter.arenaId===LAIR)s.tactics!.dragon={cursor:0,remaining:0,ready:s.tick+90};
    if(getMap(encounter.arenaId))s.visitedPlaces=[];else delete s.visitedPlaces;
    s.message = 'Автоатака в пределах дальности. Двигайтесь, используйте навыки и уклонение.';
    event(s, 'enter', 'player', encounter.id); return true;
  }
  if (action.type === 'retreat') { if (s.phase !== 'arena') return false; finish(s, 'retreat'); return true; }
  if (action.type === 'return') {
    if (s.phase !== 'result' || !s.returnPoint || !s.result?.committed) return false;
    if(s.currentContent){s.content=s.currentContent;delete s.currentContent;}
    delete s.waveArrival;
    s.player.x = s.returnPoint.x; s.player.y = s.returnPoint.y; s.phase = 'world'; delete s.visitedPlaces; delete s.waveIndex; s.enemies = []; s.effects = []; s.result = null; s.encounterId = null; s.returnPoint = null;
    resetCombat(s); pose(s.player, 'idle', 0); s.message = 'Вы вернулись к месту входа.'; event(s, 'return'); return true;
  }
  if (action.type === 'swap') {
    if (s.phase === 'result' || s.swapCooldown > 0) return false;
    const squad = s.progress.squad, current = squad.indexOf(s.activeHeroId);
    const id = action.id ?? [...squad.slice(current + 1), ...squad.slice(0, current)].find(id => s.phase !== 'arena' || s.heroHp[id]! > 0);
    if (!id || id === s.activeHeroId || !squad.includes(id) || (s.phase === 'arena' && s.heroHp[id]! <= 0)) return false;
    selectHero(s, id); s.swapCooldown = s.phase === 'arena' ? s.content.combat.swapCooldown : 0;
    s.message = 'Активный герой: ' + getActiveHero(s).name; event(s, 'swap'); return true;
  }
  if (action.type === 'target') {
    if (s.phase !== 'arena') return false;
    if (action.id === undefined) { s.targetId = null; return true; }
    const enemy = s.enemies.find(e => e.id === action.id && e.hp > 0);
    if (!enemy) return false;
    s.targetId = enemy.id; return true;
  }
  if (action.type === 'aim') {
    if (s.phase !== 'arena' || ![action.direction.x, action.direction.y].every(finite) || Math.hypot(action.direction.x, action.direction.y) < 0.001) return false;
    if (action.skill === 'ability2' && !canAimSecond(s)) return false;
    s.aim = { skill: action.skill, direction: unit(action.direction), ...(finite(action.fraction) ? {fraction:clamp(action.fraction,0,1)} : {}) }; return true;
  }
  if (action.type === 'cancel-aim') { const existed = s.aim !== null; s.aim = null; return existed; }
  return false;
}

/** Pure reference solver used by core tests. The live host supplies actual Arcade. */
export const resolveMovement: MovementPort = (requests, walls, bounds, dt) => {
  const out: Record<string, Vec2> = {};
  for (const request of requests) {
    let x = request.x, y = request.y;
    const dx = request.vx * dt, dy = request.vy * dt;
    const slices = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, request.radius * 0.45)));
    if (slices > 512) throw new Error('Movement exceeds reference collision budget');
    for (let i = 0; i < slices; i++) {
      const nx = clamp(x + dx / slices, bounds.x + request.radius, bounds.x + bounds.width - request.radius);
      if (canStand({ x: nx, y }, request.radius, walls, bounds)) x = nx;
      const ny = clamp(y + dy / slices, bounds.y + request.radius, bounds.y + bounds.height - request.radius);
      if (canStand({ x, y: ny }, request.radius, walls, bounds)) y = ny;
    }
    out[request.id] = { x, y };
  }
  return out;
};
export function clearLine(a: Vec2, b: Vec2, walls: readonly Rect[]): boolean {
  for (const wall of walls) {
    let lo = 0, hi = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    const p = [-dx, dx, -dy, dy], q = [a.x - wall.x, wall.x + wall.width - a.x, a.y - wall.y, wall.y + wall.height - a.y];
    let hit = true;
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]!) < 1e-10) { if (q[i]! < 0) { hit = false; break; } }
      else { const t = q[i]! / p[i]!; if (p[i]! < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t); if (lo > hi) { hit = false; break; } }
    }
    if (hit && lo <= hi) return false;
  }
  return true;
}
function steering(enemy: Enemy, target: Vec2, zone: ZoneDef, travel=false): Vec2 {
  // A hit pose must not move an elite out of the promised recovery window.
  const recovery=enemy.cycle?.memory&&enemy.cycle.recovery;
  const resting=recovery&&enemy.attackCooldown>(recovery==='blight'?2:.1);
  if(enemy.kind==='object'||resting||enemy.telegraph||enemy.cycle&&enemy.pose==='attack'||
     (distance(enemy,target)<(travel?8:approach(enemy))&&(!enemy.watch||clearLine(enemy,target,zone.walls))))return {x:0,y:0};
  const desired = unit({ x: target.x - enemy.x, y: target.y - enemy.y }), angle = Math.atan2(desired.y, desired.x);
  let best: Vec2 = { x: 0, y: 0 }, score = -Infinity;
  // The foundation has bounded local steering, not general pathfinding or adaptive AI.
  for (const turn of [0, 0.6, -0.6, 1.1, -1.1, 1.57, -1.57]) {
    const dir = { x: Math.cos(angle + turn), y: Math.sin(angle + turn) };
    const probe = { x: enemy.x + dir.x * 36, y: enemy.y + dir.y * 36 };
    if (!canStand(probe, enemy.radius, zone.walls, zone.bounds)) continue;
    const candidate = desired.x * dir.x + desired.y * dir.y - Math.abs(turn) * 0.02;
    if (candidate > score) { best = dir; score = candidate; }
  }
  return best;
}
function gainUltimate(s: GameState, amount: number, heroId = s.activeHeroId): void {
  const combat = s.heroCombat[heroId]; if (!combat || s.heroHp[heroId]! <= 0) return;
  const before=combat.ultimate;
  combat.ultimate = Math.min(s.content.combat.ultimateMax, combat.ultimate + amount);
  resolved(s,'charge',heroId,heroId,combat.ultimate-before);
}
function statusFor(enemy: Enemy): TacticalStatus {
  return enemy.status ?? (enemy.status = {markUntil:0,slowUntil:0,slowLockUntil:0,exposeUntil:0,stunUntil:0,controlLockUntil:0});
}
function hasten(s:GameState,owner:string,key:'ability1'|'ability2'){
 const combat=s.heroCombat[owner]!,time=combat.cooldowns[key];
 if(time<=.35)return '';
 combat.cooldowns[key]=Math.max(.35,time-1.2);
 const saved=time-combat.cooldowns[key];
 resolved(s,'hasten',owner,owner,saved);
 return ' · '+(key==='ability1'?'I':'II')+' −'+(saved<.05?'<0,05':saved.toFixed(1).replace('.',','))+' с';
}
function tacticalDamage(s: GameState, enemy: Enemy, damage: number, owner: string, tag?: ContactTag): number {
  if (!s.tactics||enemy.kind==='object') return damage;
  const st = statusFor(enemy);
  let factor = st.exposeUntil > s.tick ? 1.2 : 1;
  if (owner === 'yaga' && st.slowUntil > s.tick) factor *= rules.slowFactor(s.progress,owner);
  if (tag === 'precision' && st.markUntil > s.tick) { st.markUntil=0; factor*=1.35;resolved(s,'consume',owner,enemy.id);
    const faster=owner==='ivan'&&s.heroHp[owner]!>0&&rules.mastery(s.progress,owner,'ability2')?hasten(s,owner,'ability1'):'';
    signal(s,'Точно по метке · +35%'+faster,4); }
  if (tag === 'heavy' && st.slowUntil > s.tick) { resolved(s,'break',owner,enemy.id);signal(s,s.progress.growth?'Раскол · защита раскрыта':'Броня раскрыта · +20%',4); st.slowUntil=0; st.exposeUntil=s.tick+(enemy.kind==='boss'?90:180); }
  return Math.max(1,Math.round(damage*factor));
}
function applyContactTag(s: GameState, enemy: Enemy, owner:string, tag?: ContactTag): void {
  if (!s.tactics || !tag || enemy.hp <= 0 || enemy.kind==='object') return;
  const st=statusFor(enemy);
  if (tag==='mark' && st.markUntil<=s.tick) {
    resolved(s,'mark',owner,enemy.id);
    st.markUntil=s.tick+rules.markTicks(s.progress,owner);
    const options=[s.heroHp.dobrynya!>0?'выпад':'',s.heroHp.ivan!>0?'выстрел Ивана':''].filter(Boolean);
    signal(s,s.progress.growth?'Метка · '+getDefinition(s.content.heroes,owner).name:options.length?'Метка · '+options.join(' или '):'Метка наложена',2,80);
  }
  if (tag==='snare' && st.slowUntil<=s.tick && st.slowLockUntil<=s.tick) {
    signal(s,s.heroHp.vanguard!>0?'Замедление · удар Стража I':s.heroHp.dobrynya!>0?'Замедление · натиск Добрыни':'Цель замедлена',2,70);
    resolved(s,'slow',owner,enemy.id);
    st.slowUntil=s.tick+(enemy.kind==='boss'?90:owner==='yaga'&&rules.mastery(s.progress,owner,'ability1')?210:180);
    st.slowLockUntil=s.tick+(enemy.kind==='boss'?360:300);
  }
  if (enemy.kind!=='mob' || st.controlLockUntil>s.tick) return;
  if (tag==='vortex') {
    st.stunUntil=s.tick+rules.vortexTicks;st.controlLockUntil=s.tick+rules.controlLockTicks;
    enemy.telegraph=null;enemy.attackCooldown=Math.max(enemy.attackCooldown,.65);
  }
  if (tag==='knockback') {
    st.controlLockUntil=s.tick+rules.controlLockTicks;
    const dir=unit({x:enemy.x-s.player.x,y:enemy.y-s.player.y}),zone=getZone(s);
    // Short, bounded displacement along a collision-safe ray, never a teleport through a wall.
    for(let i=0;i<8;i++){
      const point={x:enemy.x+dir.x*8,y:enemy.y+dir.y*8};
      if(!canStand(point,enemy.radius,zone.walls,zone.bounds)||!clearLine(enemy,point,zone.walls))break;
      enemy.x=point.x;enemy.y=point.y;
    }
  }
}
function hurtEnemy(s: GameState, enemy: Enemy, damage: number, grantsCharge = true, owner = s.activeHeroId, charge = s.content.combat.ultimateGainPerHit, projectile?: ProjectileContact, tier: FeedbackTier = 'auto', tag?: ContactTag): void {
  if (enemy.hp <= 0 || damage <= 0) return;
  if(enemy.watch&&clearLine(enemy,s.player,getZone(s).walls))engage(enemy,s);
  const before = enemy.hp;
  // One successful auto contact spends the owner's tokens, even after a swap.
  const source=s.heroCombat[owner];
  if(s.tactics && tier==='auto' && source && s.heroHp[owner]!>0&&!projectile?.shot.pierced){
    if(s.progress.growth&&owner==='ivan'&&(source.focusUntil??0)>s.tick){
      damage=Math.round(damage*rules.focusFactor(s.progress,owner));delete source.focusUntil;
      signal(s,'Прицел · стрела усилена',2);
    }
    const bonus=((source.boostUntil??0)>s.tick?getDefinition(s.content.heroes,owner).passive.amount:0)
      + ((source.feastUntil??0)>s.tick ? .2 : 0);
    if(bonus>0){
      damage=Math.round(damage*(1+Math.min(.4,bonus)));
      signal(s,'Усиленная автоатака · '+getDefinition(s.content.heroes,owner).name,3);
      resolved(s,'boost',owner,enemy.id);delete source.boostUntil;delete source.feastUntil;
    }
  }
  if(notes.get(s)?.failure)notes.delete(s);
  damage=tacticalDamage(s,enemy,damage,owner,tag);
  if(tier!=='auto')signal(s,'Попадание · '+Math.min(enemy.hp,damage),1,28);
  enemy.hp = Math.max(0, enemy.hp - damage); pose(enemy, enemy.hp > 0 ? 'hit' : 'dead', enemy.hp > 0 ? (enemy.art==='wolf'?4/12:.15) : 999);
  if(enemy.definitionId===SEAL&&!enemy.hp){
    const heart=s.enemies.find(e=>e.definitionId===SOURCE);
    signal(s,'Печать разбита · эхо стихло',6,120);
    if(heart?.echoPending){heart.echoPending=false;heart.telegraph=null;heart.attackCooldown=1.75;}
  }
  if(enemy.hp<=0&&s.tactics?.dragon){
    const t=s.tactics;
    if(t.incoming)t.incoming=t.incoming.filter(shot=>shot.owner!==enemy.id);
    t.dragon!.remaining=0;
    t.dragon!.ready=s.tick+84;
  }
  if (enemy.hp <= 0) { clearSource(s,enemy.id);enemy.telegraph = null; if (s.targetId === enemy.id) s.targetId = null; }
  if (grantsCharge) gainUltimate(s, charge*(tier==='auto'?rules.autoCharge(s.progress,owner):1), owner);
  const cue = effect(s, 'hit', enemy, 28, enemy.hp <= 0 ? .75 : .42, 0xffd791);
  cue.feedback = { sourceId: owner, targetId: enemy.id, damage: before - enemy.hp, fatal: enemy.hp <= 0,
    direction: projectile ? { ...projectile.shot.direction } : unit({ x: enemy.x - s.player.x, y: enemy.y - s.player.y }), tier };
  if (projectile) cue.projectile = projectile;
  resolved(s,'hit',owner,enemy.id,before-enemy.hp);
  event(s, 'hit', 'player', enemy.id);
  applyContactTag(s,enemy,owner,tag);
}
function grantShield(s:GameState, id:string, source?:string):void {
  const recipient=s.heroCombat[id]!, shield=recipient.shield, {hp,ticks}=rules.shieldStats(s.progress,source??id,!!source);
  if(shield && (source||shield.source) && shield.until>s.tick && shield.hp>=hp)return;
  recipient.shield=source ? {hp,until:s.tick+ticks,source,chargeLeft:0}
    : {hp,until:s.tick+ticks,chargeLeft:s.content.combat.ultimateGainPerHit};
}

function parry(s:GameState):void {
  const id=s.activeHeroId, combat=s.heroCombat[id]!;
  delete combat.parryUntil;
  combat.boostUntil ??= s.tick+rules.boostTicks(s.progress,id);
  gainUltimate(s,s.content.combat.ultimateGainPerHit,id);
  const flash=effect(s,'pulse',s.player,49,.24,0xffcf70);
  flash.heroId=id;flash.parried=true;if(s.practice)s.practice.parries++;
}

function counter(s:GameState, target:Enemy):number {
  const id=s.activeHeroId, weapon=grip(s);
  if(target.hp>0 && distance(s.player,target)<=weapon.range+target.radius && clearLine(s.player,target,getZone(s).walls)){
    const direction=unit({x:target.x-s.player.x,y:target.y-s.player.y});
    s.player.facing=direction;
    const slash=effect(s,'slash',s.player,weapon.range,.28,weapon.color,Math.atan2(direction.y,direction.x));
    slash.melee=true;slash.tier='skill';slash.heroId=id;
    const before=target.hp;
    hurtEnemy(s,target,rules.counterDamage(damageScale(s)),false,id,0,undefined,'skill','mark');
    return before-target.hp;
  }
  return 0;
}

// Transient paint only. Absorption is distinct from casting a shield.
const wards=new WeakSet<Effect>();
export function isWardAbsorption(effect:Effect){return wards.has(effect)}

function hurtPlayer(s: GameState, damage: number, sourceId: string, move?:Move): void {
  if (damage<=0 || s.invulnerableFor > 0 || s.phase !== 'arena') return;
  const source=s.enemies.find(enemy=>enemy.id===sourceId);
  const combat=s.heroCombat[s.activeHeroId]!,shield=combat.shield;
  if(source?.kind!=='object'&&combat.curse&&combat.curse.until>s.tick&&combat.curse.owner!==sourceId&&source&&source.hp>0&&
     (!move||patterns[move].kind!=='field')){
    damage=Math.round(damage*1.25);
    delete combat.curse;
    effect(s,'pulse',s.player,49,.33,0xe29bff);
  }
  const passive = rules.passiveFor(getActiveHero(s),s.progress);
  let amount = Math.max(1, Math.round(damage * (passive.kind === 'guard' && (!s.tactics || s.activeHeroId !== 'yaga') ? 1 - passive.amount : 1)));
  const kind=move?patterns[move].kind:source?.kind==='object'?'field':'melee';
  const armor=rules.protection(s.progress,s.activeHeroId,kind);
  if(armor){
    const unprotected=amount;
    amount=Math.max(1,Math.round(amount*(1-armor)));
    resolved(s,'armor',s.activeHeroId,sourceId,unprotected-amount);
    if(amount<unprotected)signal(s,'Доспех сберёг '+(unprotected-amount)+' ОЗ',3);
  }
  let retaliation:Enemy|undefined,absorbed=0,wardCue='';
  if(kind==='melee' && s.tactics && source && source.kind!=='object' && (combat.parryUntil??0)>s.tick){
    const reduced=Math.round(amount*rules.parryFraction(s.progress,s.activeHeroId));
    if(reduced<amount){
    parry(s);
    resolved(s,'parry',s.activeHeroId,sourceId,amount-reduced);
    amount=reduced;
    retaliation=source;
    }
  }
  if(s.tactics&&shield&&shield.until>s.tick&&shield.hp>0){
    absorbed=Math.min(shield.hp,amount);shield.hp-=absorbed;amount-=absorbed;
    resolved(s,'absorb',shield.source??s.activeHeroId,s.activeHeroId,absorbed);
    if(!shield.triggered&&absorbed>0&&amount<s.player.hp){
      if(shield.source&&s.heroHp[shield.source]!>0&&rules.mastery(s.progress,shield.source,'ability1')){
        shield.triggered=true;
        if(!combat.feastUntil){
          combat.feastUntil=s.tick+240;
          resolved(s,'wardBoost',shield.source,s.activeHeroId);
          wardCue=' · '+getActiveHero(s).name+' +20%';
        }
      }else if(!shield.source&&kind!=='field'&&rules.mastery(s.progress,s.activeHeroId,'ability2')){
        shield.triggered=true;
        resolved(s,'wide',s.activeHeroId,s.activeHeroId);
        combat.wideUntil??=s.tick+240;
      }
    }
    if(shield.source){
      const owner=s.heroCombat[shield.source]!;
      if(s.heroHp[shield.source]!>0){
        owner.boostUntil ??=s.tick+rules.boostTicks(s.progress,shield.source);
        const charge=Math.min(owner.wardBudget??0,absorbed*.4);
        owner.wardBudget=(owner.wardBudget??0)-charge;
        gainUltimate(s,charge,shield.source);
      }
    }else{
      const charge=Math.min(shield.chargeLeft,absorbed*.4);shield.chargeLeft-=charge;gainUltimate(s,charge);
    }
    if(!retaliation)signal(s,s.progress.growth&&shield.source?'Василиса · оберег поглотил '+absorbed+wardCue:(shield.source?'Оберег · поглощено ':'Щит поглотил ')+absorbed,shield.source?4:3,54);
    const flash=effect(s,'pulse',s.player,34,.24,0x88dcb7);
    if(shield.source)wards.add(flash);
  }
  // Resolve the reduced hit and any ward first. A wiped squad cannot
  // counter, even when the last objective is also one hit from death.
  if(retaliation){
    const survives=amount<s.player.hp || s.progress.squad.some(id=>id!==s.activeHeroId && s.heroHp[id]!>0);
    const dealt=survives?counter(s,retaliation):0;
    resolved(s,'counter',s.activeHeroId,retaliation.id,dealt);
    const faster=dealt&&amount<s.player.hp&&rules.mastery(s.progress,s.activeHeroId,'ability1')?hasten(s,s.activeHeroId,'ability2'):'';
    const saved=absorbed?(shield?.source?' · оберег ':' · щит ')+absorbed:'';
    signal(s,'Парирование · '+(dealt?'контрудар '+dealt:'без ответа')+saved+wardCue+faster,5,68);
  }
  if(amount<=0)return;
  if(!retaliation)signal(s,'Урон −'+Math.min(s.player.hp,amount),2,28);
  const before = s.player.hp;
  s.player.hp = Math.max(0, s.player.hp - amount); s.heroHp[s.activeHeroId] = s.player.hp;
  effect(s, 'hit', s.player, 24, s.player.hp <= 0 ? .75 : .42, 0xf48691).feedback = { sourceId, targetId: 'player', heroId: s.activeHeroId,
    damage: before - s.player.hp, fatal: s.player.hp <= 0, tier: source?.kind === 'boss' ? 'skill' : 'auto',
    direction: source ? unit({ x: s.player.x - source.x, y: s.player.y - source.y }) : { ...s.player.facing } };
  resolved(s,'hurt',sourceId,s.activeHeroId,before-s.player.hp);
  if(move==='drain'&&source){
    const healed=drainAmount(source,before-s.player.hp);
    if(healed>0){
      const cue=effect(s,'pulse',source,39,.48,0x93f1ac);
      cue.healed=healed;cue.sourceId=source.id;
    }
  }
  event(s, 'hit', sourceId, 'player');
  if (s.player.hp > 0) { s.pendingHits = []; pose(s.player, 'hit', 0.15); }
  else {
    const next = s.progress.squad.find(id => s.heroHp[id]! > 0);
    if (next) { selectHero(s, next); event(s, 'swap'); }
    else { pose(s.player, 'dead', 999); finish(s, 'defeat'); }
  }
}
function targetFor(s: GameState, range: number, active=false): Enemy | null {
  const walls = getZone(s).walls;
  const valid = s.enemies.filter(e => e.hp > 0 && (active||!e.watch||e.id===s.targetId||e.watch.mode==='chase') && distance(s.player, e) <= range + e.radius && clearLine(s.player, e, walls));
  return valid.find(e => e.id === s.targetId) ?? valid.sort((a, b) => distance(s.player, a) - distance(s.player, b))[0] ?? null;
}
function damageScale(s: GameState): number {
  return ownedDamageScale(s.content, s.progress, s.activeHeroId);
}
function projectileSpec(weapon: WeaponDef): ProjectileSpec | null {
  return weapon.kind === 'blade' ? null : weapon.projectile ?? { visual: 'ice', speed: 330, radius: 5 };
}
function prepareShot(s: GameState, hit: PendingHit, count: number, pattern: ShotPattern, burst = false): void {
  const weapon = hit.kind==='bolt'?getWeapon(s):grip(s), spec = projectileSpec(weapon)!;
  const cycle = weapon.gestureDuration ?? weapon.windup * 2, totalDuration = cycle * (burst ? count : 1), attackId = ++s.attackSerial;
  s.pendingHits = []; // A newly authored gesture interrupts an unreleased gesture.
  for (let i = 0; i < (burst ? count : 1); i++) s.pendingHits.push({ ...hit, direction: { ...hit.direction }, remaining: weapon.windup + i * cycle,
    shot: { spec: { ...spec }, emitter: weapon.emitter, count: burst ? 1 : count, total: count, index: burst ? i : 0, pattern, color: weapon.color, attackId } });
  pose(s.player, hit.kind === 'bolt' ? 'attack' : 'skill', totalDuration);
  s.player.action = { clip: weapon.kind === 'bow' ? 'bow' : 'cast', windup: weapon.windup, cycle, duration: totalDuration, direction: { ...hit.direction } };
}
function shotPath(s:GameState, range:number, direction:Vec2, lane:ReturnType<typeof shotPattern>[number],
    shot:Pick<NonNullable<PendingHit['shot']>,'spec'|'emitter'>) {
  const face = (direction.x - direction.y) < 0 ? -1 : 1;
  const origin = { x: s.player.x + lane.offset.x, y: s.player.y + lane.offset.y };
  if (getZone(s).walls.some(wall => segmentRect(s.player, origin, wall, shot.spec.radius) !== null)) return null;
  // Predict only the decorative endpoint at release. Collision, speed, range,
  // damage and the frozen ray below keep their existing authority.
  const maximum = range + 32, end = { x: origin.x + lane.direction.x * maximum, y: origin.y + lane.direction.y * maximum };
  let visualAt = 1;
  for (const wall of getZone(s).walls) { const at = segmentRect(origin, end, wall, shot.spec.radius); if (at !== null) visualAt = Math.min(visualAt, at); }
  for (const enemy of s.enemies) if (enemy.hp > 0) { const at = segmentCircle(origin, end, enemy, enemy.radius + shot.spec.radius); if (at !== null) visualAt = Math.min(visualAt, at); }
  return { origin, maximum, visualSpan:Math.max(1,visualAt*maximum),
      emitter: { x: face * (shot.emitter?.x ?? (shot.spec.visual === 'arrow' ? 43 : 36)),
        y: shot.emitter?.y ?? (shot.spec.visual === 'arrow' ? -80 : -89) } };
}

function releaseShot(s: GameState, hit: PendingHit): void {
  const shot = hit.shot!;
  for (const [i, lane] of shotPattern(hit.direction, shot.count, shot.pattern).entries()) {
    const part = shot.index + i;
    // Integer partition keeps the original skill's aggregate damage budget.
    let damage = Math.floor(hit.damage / shot.total) + (part < hit.damage % shot.total ? 1 : 0);
    const path=shotPath(s,hit.range,hit.direction,lane,shot);
    if(!path)continue;
    const owner=s.heroCombat[hit.heroId]!;
    if(!s.progress.growth&&s.tactics&&hit.heroId==='ivan'&&hit.kind==='bolt'&&(owner.focusUntil??0)>s.tick){
      damage=Math.round(damage*1.25);delete owner.focusUntil;signal(s,'Прицел · стрела усилена',2);
    }
    const tacticalTier:FeedbackTier=hit.kind==='ultimate'?'ultimate':hit.kind==='bolt'?'auto':'skill';
    s.projectiles.push({ id: ++s.projectileSerial, attackId: shot.attackId, heroId: hit.heroId, x: s.player.x + lane.offset.x, y: s.player.y + lane.offset.y,
      ...(s.tactics?{tacticalTier,...(hit.contactTag?{contactTag:hit.contactTag}:{})}:{}),
      direction: lane.direction, spec: { ...shot.spec }, damage, charge: hit.kind === 'ultimate' ? 0 : s.content.combat.ultimateGainPerHit / shot.total,
      travelled: 0, maximum:path.maximum, visualSpan:path.visualSpan, color: shot.color,
      emitter: path.emitter });
  }
  event(s, 'release', hit.heroId, String(shot.attackId));
}
function traceProjectile(s:GameState, shot:Projectile, travel:number, walls:readonly Rect[]) {
  const end = { x: shot.x + shot.direction.x * travel, y: shot.y + shot.direction.y * travel };
  let t = 1, contact = false, target: Enemy | null = null;
  // Walls win exact ties; actors behind a wall never receive the hit.
  for (const wall of walls) { const at = segmentRect(shot, end, wall, shot.spec.radius); if (at !== null && at <= t) { t = at; contact = true; target = null; } }
  for (const enemy of s.enemies) if (enemy.hp > 0 && enemy.id!==shot.pierced) {
    const profile=getDefinition(s.content.enemies,enemy.definitionId).projectileHurtProfile;
    if((profile||enemy.art)&&!clearLine(shot,enemy,walls))continue;
    const at=enemy.art?encounterArtContact(shot,travel,enemy):profile?projectileBodyContact(shot,travel,enemy,profile):segmentCircle(shot,end,enemy,enemy.radius+shot.spec.radius);
    if(at!==null&&(at<t||at===t&&!contact)){t=at;contact=true;target=enemy;}
  }
  return {end,t,contact,target};
}

// A spent fan may hit with its centre and expire at the edges. Only report
// failure on the last lane of a wholly missed volley.
const connectedLanes=new WeakSet<Projectile>();
function flyProjectiles(s: GameState, dt: number): void {
  const walls = getZone(s).walls;
  for (const shot of [...s.projectiles]) {
    const travel = Math.min(shot.spec.speed * dt, shot.maximum - shot.travelled);
    const {end,t,contact,target}=traceProjectile(s,shot,travel,walls);
    shot.x += (end.x - shot.x) * t; shot.y += (end.y - shot.y) * t; shot.travelled += travel * t;
    if (contact || shot.travelled >= shot.maximum - 1e-9) {
      const outcome = target ? 'enemy' : contact ? 'wall' : 'expire';
      const cue: ProjectileContact = { shot: { ...shot, emitter: { ...shot.emitter }, direction: { ...shot.direction }, spec: { ...shot.spec } }, outcome };
      if (target) {
        cue.targetId = target.id;
        const before=target.hp;
        if(shot.pierced&&(target.kind==='object'||target.art==='dragon')){s.projectiles.splice(s.projectiles.indexOf(shot),1);continue}
        hurtEnemy(s, target, shot.damage, shot.charge > 0, shot.heroId, shot.charge, cue,
        shot.tacticalTier ?? (shot.charge === 0 ? 'ultimate' : shot.charge < s.content.combat.ultimateGainPerHit ? 'skill' : 'auto'), shot.contactTag);
        if(shot.pierced){
          resolved(s,'pierce',shot.heroId,target.id,before-target.hp);
          signal(s,'Пробитие · '+(before-target.hp),3);
        }else if(s.progress.growth&&shot.tacticalTier==='auto'&&before>target.hp&&target.kind!=='object'&&target.art!=='dragon'){
          const item=rules.weaponOf(s.progress,shot.heroId);
          if(item.level===5&&item.definitionId==='composite-bow'&&shot.travelled<shot.maximum){
            shot.pierced=target.id;shot.charge=0;shot.damage=Math.floor(shot.damage*.5);
            shot.visualSpan=shot.maximum;continue;
          }
          if(item.level===5&&item.definitionId==='fire-staff'){
            const other=s.enemies.filter(e=>e!==target&&e.hp>0&&e.kind!=='object'&&e.art!=='dragon'&&distance(shot,e)<=88&&clearLine(shot,e,walls))
              .sort((a,b)=>distance(shot,a)-distance(shot,b)||a.id.localeCompare(b.id))[0];
            if(other){
              const prior=other.hp;
              hurtEnemy(s,other,Math.floor(shot.damage*.4),false,shot.heroId,0,undefined,'skill');
              resolved(s,'splash',shot.heroId,other.id,prior-other.hp);
              effect(s,'pulse',shot,88,.28,shot.color);
              signal(s,'Искры · '+(prior-other.hp),3);
            }
          }
        }
      }
      else if (contact) effect(s, 'hit', shot, 14, .14, shot.color).projectile = cue;
      else effect(s, 'projectile-expire', shot, 6, .12, shot.color).projectile = cue;
      if(shot.tacticalTier!=='auto' && (shot.tacticalTier || shot.charge<s.content.combat.ultimateGainPerHit)){
        const siblings=s.projectiles.filter(other=>other!==shot&&other.attackId===shot.attackId);
        if(target)siblings.forEach(other=>connectedLanes.add(other));
        else if(!siblings.length&&!connectedLanes.has(shot))
          missNote(s,contact?'Преграда · снаряд разбился':'Снаряд прошёл мимо',1,30);
      }
      s.projectiles.splice(s.projectiles.indexOf(shot), 1);
    }
  }
}
function gesture(s:GameState, hit:PendingHit, clip:'sword'|'cast', count:number, cycle:number):void {
  const duration=count*cycle;
  s.pendingHits=Array.from({length:count},(_,i)=>({...hit,remaining:hit.remaining+i*cycle,
    damage:Math.floor(hit.damage/count)+(i<hit.damage%count?1:0),
    contactTag:i===count-1?hit.contactTag:undefined}));
  pose(s.player,hit.kind==='blade'?'attack':'skill',duration);
  s.player.action={clip,windup:hit.remaining,cycle,duration,direction:{...hit.direction}};
}

/** Shared tap/drag geometry. Cooldowns, release and contact remain owned by step. */
function castGeometry(s:GameState, which:AimSkill|'auto', weapon:WeaponDef) {
  const hero=s.tactics?s.activeHeroId:null;
  let coneCos=which==='ability1'?rules.firstCone(weapon.kind):which==='ultimate'?.1:-1;
  let ranged=which!=='ability2' && projectileSpec(weapon)!==null;
  let count=which==='ultimate'?3:which==='auto'?1:2;
  let pattern:ShotPattern=which==='ultimate'?'fan':which==='auto'?'single':'parallel';
  if(which!=='auto'){
    if(hero==='dobrynya'){
      ranged=false;
      coneCos=which==='ability2'?.65:.2;
    }else if(hero==='vanguard'||hero==='yaga'&&which==='ultimate'){
      ranged=false;
      if(which==='ultimate')coneCos=-1;
    }else if(hero==='vasilisa'||hero==='ivan'&&which==='ability2'){
      ranged=which==='ability2';
      count=1;pattern='single';
    }
  }
  if(s.progress.growth){
    if(which==='auto')coneCos=weapon.kind==='blade'?rules.autoCone(s.progress,s.activeHeroId):-1;
    else coneCos=rules.sector(s.progress,s.activeHeroId,which,coneCos,(s.heroCombat[s.activeHeroId]!.wideUntil??0)>s.tick);
  }
  return {coneCos,ranged,count,pattern,burst:rules.sequentialShot(which,weapon)};
}
export function aimSector(s:GameState,key:AimSkill){
 const geometry=castGeometry(s,key,getWeapon(s));
 return geometry.ranged?null:Math.acos(geometry.coneCos);
}
function inSector(origin:Vec2,enemy:Enemy,direction:Vec2,coneCos:number){
  const to=unit({x:enemy.x-origin.x,y:enemy.y-origin.y});
  return coneCos<=-1||to.x*direction.x+to.y*direction.y>=coneCos;
}
function nearestLive(s:GameState){
  const alive=s.enemies.filter(e=>e.hp>0);
  return alive.find(e=>e.id===s.targetId) ?? alive.sort((a,b)=>distance(s.player,a)-distance(s.player,b))[0];
}
function independentCast(s:GameState,which:AimSkill){
 const skill=getAbility(s,which);
 return skill.heal>0 || !skill.damage || !!s.tactics && (
   s.activeHeroId==='vasilisa'&&which!=='ability2'||s.activeHeroId==='dobrynya'&&which==='ability1'||
   s.activeHeroId==='yaga'&&which==='ability2');
}
type CastCheck={target?:Enemy;failure?:'empty'|'away'|'blocked'|'miss'};
// Only a snapshot query. Once committed, windup and collision remain authoritative.
function automaticCast(s:GameState,which:AimSkill):CastCheck{
 const weapon=getWeapon(s),range=getSkillRange(s,which),walls=getZone(s).walls;
 const {ranged,count,pattern,burst,coneCos}=castGeometry(s,which,weapon);
 const live=s.enemies.filter(e=>e.hp>0).sort((a,b)=>distance(s.player,a)-distance(s.player,b));
 const pin=live.find(e=>e.id===s.targetId);
 const candidates=pin&&(ranged||coneCos>-1)?[pin]:live;
 let failure:CastCheck['failure']='away';
 for(const target of candidates){
   if(distance(s.player,target)>range+target.radius)continue;
   if(!clearLine(s.player,target,walls)){failure='blocked';continue;}
   const direction=unit({x:target.x-s.player.x,y:target.y-s.player.y});
   if(!ranged){
     if(inSector(s.player,target,direction,coneCos))return {target};
     failure='miss';continue;
   }
   if(!direction.x&&!direction.y){failure='miss';continue;}
   const hits=lanes(s,which,direction);
   if(hits.targets.includes(target))return {target};
   failure=hits.wall?'blocked':'miss';
 }
 return {target:candidates[0],failure:live.length?failure:'empty'};
}
function lanes(s:GameState,which:AimSkill|'auto',direction:Vec2){
 const weapon=getWeapon(s),{count,pattern,burst}=castGeometry(s,which,weapon);
 const range=which==='auto'?weapon.range:getSkillRange(s,which);
 const spec=projectileSpec(which==='auto'?weapon:grip(s))!,walls=getZone(s).walls,targets:Enemy[]=[];
 let wall=false;
 for(const lane of shotPattern(direction,burst?1:count,pattern)){
   const path=shotPath(s,range,direction,lane,{spec,emitter:weapon.emitter});
   if(!path){wall=true;continue;}
   const ray:Projectile={...path.origin,travelled:0,maximum:path.maximum,visualSpan:path.visualSpan,
     emitter:path.emitter,direction:lane.direction,spec,heroId:s.activeHeroId,id:0,attackId:0,damage:0,charge:0,color:0};
   const hit=traceProjectile(s,ray,ray.maximum,walls);
   if(hit.target)targets.push(hit.target);
   else if(hit.contact)wall=true;
 }
 return {targets,wall};
}
function refusal(s:GameState,check:CastCheck,range:number){
 const gap=check.target?Math.ceil(distance(s.player,check.target)-check.target.radius-range):0;
 return check.failure==='blocked'?'Обойдите преграду':check.failure==='away'?(gap>100?'Подойдите ближе':'Подойдите ещё немного'):
   check.failure==='miss'?'Смените угол атаки':'Нет цели';
}
export type Reach='ready'|'away'|'blocked'|'miss'|'support'|'locked'|'empty';
export type SkillPreview={status:Reach;targetId?:string;short:string;detail:string};

/** Current pose only. No prediction of movement during windup or flight. */
export function skillPreview(s:GameState,which:AimSkill|'auto'):SkillPreview {
  const id=s.activeHeroId,weapon=getWeapon(s),auto=which==='auto';
  const parry=id==='dobrynya'&&which==='ability1';
  if(parry||id==='vasilisa'&&which==='ability1'){
    if(!s.tactics)return {status:'locked',short:'Закрыто',detail:'Приём доступен в Лесоречье'};
    if(!parry)return {status:'support',short:'Отряд',detail:'Оберег для отряда · цель не нужна'};
  }
  if(s.tactics&&id==='vanguard'&&which==='ability2')return {status:'support',short:'Щит',detail:'Щит на себя · цель не нужна'};
  const skill=auto?null:getAbility(s,which);
  const boon=skill?.heal?'Лечение':s.tactics&&id==='vasilisa'&&which==='ultimate'?'Пир':'';
  const range=auto?weapon.range:parry?grip(s).range:getSkillRange(s,which);
  if(!auto&&s.aim?.skill!==which&&!independentCast(s,which)){
    const check=automaticCast(s,which),status=check.failure??'ready';
    return {status,targetId:check.target?.id,short:{ready:'Готов',away:'Далеко',blocked:'Преграда',miss:'Мимо',empty:'Нет цели'}[status],
      detail:check.failure?refusal(s,check,range):'Путь открыт'};
  }
  const lock=targetFor(s,range,!auto);
  const enemy=s.enemies.find(e=>e.id===s.targetId&&e.hp>0)??lock??nearestLive(s);
  if(!enemy)return parry||boon?{status:'support',short:boon||'Блок',detail:'Цель не нужна'}:
    {status:'empty',short:'Нет цели',detail:'Нет цели'};
  const d=distance(s.player,enemy),gap=Math.ceil(d-enemy.radius-range);
  const walls=getZone(s).walls,open=clearLine(s.player,enemy,walls);
  const aim=s.aim?.skill===which?s.aim:null;
  const direction=aim?.direction??(lock?unit({x:lock.x-s.player.x,y:lock.y-s.player.y}):s.player.facing);
  const result=(status:Reach,short:string,text:string):SkillPreview=>({
    status,targetId:enemy.id,short:(boon==='Лечение'?'♥ ':boon?'✦ ':'')+short,
    detail:(boon?boon+' · ':'')+text
  });
  if(parry)return result('support',open&&gap<=0?'Ответ':'Блок',open&&gap<=0?'Ответ вблизи':'Вне досягаемости ответа');
  const blocked=()=>result('blocked','Стена','Обойдите преграду');
  const away=()=>result('away','Ближе',(gap>100?'Подойдите ближе':'Подойдите ещё немного'));
  const ready=()=>result('ready','Готов','Путь открыт');
  const miss=()=>result('miss','Мимо','Вне прицела');
  if(s.tactics&&id==='yaga'&&which==='ability2'){
    const center=charmPlacement(s,direction,aim?aim.fraction:lock?clamp(distance(s.player,lock)/range,0,1):.45);
    if(distance(center,enemy)<=zoneRadius(s)+enemy.radius&&clearLine(center,enemy,walls))return ready();
    if(!open||!clearLine(center,enemy,walls))return blocked();
    if(aim&&gap>zoneRadius(s)){
      const step=gap-zoneRadius(s);
      return result('away','Ближе',(step>100?'Подойдите ближе':'Подойдите ещё немного'));
    }
    return !aim&&gap>0?away():miss();
  }
  if(!open)return blocked();
  if(!aim&&gap>0)return away();
  if(auto&&!lock)return result('empty','Выберите','Коснитесь цели');
  const {ranged,count,pattern,burst,coneCos}=castGeometry(s,which,weapon);
  if(!ranged){
    if(gap>0)return away();
    return inSector(s.player,enemy,direction,coneCos)?ready():miss();
  }
  if(!direction.x&&!direction.y)return miss();
  const {wall,targets}=lanes(s,which,direction);
  if(targets.includes(enemy))return ready();
  const other=targets.length>0;
  if(other)return result('miss','Другой','Другой враг на пути');
  return wall?blocked():gap>0?away():miss();
}

type Failure={rejected?:AimSkill;range?:number;target?:string;hero:string};
const notes=new WeakMap<GameState,CombatNote & {failure?:Failure}>();
export function combatNote(s:GameState) {
  const cue=notes.get(s);
  if(!cue||cue.until<=s.tick)return;
  const miss=cue.failure;
  if(!miss)return cue;
  if(miss.hero===s.activeHeroId&&miss.target===nearestLive(s)?.id){
    if(miss.rejected)return automaticCast(s,miss.rejected).failure?cue:undefined;
    if(miss.range===undefined)return cue;
    const hint=approachHint(s,miss.range);
    if(hint&&!targetFor(s,miss.range,true))return {...cue,text:hint+' · навык потрачен'};
  }
  notes.delete(s);
}
function signal(s:GameState, text:string, priority=1, duration=60,failure?:Failure):void {
  const current=combatNote(s);
  if(current && (current.priority>priority || (priority===1 && current.priority===1)))return;
  notes.set(s,{text,until:s.tick+duration,priority,failure});
}
function missNote(s:GameState,text:string,priority:number,duration:number,range?:number){
  signal(s,text,priority,duration,{range,hero:s.activeHeroId,target:nearestLive(s)?.id});
}

export function approachHint(s:GameState, range:number):string {
  const target=nearestLive(s);
  if(!target)return 'Дождитесь цели';
  if(!clearLine(s.player,target,getZone(s).walls))return 'Обойдите преграду';
  const gap=Math.ceil(distance(s.player,target)-target.radius-range);
  return gap>0?(gap>100?'Подойдите ближе':'Подойдите ещё немного'):'';
}

function beginAbility(s: GameState, which: AimSkill, explicitAim?: Vec2, fraction?: number): void {
  const combat = s.heroCombat[s.activeHeroId]!, hero = getActiveHero(s), skill = getAbility(s,which), weapon = getWeapon(s);
  if (s.dodgeRemaining > 0 || (which === 'ultimate' ? combat.ultimate < s.content.combat.ultimateMax : combat.cooldowns[which] > 0)) { if(s.aim?.skill===which)s.aim=null; return; }
  if(!s.tactics && which==='ability1' && (hero.id==='dobrynya'||hero.id==='vasilisa')){
    signal(s,'Этот приём — в Лесоречье',3);
    s.aim=null;
    return;
  }
  const range = getSkillRange(s, which);
  const supplied = explicitAim && finite(explicitAim.x) && finite(explicitAim.y) && Math.hypot(explicitAim.x, explicitAim.y) > 0.001 ? unit(explicitAim) : null;
  const check=!supplied&&s.aim?.skill!==which&&!independentCast(s,which)?automaticCast(s,which):null;
  if(check?.failure){
    signal(s,refusal(s,check,range),3,60,{hero:hero.id,target:nearestLive(s)?.id,rejected:which});
    return;
  }
  const target=check?.target??targetFor(s,range,true);
  // From here even a miss, dodge or interruption spends the resource.
  if (which === 'ultimate') combat.ultimate = 0;
  else combat.cooldowns[which] = skill.cooldown;
  const direction = supplied ?? (s.aim?.skill === which ? s.aim.direction : null) ?? (target ? unit({ x: target.x - s.player.x, y: target.y - s.player.y }) : { ...s.player.facing });
  s.player.facing = { ...direction };
  const kind = which === 'ultimate' ? 'ultimate' : which === 'ability1' ? 'wave' : 'ward';
  const {coneCos,ranged,count,pattern,burst}=castGeometry(s,which,weapon);
  if(which==='ability1')delete combat.wideUntil;
  const hit: PendingHit = { remaining: 0.12, targetId: null, damage: Math.round(skill.damage * damageScale(s)), range, kind, heroId: s.activeHeroId, direction: { ...direction }, coneCos };
  if(s.tactics && hero.id==='dobrynya'){
    delete combat.parryUntil;
    if(which==='ability1'){
      combat.parryUntil=s.tick+rules.parryTicks(s.progress,hero.id);
      s.pendingHits=[];
      pose(s.player,'skill',rules.parryTicks(s.progress,hero.id)/60);
      effect(s,'pulse',s.player,33,.6,0xffce70).heroId=hero.id;
    }else{
      hit.remaining=.2;
      hit.contactTag=which==='ability2'?'precision':'heavy';
      gesture(s,hit,'sword',which==='ultimate'?3:1,.55);
    }
    s.aim=null;event(s,'skill','player',which);return;
  }
  if(s.tactics && hero.id==='vasilisa'){
    if(which==='ability2'){
      hit.contactTag='mark';
      prepareShot(s,hit,count,pattern);
    }else{
      hit.support=which==='ultimate'?'feast':'thread';
      hit.remaining=weapon.windup;
      gesture(s,hit,'cast',1,weapon.gestureDuration!);
    }
    s.aim=null;event(s,'skill','player',which);return;
  }
  if(s.tactics){
    if(hero.id==='vanguard'){
      if(which==='ability1')hit.contactTag='heavy';
      else if(which==='ability2')hit.shield=true;
      else hit.contactTag='knockback';
    } else if(hero.id==='ivan'){
      if(which==='ability1')hit.contactTag='mark';
      if(which==='ability2')hit.contactTag='precision';
    } else if(hero.id==='yaga'){
      if(which==='ability1')hit.contactTag='snare';
      else if(which==='ability2'){
        const aimed=supplied!==null||s.aim?.skill===which;
        const f=aimed?(fraction??s.aim?.fraction??1):target?clamp(distance(s.player,target)/range,0,1):.45;
        hit.zoneAt=charmPlacement(s,direction,f);
      } else hit.contactTag='vortex';
    }
  }
  if (ranged) prepareShot(s, hit, count, pattern, burst);
  else { s.pendingHits = [hit]; pose(s.player, 'skill', .35); }
  if (skill.heal > 0) {
    const before = s.player.hp; s.player.hp = Math.min(s.player.maxHp, s.player.hp + skill.heal); s.heroHp[s.activeHeroId] = s.player.hp;
    let faster='';
    if(rules.mastery(s.progress,hero.id,which)){
      if(hero.id==='warden'&&before*2<s.player.maxHp&&before<s.player.hp)faster=hasten(s,hero.id,'ability1');
      if(hero.id==='ranger'&&combat.snared&&combat.snared.until>s.tick){combat.snared.until=s.tick;resolved(s,'cleanse',hero.id,hero.id);signal(s,'Путы сняты',4)}
    }
    resolved(s,'heal',hero.id,hero.id,s.player.hp-before);
    if(s.player.hp>before)signal(s,'Лечение +'+(s.player.hp-before)+faster,3);
    if (s.player.hp > before && which !== 'ultimate') gainUltimate(s, Math.min(10, s.player.hp - before));
  }
  s.aim = null; event(s, 'skill', 'player', which);
}

/** Zone pulses are simulation state, not effects or a presentation timer. */
function pulseZones(s: GameState): void {
  if(!s.tactics)return;
  for(const z of s.tactics.zones){
    if(z.nextTick>s.tick||z.pulses>=4)continue;
    const targets=s.enemies.filter(e=>e.hp>0&&distance(e,z)<=z.radius+e.radius&&clearLine(z,e,getZone(s).walls));
    const damage=Math.floor(z.damage/4)+(z.pulses<z.damage%4?1:0);
    if(!z.bound&&rules.mastery(s.progress,z.owner,'ability2')&&targets.some(e=>e.kind!=='object')){
      z.bound=true;
      for(const enemy of targets)applyContactTag(s,enemy,z.owner,'snare');
    }
    for(const enemy of targets)hurtEnemy(s,enemy,damage,true,z.owner,s.content.combat.ultimateGainPerHit/4/targets.length,undefined,'skill');
    z.pulses++;z.nextTick+=30;
  }
  s.tactics.zones=s.tactics.zones.filter(z=>z.pulses<4);
}
function recordDodge(s: GameState): void {
  if(!s.tactics||!s.progress.growth&&s.activeHeroId!=='ivan')return;
  const walls=getZone(s).walls;
  const threats=s.enemies.filter(e=>e.hp>0&&e.telegraph&&e.telegraph.issuedTick!==undefined&&threatened(s.player,e.telegraph)&&clearLine(e,s.player,walls))
    .map(e=>({enemyId:e.id,issuedTick:e.telegraph!.issuedTick!}));
  for(const shot of s.tactics.incoming??[]){
    if(segmentCircle(shot,shot.end,s.player,patterns[shot.move].radius+s.player.radius)!==null&&clearLine(shot,s.player,walls))
      threats.push({enemyId:shot.owner,issuedTick:shot.issuedTick});
  }
  if(threats.length)s.tactics.evade={heroId:s.activeHeroId,until:s.tick+42,threats};else delete s.tactics.evade;
}
function confirmDodge(s: GameState, enemy: Enemy, warning: Pick<Telegraph,'issuedTick'>, avoided: boolean): void {
  const evade=s.tactics?.evade;
  if(!evade||evade.until<s.tick||evade.heroId!==s.activeHeroId||!avoided||!evade.threats.some(t=>t.enemyId===enemy.id&&t.issuedTick===warning.issuedTick))return;
  resolved(s,'dodge',evade.heroId,enemy.id);
  if(s.practice)s.practice.dodges++;
  const combat=s.heroCombat[evade.heroId]!;
  const focus=evade.heroId==='ivan'&&(combat.focusUntil??0)<=s.tick;
  if(focus)combat.focusUntil=s.tick+240;
  if(s.progress.growth)signal(s,focus?'Уклонение · выстрел усилен':'Уклонение!',4);
  delete s.tactics!.evade;
}
export function step(s: GameState, input: Input, dt: number = FIXED_DT, movement: MovementPort = resolveMovement): void {
  if (!finite(dt) || Math.abs(dt - FIXED_DT) > 1e-9) throw new Error('Core requires fixed 60 Hz ticks');
  s.tick++; s.time = s.tick * FIXED_DT;
  s.effects = s.effects.filter(e => { e.ttl -= dt; return e.ttl > 1e-9; });
  if (s.phase === 'scout' || s.phase === 'result') return;
  for (const combat of Object.values(s.heroCombat)) {
    for (const key of ['auto','ability1','ability2'] as const) combat.cooldowns[key]=Math.max(0,combat.cooldowns[key]-dt);
    if(s.tactics){
      if(combat.snared&&combat.snared.lockUntil<=s.tick)delete combat.snared;
      if(combat.curse&&combat.curse.until<=s.tick)delete combat.curse;
      if(combat.shield&&(combat.shield.until<=s.tick||combat.shield.hp<=0))delete combat.shield;
      for(const field of ['parryUntil','boostUntil','feastUntil','wideUntil'] as const)
        if((combat[field]??Infinity)<=s.tick)delete combat[field];
      if(combat.focusUntil!==undefined&&combat.focusUntil<=s.tick)delete combat.focusUntil;
    }
  }
  if(s.tactics?.evade&&s.tactics.evade.until<s.tick)delete s.tactics.evade;
  s.swapCooldown = Math.max(0, s.swapCooldown - dt); s.invulnerableFor = Math.max(0, s.invulnerableFor - dt);
  if (s.dodgeCharges < s.content.combat.dodgeCharges) {
    s.dodgeRechargeRemaining = Math.max(0, s.dodgeRechargeRemaining - dt);
    if (s.dodgeRechargeRemaining <= 1e-9) {
      s.dodgeCharges++; s.dodgeRechargeRemaining = s.dodgeCharges < s.content.combat.dodgeCharges ? s.content.combat.dodgeRechargeSeconds : 0;
    }
  }
  const raw = { x: finite(input.x) ? clamp(input.x, -1, 1) : 0, y: finite(input.y) ? clamp(input.y, -1, 1) : 0 };
  const length = Math.hypot(raw.x, raw.y), move = length > 1 ? unit(raw) : raw;
  if (length > 0.001) s.player.facing = unit(raw);
  if (s.phase === 'arena') {
    if (input.dodge && s.dodgeCharges > 0 && s.dodgeRemaining <= 0) {
      delete s.heroCombat[s.activeHeroId]!.parryUntil;
      recordDodge(s);
      // Observe a dodge that actually began in a threatened lane. The current
      // attack cannot change, even if a different hero takes the second pulse.
      for(const enemy of s.enemies){
        const w=enemy.telegraph;
        if(enemy.definitionId==='solovey'&&w&&!w.second&&w.remaining>w.duration/2
          &&threatened(s.player,w)&&clearLine(enemy,s.player,getZone(s).walls))w.early=true;
      }
      s.dodgeCharges--; if (s.dodgeRechargeRemaining <= 0) s.dodgeRechargeRemaining = s.content.combat.dodgeRechargeSeconds;
      s.dodgeDirection = length > 0.001 ? unit(raw) : { ...s.player.facing };
      s.dodgeRemaining = 0.16; s.invulnerableFor = 0.2; s.pendingHits = []; s.aim = null;
      pose(s.player, 'dodge', 0.22); event(s, 'dodge');
      effect(s, 'dodge-dust', s.player, 18, .48, 0xa2b396, Math.atan2(s.dodgeDirection.y, s.dodgeDirection.x)).heroId = s.activeHeroId;
    }
    const aimFor=(key:AimSkill)=>!input.aimSkill||input.aimSkill===key?input.aim:undefined;
    if (input.ability1) beginAbility(s,'ability1',aimFor('ability1'));
    if (input.ability2) beginAbility(s,'ability2',canAimSecond(s)?aimFor('ability2'):undefined,input.aimSkill==='ability2'?input.aimFraction:undefined);
    if (input.ultimate) beginAbility(s,'ultimate',aimFor('ultimate'));
  }
  const zone = getZone(s), hero = getActiveHero(s), dashing = s.dodgeRemaining > 0;
  // Free exploration has a brisker travel pace. Arena movement, dodge timing and
  // enemy pursuit retain their combat values; analogue strength and hero ratios stay intact.
  const snared=(s.heroCombat[s.activeHeroId]!.snared?.until??0)>s.tick;
  const moveSpeed = hero.speed * (s.phase === 'world' ? 1.5 : snared ? .75 : 1);
  const velocity = dashing ? { x: s.dodgeDirection.x * 650, y: s.dodgeDirection.y * 650 } : { x: move.x * moveSpeed, y: move.y * moveSpeed };
  const requests: MovementRequest[] = [{ id: 'player', x: s.player.x, y: s.player.y, radius: s.player.radius, vx: velocity.x, vy: velocity.y }];
  const alive = s.enemies.filter(e => e.hp > 0);
  for (const enemy of alive) {
    const stage=getEncounter(s)!,activation=stage.activationRange;
    const goal=enemy.watch?pursuit(enemy,s,stage.enemySpawns.find(p=>enemy.id.endsWith(':'+p.id))!,zone,clearLine(enemy,s.player,zone.walls)):
      activation&&(distance(enemy,s.player)>activation||!clearLine(enemy,s.player,zone.walls))?null:s.player;
    const stunned=s.tactics&&(enemy.status?.stunUntil??0)>s.tick;
    const slowed=s.tactics&&(enemy.status?.slowUntil??0)>s.tick;
    const direction = stunned || !goal ? {x:0,y:0} : steering(enemy,goal,zone,goal!==s.player), def = getDefinition(s.content.enemies, enemy.definitionId);
    const speed=def.speed*(slowed?(enemy.kind==='boss'?.85:.65):1);
    if (Math.hypot(direction.x, direction.y) > 0.001) enemy.facing = direction;
    requests.push({ id: enemy.id, x: enemy.x, y: enemy.y, radius: enemy.radius, vx: direction.x * speed, vy: direction.y * speed });
  }
  const positions = movement(requests, zone.walls, zone.bounds, dt);
  s.movementCalls++; s.movementMode = movement === resolveMovement ? 'reference' : 'adapter';
  for (const actor of [s.player, ...alive]) {
    const point = positions[actor.id];
    if (!point || !finite(point.x) || !finite(point.y)) throw new Error('Movement adapter omitted finite position for ' + actor.id);
    const moved = distance(actor, point) > 0.001;
    actor.x = point.x; actor.y = point.y; actor.poseTime += dt; actor.poseRemaining = Math.max(0, actor.poseRemaining - dt);
    if (actor.poseRemaining <= 0) { const next = moved ? 'walk' : 'idle'; if (actor.pose !== next) pose(actor, next, 0); }
  }
  s.dodgeRemaining = Math.max(0, s.dodgeRemaining - dt);
  if (s.phase !== 'arena') return;
  const map=getMap(getEncounter(s)?.arenaId);
  if(map){const visited=s.visitedPlaces??(s.visitedPlaces=[]);for(const place of map.places)if(distance(s.player,place)<170&&!visited.includes(place.id)) {
    visited.push(place.id);s.message=place.name+' · '+place.hint;
  }}
  if (s.targetId) {
    const target = s.enemies.find(e => e.id === s.targetId);
    const selectionRange = Math.max(getWeapon(s).range, getSkillRange(s,'ability1'), getSkillRange(s,'ultimate'), canAimSecond(s)?getSkillRange(s,'ability2'):0);
    if (!target || target.hp <= 0 || (target.art!=='dragon' && distance(s.player, target) > selectionRange + target.radius) || !clearLine(s.player, target, zone.walls)) s.targetId = null;
  }
  for (const hit of [...s.pendingHits]) {
    hit.remaining -= dt;
    if (hit.remaining > 1e-9) continue;
    s.pendingHits.splice(s.pendingHits.indexOf(hit), 1);
    if (hit.heroId !== s.activeHeroId) continue;
    if (hit.shot) { releaseShot(s, hit); continue; }
    if(s.tactics&&hit.support){
      if(hit.support==='thread')s.heroCombat[hit.heroId]!.wardBudget=s.content.combat.ultimateGainPerHit;
      for(const id of s.progress.squad)if(s.heroHp[id]!>0){
        if(hit.support==='thread')grantShield(s,id,hit.heroId);
        else s.heroCombat[id]!.feastUntil ??= s.tick+rules.feastTicks(s.progress,hit.heroId);
      }
      if(hit.support==='thread'){
        signal(s,'Обереги на отряде',2);
        effect(s,'pulse',s.player,55,.42,0x71ffe4).heroId=hit.heroId;continue;
      }
    }
    if(s.tactics&&hit.shield){
      grantShield(s,hit.heroId);
      signal(s,'Щит · '+s.heroCombat[hit.heroId]!.shield!.hp,2);
      effect(s,'pulse',s.player,48,.35,0x88dcb7);continue;
    }
    if(s.tactics&&hit.zoneAt){
      // A gesture that moved behind cover before its release may not place through that cover.
      const offset={x:hit.zoneAt.x-s.player.x,y:hit.zoneAt.y-s.player.y};
      const point=charmPlacement(s,offset,clamp(Math.hypot(offset.x,offset.y)/hit.range,0,1));
      s.tactics.zones=s.tactics.zones.filter(z=>z.owner!==hit.heroId);
      s.tactics.zones.push({...point,owner:hit.heroId,radius:zoneRadius(s),damage:hit.damage,pulses:0,nextTick:s.tick+30});
      continue;
    }
    const candidates = hit.targetId ? s.enemies.filter(e => e.id === hit.targetId) : s.enemies;
    const targets=candidates.filter(enemy=>{
      return enemy.hp>0&&inSector(s.player,enemy,hit.direction,hit.coneCos)&&distance(s.player,enemy)<=hit.range+enemy.radius&&clearLine(s.player,enemy,zone.walls);
    });
    if(!targets.length && hit.damage && hit.kind!=='blade' && hit.kind!=='bolt' && (hit.kind!=='ward'||hit.heroId==='dobrynya') && !hit.support)
      missNote(s,'Промах · навык потрачен',2,42);
    const sword=hit.heroId==='dobrynya';
    if(sword && hit.kind!=='ultimate'){
      targets.sort((a,b)=>a.id===s.targetId?-1:b.id===s.targetId?1:distance(a,s.player)-distance(b,s.player));
      targets.splice(1);
    }
    for(const enemy of targets)hurtEnemy(s,enemy,hit.damage,hit.kind!=='ultimate',hit.heroId,s.content.combat.ultimateGainPerHit/(s.tactics?targets.length:1),undefined,
      hit.kind==='ultimate'?'ultimate':hit.kind==='blade'||hit.kind==='bolt'?'auto':'skill',hit.contactTag);
    const cue = effect(s, sword || hit.kind === 'blade' ? 'slash' : hit.kind === 'bolt' ? 'bolt' : 'pulse', s.player, hit.range, .28, hit.kind === 'ward' && !sword ? 0x88dcb7 : getWeapon(s).color, Math.atan2(hit.direction.y, hit.direction.x));
    cue.tier = hit.kind === 'ultimate' ? 'ultimate' : hit.kind === 'blade' || hit.kind === 'bolt' ? 'auto' : 'skill'; cue.heroId = hit.heroId;
    // Melee skills share the authored strike timing; ward remains a compact pulse.
    if (getWeapon(s).kind === 'blade' && (sword||hit.kind !== 'ward')) cue.melee = true;
  }
  flyProjectiles(s, dt);
  pulseZones(s);
  if (advanceObjective(s)) return;
  const weapon = getWeapon(s), combat = s.heroCombat[s.activeHeroId]!;
  if (combat.cooldowns.auto <= 0 && s.dodgeRemaining <= 0 && s.player.pose !== 'skill' && s.player.pose !== 'hit' && !s.aim) {
    const target = targetFor(s, weapon.range);
    if (target) {
      const direction = unit({ x: target.x - s.player.x, y: target.y - s.player.y }); s.player.facing = direction;
      const {damage,interval}=rules.autoNumbers(s.content,s.progress,hero.id,weapon,!!s.tactics);
      const hit: PendingHit = { remaining: weapon.windup, targetId: weapon.kind === 'blade' ? null : target.id, damage, range: weapon.range, kind: weapon.kind === 'blade' ? 'blade' : 'bolt', heroId: hero.id, direction: { ...direction }, coneCos: weapon.kind === 'blade' ? rules.autoCone(s.progress,hero.id) : -1 };
      if (projectileSpec(weapon)) prepareShot(s, hit, 1, 'single');
      else if(hero.id==='dobrynya')gesture(s,hit,'sword',1,weapon.cooldown);
      else { s.pendingHits.push(hit); pose(s.player, 'attack', weapon.windup + .12); }
      combat.cooldowns.auto = interval;
      event(s, 'attack', 'player', target.id);
    }
  }
  advanceHazards(s,zone.walls,(source,move,shot)=>{
    if(s.invulnerableFor>0){
      if(shot)confirmDodge(s,source,shot,true);
      return;
    }
    const recipient=s.heroCombat[s.activeHeroId]!;
    if(move==='curse'){
      if(source.hp>0&&!recipient.curse){
        recipient.curse={owner:source.id,until:s.tick+240};
        effect(s,'pulse',s.player,37,.4,0xad6ccf);
      }
    }else hurtPlayer(s,patterns[move].damage,source.id,move);
  });
  if(s.tactics?.dragon&&s.phase==='arena'){
    advanceDragon(s,dt);
    return;
  }
  for (const enemy of alive) {
    if (enemy.hp <= 0 || s.phase !== 'arena') continue;
    if(enemy.kind==='object'){
      if(enemy.definitionId===SOURCE)advanceSource(s,enemy,zone,dt);
      continue;
    }
    if(enemy.watch&&enemy.watch.mode!=='chase'&&!enemy.telegraph)continue;
    const def = getDefinition(s.content.enemies, enemy.definitionId);
    enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
    if(s.tactics&&(enemy.status?.stunUntil??0)>s.tick)continue;
    if (enemy.telegraph) {
      enemy.telegraph.remaining -= dt;
      if (enemy.telegraph.remaining <= 1e-9) {
        const warning=enemy.telegraph;enemy.telegraph=null;
        if(enemy.cycle && warning.move){
          const move=warning.move,profile=patterns[move],drain=move==='drain';
          const pair=moves[enemy.definitionId]!;
          enemy.cycle.recovery=move;
          if(enemy.cycle.memory){
            if(move!=='echo'||warning.second)observe(enemy,warning,s.player);
          }else enemy.cycle.next=move===pair[0]?pair[1]:pair[0];
          pose(enemy,'attack',enemy.cycle.memory?1.1:.45);
          enemy.attackCooldown=profile.kind==='field'?3.1:drain?1.55:def.cooldown;
          if(profile.kind==='wave'||profile.kind==='burst'){
            const inside=threatened(s.player,warning)&&clearLine(enemy,s.player,zone.walls);
            confirmDodge(s,enemy,warning,!inside||s.invulnerableFor>0);
            effect(s,'pulse',enemy,profile.kind==='burst'?warning.radius:62,.3,0xffd770);
            if(move==='echo'&&!warning.second){
              enemy.telegraph={...warning,second:true,remaining:ECHO_DELAY,duration:ECHO_DELAY};
              effect(s,'telegraph',enemy,38,ECHO_DELAY,0xffbe55).tell=move;
            }
            if(inside)hurtPlayer(s,profile.damage,enemy.id,move);
            continue;
          }
          if(profile.kind==='band'){
            const inside=threatened(s.player,warning)&&clearLine(warning.start!,s.player,zone.walls);
            confirmDodge(s,enemy,warning,!inside||s.invulnerableFor>0);
            if(inside&&s.invulnerableFor<=0&&!combat.snared){
              combat.snared={until:s.tick+105,lockUntil:s.tick+225};
              effect(s,'pulse',s.player,32,.32,0xff9672);
            }
            continue;
          }
          if(profile.kind!=='melee'){
            release(s,enemy,warning,zone.walls);
            continue;
          }
          const dir=unit({x:warning.x-enemy.x,y:warning.y-enemy.y});
          if(drain){
            const reach=Math.min(34,Math.max(0,distance(enemy,warning)-66));
            for(let d=0;d<reach;d+=6){
              const len=Math.min(6,reach-d),to={x:enemy.x+dir.x*len,y:enemy.y+dir.y*len};
              if(!canStand(to,enemy.radius,zone.walls,zone.bounds)||distance(to,s.player)<enemy.radius+s.player.radius||!clearLine(enemy,to,zone.walls))break;
              enemy.x=to.x;enemy.y=to.y;
            }
          }
          const inside=threatened(s.player,warning)&&
            distance(enemy,s.player)<=profile.range+s.player.radius&&clearLine(enemy,s.player,zone.walls);
          confirmDodge(s,enemy,warning,!inside||s.invulnerableFor>0);
          const swipe=effect(s,'slash',enemy,100,.24,0xff8069,Math.atan2(dir.y,dir.x));
          swipe.melee=true;swipe.sourceId=enemy.id;
          if(inside)hurtPlayer(s,profile.damage,enemy.id,move);
          if(enemy.hp<=0 && advanceObjective(s))return;
          continue;
        }
        if(enemy.art==='wolf'){
          const dir=unit({x:warning.x-enemy.x,y:warning.y-enemy.y}),len=Math.min(64,Math.max(0,distance(enemy,warning)-56));
          for(let offset=0;offset<len;offset+=8){
            const d=Math.min(8,len-offset),point={x:enemy.x+dir.x*d,y:enemy.y+dir.y*d};
            if(!canStand(point,enemy.radius,zone.walls,zone.bounds)||!clearLine(enemy,point,zone.walls))break;
            enemy.x=point.x;enemy.y=point.y;
          }
          pose(enemy,'attack',WOLF_RECOVERY_SECONDS);
        }else pose(enemy,'attack',.2);
        effect(s,'pulse',warning,warning.radius,.25,0xdf697d);
        if (def.attackVisual === 'blade') {
          const cue = effect(s, 'slash', enemy, 110, .28, 0xffad86, Math.atan2(warning.y - enemy.y, warning.x - enemy.x));
          cue.melee = true; cue.sourceId = enemy.id; cue.tier = enemy.kind === 'boss' ? 'skill' : 'auto';
        }
        const inside=distance(s.player,warning)<=warning.radius+s.player.radius&&clearLine(enemy,s.player,zone.walls);
        confirmDodge(s,enemy,warning,!inside||s.invulnerableFor>0);
        if(inside)hurtPlayer(s,enemy.damage,enemy.id);
        enemy.attackCooldown = def.cooldown;
        if(enemy.hp<=0 && advanceObjective(s))return;
      }
    } else if (enemy.attackCooldown <= 0 && distance(enemy, s.player) < def.attackRange && clearLine(enemy, s.player, zone.walls)) {
      if(enemy.cycle){
        const intent=makeWarning(s,enemy,zone.walls);
        if(!intent)continue;
        enemy.facing=unit({x:s.player.x-enemy.x,y:s.player.y-enemy.y});
        enemy.telegraph=intent;
        pose(enemy,'skill',intent.duration);
        effect(s,'telegraph',intent,intent.radius,intent.duration,0xe58c73).tell=intent.move;
        continue;
      }
      if(enemy.art==='wolf'&&s.enemies.some(actor=>actor.cycle)&&dangerBusy(s,enemy))continue;
      const duration=enemy.art==='wolf'?WOLF_BITE_SECONDS:def.telegraphSeconds;
      if(enemy.art==='wolf')enemy.facing=unit({x:s.player.x-enemy.x,y:s.player.y-enemy.y});
      enemy.telegraph = { x: s.player.x, y: s.player.y, radius: def.telegraphRadius, remaining: duration, duration, ...(s.tactics?{issuedTick:s.tick}:{}) };
      pose(enemy,'skill',duration);effect(s,'telegraph',enemy.telegraph,def.telegraphRadius,duration,0xe58c73);
    }
  }
}

function advanceDragon(s:GameState,dt:number){
 const d=s.tactics!.dragon!;
 const e=s.enemies.find(a=>a.hp>0&&a.telegraph);
 if(!e){
   const next=direct(s);
   if(next){
     const w=next.telegraph!;
     pose(next,'skill',w.duration);
     effect(s,'telegraph',w,w.radius,w.duration,0xff784d).tell=w.move;
   }
   return;
 }
 const w=e.telegraph!;
 w.remaining-=dt;
 if(w.remaining>1e-9)return;
 e.telegraph=null;
 d.ready=s.tick+(d.remaining?14:94);
 pose(e,'attack',.375);
 if(w.move==='fireball'){release(s,e,w,[]);return;}
 const inside=threatened(s.player,w);
 confirmDodge(s,e,w,!inside||s.invulnerableFor>0);
 if(w.move==='breath'){
   const angle=Math.atan2(w.y-e.y,w.x-e.x);
   for(let i=-2;i<=2;i++)for(let r=65;r<w.radius;r+=88)
     effect(s,'pulse',{x:e.x+r*Math.cos(angle+i*.23),y:e.y+r*Math.sin(angle+i*.23)},48,.35,0xff852e);
 }else effect(s,'pulse',w,w.radius,.3,0xffb965);
 if(inside)hurtPlayer(s,e.damage,e.id,w.move);
 if(!e.hp&&s.phase==='arena')advanceObjective(s);
}

// The heart never walks, retargets a committed circle or attacks through a wall.
function advanceSource(s:GameState,e:Enemy,zone:ZoneDef,dt:number){
 const seal=s.enemies.some(a=>a.definitionId===SEAL&&a.hp>0);
 const pattern=e.echoPending?echo:pulse;
 if(e.telegraph){
   const w=e.telegraph;
   w.remaining-=dt;
   if(w.remaining>1e-9)return;
   e.telegraph=null;
   const hit=distance(w,s.player)<=w.radius+s.player.radius&&clearLine(e,s.player,zone.walls);
   confirmDodge(s,e,w,!hit||s.invulnerableFor>0);
   effect(s,'pulse',w,w.radius,.32,0xc582fb);
   if(hit)hurtPlayer(s,pattern.damage,e.id);
   e.echoPending=!e.echoPending&&seal;
   e.attackCooldown=e.echoPending?.2:1.75;
   return;
 }
 e.attackCooldown=Math.max(0,e.attackCooldown-dt);
 if(e.attackCooldown||distance(e,s.player)>490||!clearLine(e,s.player,zone.walls)||dangerBusy(s,e))return;
 const {radius,duration}=pattern;
 e.telegraph={x:s.player.x,y:s.player.y,issuedTick:s.tick,radius,duration,remaining:duration};
 effect(s,'telegraph',e.telegraph,radius,duration,0xcc79f8);
}
