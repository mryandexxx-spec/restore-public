import type {Growth} from './growth.js';
import { bodyHitProfiles } from './body-hit-data.js';
import {waterWalls,type RiverShape} from './waterway.js';
/** Public foundation fixtures. These values are demonstrators, not production balance. */
export interface Vec2 { x: number; y: number }
export type Point = Vec2;
export interface Rect extends Vec2 { width: number; height: number }
export interface ZoneDef { bounds: Rect; walls: Rect[]; spawn: Vec2 }
export type WeaponKind = 'blade' | 'staff' | 'bow' | 'mirror';
export type Costume = 'forest' | 'scarlet';
export interface ProjectileSpec { visual: 'arrow' | 'fire' | 'ice'; speed: number; radius: number }
export const COMBAT_KIT = ['bow', 'composite-bow', 'fire-staff'] as const;
export interface EpicDef { id: string; name: string }
export interface GateDef { id: string; restorationId: string; wall: Rect }
export interface RegionDef { id: string; epicId: string; name: string; zone: ZoneDef; gates: GateDef[]; river?:RiverShape; previousGeometry?:Array<{version:number;zone:ZoneDef;gates:GateDef[]}> }
export interface SkillDef { name: string; damage: number; range: number; cooldown: number; heal: number }
export interface HeroDef {
  id: string; epicId: string; name: string; color: number; maxHp: number; speed: number; damageScale: number;
  weaponProfile?: 'factory'; weaponKinds: WeaponKind[]; costumes?: Costume[];
  passive: { name: string; kind: 'guard' | 'haste' | 'power' | 'riposte' | 'wisdom'; amount: number };
  skills: { ability1: SkillDef; ability2: SkillDef; ultimate: SkillDef };
}
export interface WeaponDef { id: string; name: string; color: number; kind: WeaponKind; damage: number; range: number; cooldown: number; windup: number; projectile?: ProjectileSpec; emitter?: Vec2; gestureDuration?: number; skillRangeMultiplier?: number; appearance?: 'plain' | 'composite' }
export interface EnemyDef {
  id: string; name: string; kind: 'boss' | 'mob' | 'object'; color: number; maxHp: number; damage: number; speed: number;
  art?: 'wolf' | 'source' | 'bestiary' | 'dragon';
  projectileHurtProfile?: string; attackVisual?: 'blade' | 'pulse'; radius: number; attackRange: number; telegraphSeconds: number; telegraphRadius: number; cooldown: number;
}
export interface ArenaDef { id: string; name: string; zone: ZoneDef }
export interface EnemySpawn extends Vec2 { id: string; enemyId: string }
export interface EncounterDef extends Vec2 {
  edition?:3; priorRules?:EncounterDef;
  oldEntry?:Vec2 & {radius:number};
  activity?:{site:string;supplies:number};
  requiredRestoredIds?: string[]; objectiveSpawnIds?: string[]; activationRange?: number;
  /** Ordered, nonempty groups of unique spawn IDs. All earlier waves must be cleared; a final-wave objective may name a subset. */
  waveSpawnIds?: string[][];
  waveWarningTicks?: number; previous?: EncounterDef;
  /** Opt-in rule set for the new playable encounter, not a migration of legacy encounters. */
  tacticalRules?: 'reference-v1';
  id: string; regionId: string; arenaId: string; name: string; radius: number; enemySpawns: EnemySpawn[];
  rewardId: string; restorationId: string; threat: string; objective: string;
}
export interface RewardDef { bonusFor?:string; recruit?: {hero:string;weapon:string}; id: string; resources: Record<string, number> }
export interface RestorationDef { id: string; regionId: string; name: string; kind: 'route' | 'workshop'; point: Vec2; description: string }
export interface CombatConfig {
  defaultSquadSize: number; dodgeCharges: number; dodgeRechargeSeconds: number; swapCooldown: number;
  ultimateMax: number; ultimateStart: number; ultimateGainPerHit: number;
}
export interface Content {
  schemaVersion: 1; configId: string; configVersion: number; startRegionId: string;
  epics: EpicDef[]; regions: RegionDef[]; heroes: HeroDef[]; weapons: WeaponDef[]; enemies: EnemyDef[];
  arenas: ArenaDef[]; encounters: EncounterDef[]; rewards: RewardDef[]; restorations: RestorationDef[];
  combat: CombatConfig;
  starter: { heroIds: string[]; squadIds: string[]; equipment: Record<string, string>; spareWeaponIds: string[] };
}
/** A committed projection. The combat core never owns or changes persistent collection state. */
export interface ProgressView {
  growth?:Growth;
  regionId: string; point: Vec2; squad: string[]; activeHeroId: string;
  heroes: Record<string, { level: number }>;
  items: Record<string, { definitionId: string; level: number }>;
  equipment: Record<string, string>; restoredIds: string[]; rewardedIds: string[]; costumes?: Record<string, Costume>;
}

export const SCOUT_APPROACH_MARGIN = 55;
/** Shared world interaction boundary: preview and durable encounter entry must agree. */
export function encounterUnlocked(encounter: EncounterDef, restoredIds: readonly string[]): boolean {
  return (encounter.requiredRestoredIds ?? []).every(id => restoredIds.includes(id));
}
export function canApproachEncounter(point: Vec2, encounter: EncounterDef): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Math.hypot(point.x - encounter.x, point.y - encounter.y) <= encounter.radius + SCOUT_APPROACH_MARGIN;
}

const skill = (name: string, damage: number, range: number, cooldown: number, heal = 0): SkillDef => ({ name, damage, range, cooldown, heal });
const WORLD_V1={zone:{bounds:{x:40,y:40,width:1040,height:680},spawn:{x:260,y:380},walls:[{x:520,y:100,width:70,height:200},{x:520,y:460,width:70,height:200}]},gates:[{id:'bridge-gap',restorationId:'old-bridge',wall:{x:520,y:300,width:70,height:160}}]};
const WORLD_RIVER:RiverShape={x:390,y:100,width:345,height:560,knots:[
  {y:100,centre:625,width:175},{y:180,centre:625,width:220},{y:260,centre:575,width:190},
  {y:300,centre:555,width:150},{y:380,centre:555,width:150},{y:460,centre:555,width:150},
  {y:520,centre:500,width:210},{y:600,centre:505,width:230},{y:660,centre:565,width:190}
]};
const WORLD_BRIDGE:Rect={x:480,y:300,width:150,height:160};
export const DEFAULT_CONTENT: Content = {
  schemaVersion: 1, configId: 'restore-foundation', configVersion: 2, startRegionId: 'borderland',
  epics: [{ id: 'slavic', name: 'Пограничные земли' }],
  regions: [{
    id: 'borderland', epicId: 'slavic', name: 'Забытая долина',
    zone:{bounds:{...WORLD_V1.zone.bounds},spawn:{...WORLD_V1.zone.spawn},walls:waterWalls(WORLD_RIVER,WORLD_BRIDGE)},
    gates:[{id:'bridge-gap',restorationId:'old-bridge',wall:WORLD_BRIDGE}],
    river:WORLD_RIVER,previousGeometry:[{version:1,...WORLD_V1}]
  }],
  heroes: [
    { id: 'vanguard', epicId: 'slavic', name: 'Страж', color: 0x54baa5, maxHp: 120, speed: 175, damageScale: 1, weaponKinds: ['blade', 'staff', 'bow'], costumes: ['forest', 'scarlet'],
      passive: { name: 'Стойкость', kind: 'guard', amount: 0.1 },
      skills: { ability1: skill('Рассекающая волна', 29, 180, 3.2), ability2: skill('Круг защиты', 12, 150, 5, 18), ultimate: skill('Рубеж', 65, 290, 0) } },
    { id: 'ranger', epicId: 'slavic', name: 'Следопыт', color: 0xe7ad60, maxHp: 100, speed: 195, damageScale: 1.05, weaponKinds: ['staff', 'bow'], costumes: ['forest', 'scarlet'],
      passive: { name: 'Быстрый ритм', kind: 'haste', amount: 0.1 },
      skills: { ability1: skill('Дальний всплеск', 25, 235, 3), ability2: skill('Ровное дыхание', 10, 170, 5.2, 22), ultimate: skill('Залп', 72, 330, 0) } },
    { id: 'warden', epicId: 'slavic', name: 'Хранитель', color: 0xa2a0ef, maxHp: 140, speed: 160, damageScale: 0.9, weaponKinds: ['blade'],
      passive: { name: 'Тяжёлый удар', kind: 'power', amount: 0.12 },
      skills: { ability1: skill('Сокрушение', 35, 155, 3.8), ability2: skill('Живая земля', 16, 160, 5.5, 16), ultimate: skill('Пробуждение', 80, 260, 0) } }
  ],
  weapons: [
    { id: 'blade', name: 'Клинок', kind: 'blade', color: 0xe7dcaa, damage: 15, range: 105, cooldown: 0.65, windup: 0.18 },
    { id: 'staff', name: 'Ледяной посох', kind: 'staff', skillRangeMultiplier: 1.5, color: 0x8ddcec, damage: 10, range: 360, cooldown: 0.95, windup: 0.25, projectile: { visual: 'ice', speed: 330, radius: 5 } },
    { id: 'fire-staff', name: 'Огненный посох', kind: 'staff', skillRangeMultiplier: 1.5, color: 0xffaa65, damage: 10, range: 340, cooldown: 0.95, windup: 0.25, projectile: { visual: 'fire', speed: 270, radius: 7 } },
    { id: 'bow', name: 'Лесной лук', kind: 'bow', skillRangeMultiplier: 1.5, color: 0xe3c398, damage: 12, range: 420, cooldown: 0.8, windup: 0.3, appearance: 'plain', projectile: { visual: 'arrow', speed: 430, radius: 3 } },
    { id: 'composite-bow', name: 'Составной лук', kind: 'bow', skillRangeMultiplier: 1.5, color: 0xe5d6b3, damage: 12, range: 460, cooldown: 0.85, windup: 0.32, appearance: 'composite', projectile: { visual: 'arrow', speed: 465, radius: 3 } }
  ],
  enemies: [
    { id: 'sentinel', name: 'Теневой страж', projectileHurtProfile: 'shadow-guardian', attackVisual: 'blade', kind: 'boss', color: 0xba6c83, maxHp: 165, damage: 21, speed: 76, radius: 25, attackRange: 245, telegraphSeconds: 0.85, telegraphRadius: 82, cooldown: 1.15 },
    { id: 'forge-keeper', name: 'Страж мастерской', projectileHurtProfile: 'shadow-guardian', attackVisual: 'blade', kind: 'boss', color: 0xc49b61, maxHp: 205, damage: 23, speed: 70, radius: 27, attackRange: 255, telegraphSeconds: 0.9, telegraphRadius: 88, cooldown: 1.2 }
  ],
  arenas: [
    { id: 'bridge-arena', name: 'Подступы к переправе', zone: { bounds: { x: 40, y: 40, width: 1040, height: 680 }, spawn: { x: 250, y: 380 }, walls: [{ x: 500, y: 160, width: 70, height: 130 }] } },
    { id: 'forge-arena', name: 'Двор мастерской', zone: { bounds: { x: 40, y: 40, width: 1040, height: 680 }, spawn: { x: 250, y: 470 }, walls: [{ x: 490, y: 230, width: 80, height: 130 }] } }
  ],
  encounters: [
    { id: 'crossing', regionId: 'borderland', arenaId: 'bridge-arena', name: 'Забытая переправа', x: 420, y: 380, radius: 70,
      enemySpawns: [{ id: 'guardian', enemyId: 'sentinel', x: 790, y: 380 }], rewardId: 'first-crossing', restorationId: 'old-bridge',
      threat: 'Страж отмечает область перед ударом. Выйдите из круга или уклонитесь.', objective: 'Победите стража и откройте прямую дорогу через ущелье.' },
    { id: 'workshop', regionId: 'borderland', arenaId: 'forge-arena', name: 'Угасшая мастерская', x: 865, y: 410, radius: 70,
      enemySpawns: [{ id: 'keeper', enemyId: 'forge-keeper', x: 790, y: 440 }], rewardId: 'first-workshop', restorationId: 'old-forge',
      threat: 'Камень преграждает выстрелы. Выманите стража, отойдите из круга и ударьте в ответ.', objective: 'Коснитесь стража, чтобы выбрать цель. Победите его и разожгите горн.' }
  ],
  rewards: [ { id: 'first-crossing', resources: { supplies: 8 } }, { id: 'first-workshop', resources: { supplies: 12 } } ],
  restorations: [
    { id: 'old-bridge', regionId: 'borderland', name: 'Переправа', kind: 'route', point: { x: 555, y: 380 }, description: 'Прямая дорога через ущелье открыта.' },
    { id: 'old-forge', regionId: 'borderland', name: 'Мастерская', kind: 'workshop', point: { x: 865, y: 410 }, description: 'Можно улучшать собственное оружие за припасы.' }
  ],
  combat: { defaultSquadSize: 3, dodgeCharges: 2, dodgeRechargeSeconds: 3, swapCooldown: 0.5, ultimateMax: 100, ultimateStart: 0, ultimateGainPerHit: 10 },
  starter: { heroIds: ['vanguard', 'ranger', 'warden'], squadIds: ['vanguard', 'ranger', 'warden'], equipment: { vanguard: 'blade', ranger: 'staff', warden: 'blade' }, spareWeaponIds: ['blade', 'staff'] }
};

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const positive = (n: unknown): n is number => finite(n) && n > 0;
const natural = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9._:-]{0,127}$/.test(id) && !['__proto__', 'prototype', 'constructor'].includes(id);
}
export function getDefinition<T extends { id: string }>(list: readonly T[], id: string): T {
  const found = list.find(entry => entry.id === id);
  if (!found) throw new Error('Unknown content ID: ' + id);
  return found;
}
export function circleHitsRect(p: Vec2, radius: number, r: Rect): boolean {
  const x = clamp(p.x, r.x, r.x + r.width), y = clamp(p.y, r.y, r.y + r.height);
  return (p.x - x) ** 2 + (p.y - y) ** 2 < radius * radius - 1e-7;
}
export function canStand(p: Vec2, radius: number, walls: readonly Rect[], bounds: Rect): boolean {
  return finite(p.x) && finite(p.y) && p.x >= bounds.x + radius - 1e-6 && p.y >= bounds.y + radius - 1e-6 &&
    p.x <= bounds.x + bounds.width - radius + 1e-6 && p.y <= bounds.y + bounds.height - radius + 1e-6 && !walls.some(r => circleHitsRect(p, radius, r));
}
export function getWorldZone(content: Content, regionId: string, restoredIds: readonly string[]): ZoneDef {
  const region = getDefinition(content.regions, regionId);
  return { bounds: region.zone.bounds, spawn: region.zone.spawn, walls: [...region.zone.walls, ...region.gates.filter(g => !restoredIds.includes(g.restorationId)).map(g => g.wall)] };
}
function uniqueIds(entries: readonly { id: string }[], label: string): void {
  if (!Array.isArray(entries) || !entries.length || entries.some(v => !v || !validId(v.id)) || new Set(entries.map(v => v.id)).size !== entries.length) throw new Error(label + ' need unique valid IDs');
}
function rect(r: Rect): boolean { return !!r && [r.x, r.y, r.width, r.height].every(finite) && r.width > 0 && r.height > 0; }
function zone(z: ZoneDef): void {
  if (!z || !rect(z.bounds) || !Array.isArray(z.walls) || z.walls.some(r => !rect(r)) || !z.spawn || !canStand(z.spawn, 18, z.walls, z.bounds)) throw new Error('Invalid zone or spawn');
}
/** Reject broken references before a new run or a storage migration can use the bundle. */
export function validateContent(c: Content): void {
  if (!c || c.schemaVersion !== 1 || !validId(c.configId) || !Number.isSafeInteger(c.configVersion) || c.configVersion < 1) throw new Error('Invalid content version');
  for (const [label, entries] of Object.entries({ epics: c.epics, regions: c.regions, heroes: c.heroes, weapons: c.weapons, enemies: c.enemies, arenas: c.arenas, encounters: c.encounters, rewards: c.rewards, restorations: c.restorations })) uniqueIds(entries, label);
  getDefinition(c.regions, c.startRegionId);
  for (const region of c.regions) {
    getDefinition(c.epics, region.epicId); zone(region.zone);
    if(region.river) {
      const r=region.river;
      if(!rect(r)||!r.knots||r.knots.length<2||r.knots.some((k,i)=>![k.y,k.centre,k.width].every(finite)||k.width<=0||(i>0&&k.y<=r.knots![i-1]!.y)||k.y<r.y||k.y>r.y+r.height||k.centre-k.width/2<r.x||k.centre+k.width/2>r.x+r.width))throw new Error('Invalid river profile');
    }
    if(region.previousGeometry)for(const history of region.previousGeometry){if(!Number.isSafeInteger(history.version)||history.version<1||history.version>=c.configVersion)throw new Error('Invalid geometry history');zone(history.zone);if(!Array.isArray(history.gates)||history.gates.some(g=>!validId(g.id)||!validId(g.restorationId)||!rect(g.wall)))throw new Error('Invalid historical gate');}
    if (!Array.isArray(region.gates) || new Set(region.gates.map(g => g.id)).size !== region.gates.length) throw new Error('Invalid region gates');
    for (const gate of region.gates) {
      const restored = getDefinition(c.restorations, gate.restorationId);
      if (!validId(gate.id) || !rect(gate.wall) || restored.regionId !== region.id || restored.kind !== 'route') throw new Error('Invalid gate restoration');
    }
    if (!canStand(region.zone.spawn, 18, getWorldZone(c, region.id, []).walls, region.zone.bounds)) throw new Error('Spawn blocked by gate');
  }
  for (const hero of c.heroes) {
    getDefinition(c.epics, hero.epicId);
    if (![hero.maxHp, hero.speed, hero.damageScale].every(positive) || hero.maxHp < 1 || !Array.isArray(hero.weaponKinds) || !hero.weaponKinds.length || hero.weaponKinds.some(k => !['blade', 'staff', 'bow', 'mirror'].includes(k)) || new Set(hero.weaponKinds).size !== hero.weaponKinds.length) throw new Error('Invalid hero');
    if (hero.costumes && (!hero.costumes.length || new Set(hero.costumes).size !== hero.costumes.length || hero.costumes.some(c => !['forest', 'scarlet'].includes(c)))) throw new Error('Invalid costumes');
    if (!hero.passive || !['guard', 'haste', 'power', 'riposte', 'wisdom'].includes(hero.passive.kind) || !finite(hero.passive.amount) || hero.passive.amount < 0 || hero.passive.amount >= 1) throw new Error('Invalid passive');
    for (const ability of [hero.skills?.ability1, hero.skills?.ability2, hero.skills?.ultimate]) {
      if (!ability || ![ability.damage, ability.heal].every(natural) || !positive(ability.range) || !finite(ability.cooldown) || ability.cooldown < 0 || (ability.damage + ability.heal <= 0 && !(ability===hero.skills.ability1 && ['dobrynya','vasilisa'].includes(hero.id)))) throw new Error('Invalid hero skill');
    }
    if (hero.skills.ability1.cooldown <= 0 || hero.skills.ability2.cooldown <= 0) throw new Error('Active skills require cooldown');
  }
  for (const weapon of c.weapons) {
    if (weapon.skillRangeMultiplier !== undefined && !positive(weapon.skillRangeMultiplier)) throw new Error('Invalid skill range multiplier');
    if (!['blade', 'staff', 'bow', 'mirror'].includes(weapon.kind) || ![weapon.damage, weapon.range, weapon.cooldown, weapon.windup].every(positive) || weapon.windup > weapon.cooldown) throw new Error('Invalid weapon');
    if (weapon.gestureDuration !== undefined && (!positive(weapon.gestureDuration) || weapon.gestureDuration <= weapon.windup)) throw new Error('Invalid gesture duration');
    if (weapon.emitter && ![weapon.emitter.x, weapon.emitter.y].every(finite)) throw new Error('Invalid weapon emitter');
    if (weapon.projectile && (!['arrow', 'fire', 'ice'].includes(weapon.projectile.visual) || !positive(weapon.projectile.speed) || !positive(weapon.projectile.radius) || weapon.kind === 'blade')) throw new Error('Invalid projectile');
    if (weapon.kind === 'bow' && (!weapon.projectile || weapon.projectile.visual !== 'arrow' || !['plain', 'composite'].includes(weapon.appearance ?? ''))) throw new Error('Invalid bow');
  }
  for (const enemy of c.enemies) {
    if (enemy.projectileHurtProfile !== undefined && !bodyHitProfiles[enemy.projectileHurtProfile]) throw new Error('Unknown projectile body profile');
    if (enemy.attackVisual && !['blade', 'pulse'].includes(enemy.attackVisual)) throw new Error('Invalid enemy attack visual');
    if (!['boss','mob','object'].includes(enemy.kind) || ![enemy.maxHp,enemy.radius,enemy.attackRange,enemy.telegraphSeconds,enemy.telegraphRadius,enemy.cooldown].every(positive) || enemy.maxHp<1) throw new Error('Invalid enemy');
    if(enemy.kind==='object'){
      if(enemy.art!=='source'||enemy.damage!==0||enemy.speed!==0)throw new Error('Invalid static objective');
    }else if(enemy.art==='dragon'){
      if(enemy.kind!=='boss'||enemy.speed!==0||!positive(enemy.damage))throw new Error('Invalid fixed head');
    }else if(!positive(enemy.damage)||!positive(enemy.speed)||enemy.art!==undefined&&(enemy.art!=='bestiary'&&(enemy.art!=='wolf'||enemy.kind!=='mob')))throw new Error('Invalid mobile enemy');
  }
  for (const {recruit} of c.rewards) if(recruit){
    const hero=getDefinition(c.heroes,recruit.hero),weapon=getDefinition(c.weapons,recruit.weapon);
    if(!hero.weaponKinds.includes(weapon.kind)||c.starter.heroIds.includes(hero.id))throw Error('Invalid recruit');
  }
  for (const arena of c.arenas) zone(arena.zone);
  for (const restoration of c.restorations) {
    const region = getDefinition(c.regions, restoration.regionId);
    if (!['route', 'workshop'].includes(restoration.kind) || !restoration.point || ![restoration.point.x, restoration.point.y].every(finite) || restoration.point.x < region.zone.bounds.x || restoration.point.y < region.zone.bounds.y || restoration.point.x > region.zone.bounds.x + region.zone.bounds.width || restoration.point.y > region.zone.bounds.y + region.zone.bounds.height) throw new Error('Invalid restoration');
  }
  const rewardRestoration = new Map<string, string>(), restorationReward = new Map<string, string>();
  for (const encounter of c.encounters) {
    const region = getDefinition(c.regions, encounter.regionId), arena = getDefinition(c.arenas, encounter.arenaId);
    if (encounter.requiredRestoredIds && (new Set(encounter.requiredRestoredIds).size !== encounter.requiredRestoredIds.length || encounter.requiredRestoredIds.some(id=>!c.restorations.some(r=>r.id===id)))) throw new Error('Invalid encounter prerequisites');
    if (encounter.activationRange !== undefined && !positive(encounter.activationRange)) throw new Error('Invalid activation range');
    if (encounter.tacticalRules !== undefined && encounter.tacticalRules !== 'reference-v1') throw new Error('Unknown tactical rule set');
    if (encounter.objectiveSpawnIds && (!encounter.objectiveSpawnIds.length || new Set(encounter.objectiveSpawnIds).size !== encounter.objectiveSpawnIds.length || encounter.objectiveSpawnIds.some(id=>!encounter.enemySpawns.some(spawn=>spawn.id===id)))) throw new Error('Invalid objective spawns');
    if (encounter.waveSpawnIds !== undefined) {
      const waves = encounter.waveSpawnIds;
      if (!Array.isArray(waves) || !waves.length || waves.some(w => !Array.isArray(w) || !w.length)) throw new Error('Invalid encounter waves');
      const assigned = waves.flat();
      if (assigned.length !== encounter.enemySpawns.length || new Set(assigned).size !== assigned.length || assigned.some(id => !encounter.enemySpawns.some(spawn => spawn.id === id))) throw new Error('Wave spawns must partition the encounter');
      if (encounter.objectiveSpawnIds?.some(id => !waves[waves.length - 1]!.includes(id))) throw new Error('Encounter objective must belong to final wave');
    }
    getDefinition(c.rewards, encounter.rewardId);
    const restoration = getDefinition(c.restorations, encounter.restorationId);
    if ((rewardRestoration.has(encounter.rewardId) && rewardRestoration.get(encounter.rewardId) !== encounter.restorationId) || (restorationReward.has(encounter.restorationId) && restorationReward.get(encounter.restorationId) !== encounter.rewardId)) throw new Error('First-clear reward and restoration must share one entitlement pair');
    rewardRestoration.set(encounter.rewardId, encounter.restorationId); restorationReward.set(encounter.restorationId, encounter.rewardId);
    if (restoration.regionId !== encounter.regionId || ![encounter.x, encounter.y, encounter.radius].every(finite) || encounter.radius <= 0 || !canStand(encounter, 18, region.zone.walls, region.zone.bounds)) throw new Error('Invalid encounter position or restoration');
    uniqueIds(encounter.enemySpawns, 'Enemy spawns');
    for (const spawn of encounter.enemySpawns) {
      const enemy = getDefinition(c.enemies, spawn.enemyId);
      if (!canStand(spawn, enemy.radius, arena.zone.walls, arena.zone.bounds)) throw new Error('Enemy spawn obstructed');
    }
  }
  for (const reward of c.rewards) {
    if(reward.bonusFor&&(!rewardRestoration.has(reward.bonusFor)||rewardRestoration.has(reward.id)))throw Error('Invalid optional reward');
    if (!reward.resources || !Object.keys(reward.resources).length || Object.entries(reward.resources).some(([id, amount]) => !validId(id) || !natural(amount))) throw new Error('Invalid reward');
  }
  const rules = c.combat;
  if (!rules || !Number.isSafeInteger(rules.defaultSquadSize) || rules.defaultSquadSize < 1 || !Number.isSafeInteger(rules.dodgeCharges) || rules.dodgeCharges < 1 || ![rules.dodgeRechargeSeconds, rules.swapCooldown, rules.ultimateMax, rules.ultimateGainPerHit].every(positive) || !finite(rules.ultimateStart) || rules.ultimateStart < 0 || rules.ultimateStart > rules.ultimateMax) throw new Error('Invalid combat configuration');
  const starter = c.starter;
  if (!starter || !Array.isArray(starter.heroIds) || !starter.heroIds.length || !Array.isArray(starter.squadIds) || !starter.squadIds.length || starter.squadIds.length > rules.defaultSquadSize || !Array.isArray(starter.spareWeaponIds) || !starter.equipment || typeof starter.equipment !== 'object' || Array.isArray(starter.equipment)) throw new Error('Invalid starter collection');
  for (const list of [starter.heroIds, starter.squadIds, starter.spareWeaponIds]) if (list.some(id => !validId(id)) || new Set(list).size !== list.length) throw new Error('Starter IDs must be unique');
  for (const id of starter.heroIds) getDefinition(c.heroes, id);
  for (const id of starter.squadIds) if (!starter.heroIds.includes(id) || !Object.prototype.hasOwnProperty.call(starter.equipment, id)) throw new Error('Starter squad must be owned and equipped');
  for (const [heroId, weaponId] of Object.entries(starter.equipment)) {
    const hero = getDefinition(c.heroes, heroId), weapon = getDefinition(c.weapons, weaponId);
    if (!starter.heroIds.includes(heroId) || !hero.weaponKinds.includes(weapon.kind) || !validId('starter-' + heroId)) throw new Error('Invalid starter equipment compatibility or instance ID');
  }
  for (const id of starter.spareWeaponIds) { getDefinition(c.weapons, id); if (!validId('spare-' + id)) throw new Error('Invalid spare instance ID'); }
}
