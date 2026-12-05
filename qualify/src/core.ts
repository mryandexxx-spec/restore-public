/** Small deterministic technical fixture. Values are diagnostic, not game economy. */
export const FIXED_DT = 1 / 60;

export interface Vec2 { x: number; y: number }
export interface Rect extends Vec2 { width: number; height: number }
export interface HeroDef { id: string; name: string; color: number; maxHp: number; speed: number; damageScale: number }
export interface WeaponDef { id: string; name: string; color: number; kind: 'blade' | 'staff'; damage: number; range: number; cooldown: number; windup: number }
export interface EncounterDef extends Vec2 { id: string; name: string; radius: number; bossHp: number; bossDamage: number; bossColor: number }
export interface ZoneDef { bounds: Rect; walls: Rect[]; spawn: Vec2 }
export interface Content { heroes: HeroDef[]; weapons: WeaponDef[]; encounters: EncounterDef[]; world: ZoneDef; arena: ZoneDef }
export type Pose = 'idle' | 'walk' | 'attack' | 'skill' | 'dodge' | 'hit' | 'dead';
export interface Actor extends Vec2 { id: string; radius: number; hp: number; maxHp: number; facing: Vec2; pose: Pose; poseTime: number; poseRemaining: number; heroId?: string; weaponId?: string }
export interface Telegraph extends Vec2 { radius: number; remaining: number; duration: number }
export interface Enemy extends Actor { kind: 'boss' | 'mob'; color: number; damage: number; attackCooldown: number; telegraph: Telegraph | null }
export interface Effect extends Vec2 { id: number; kind: 'slash' | 'pulse' | 'telegraph' | 'hit'; radius: number; ttl: number; maxTtl: number; color: number; angle?: number }
export interface GameEvent { id: number; tick: number; type: 'scout' | 'enter' | 'attack' | 'hit' | 'skill' | 'dodge' | 'swap' | 'equip' | 'result' | 'return'; sourceId?: string; targetId?: string }
export interface Cooldowns { auto: number; ability1: number; ability2: number; dodge: number; swap: number }
export interface PendingHit { remaining: number; targetId: string | null; damage: number; range: number; kind: 'auto' | 'wave' | 'ward'; heroId: string }
export interface Result { kind: 'victory' | 'defeat' | 'retreat'; encounterId: string; firstClear: boolean }
export interface GameState {
  phase: 'world' | 'scout' | 'arena' | 'result'; tick: number; time: number; content: Content;
  player: Actor; enemies: Enemy[]; effects: Effect[]; events: GameEvent[]; eventSerial: number; effectSerial: number;
  activeHeroId: string; selectedWeaponId: string; heroHp: Record<string, number>; heroWeapons: Record<string, string>;
  encounterId: string | null; returnPoint: Vec2 | null; result: Result | null;
  restoredIds: string[]; rewardedIds: string[]; rewardCount: number;
  cooldowns: Cooldowns; pendingHits: PendingHit[]; dodgeRemaining: number; dodgeDirection: Vec2; invulnerableFor: number;
  message: string; movementCalls: number; movementMode: 'reference' | 'adapter';
}
export interface Input { x: number; y: number; ability1?: boolean; ability2?: boolean; dodge?: boolean }
export interface Command { type: 'scout' | 'decline' | 'enter' | 'retreat' | 'return' | 'swap' | 'equip'; id?: string }
export interface MovementRequest extends Vec2 { id: string; radius: number; vx: number; vy: number }
export type MovementPort = (requests: readonly MovementRequest[], walls: readonly Rect[], bounds: Rect, dt: number) => Record<string, Vec2>;

export const DEFAULT_CONTENT: Content = {
  heroes: [
    { id: 'vanguard', name: 'Страж', color: 0x54baa5, maxHp: 120, speed: 170, damageScale: 1 },
    { id: 'ranger', name: 'Следопыт', color: 0xe7ad60, maxHp: 100, speed: 190, damageScale: 1.05 },
    { id: 'warden', name: 'Хранитель', color: 0xa2a0ef, maxHp: 140, speed: 155, damageScale: 0.9 }
  ],
  weapons: [
    { id: 'blade', name: 'Клинок', kind: 'blade', color: 0xe7dcaa, damage: 15, range: 105, cooldown: 0.65, windup: 0.18 },
    { id: 'staff', name: 'Посох', kind: 'staff', color: 0x8ddcec, damage: 10, range: 235, cooldown: 0.95, windup: 0.25 }
  ],
  encounters: [
    { id: 'crossing', name: 'Забытая переправа', x: 820, y: 380, radius: 70, bossHp: 180, bossDamage: 22, bossColor: 0xba6c83 },
    { id: 'grove', name: 'Тихая роща', x: 860, y: 610, radius: 65, bossHp: 210, bossDamage: 24, bossColor: 0xa69757 }
  ],
  world: { bounds: { x: 40, y: 40, width: 1040, height: 680 }, spawn: { x: 260, y: 380 }, walls: [{ x: 520, y: 210, width: 90, height: 220 }] },
  arena: { bounds: { x: 40, y: 40, width: 1040, height: 680 }, spawn: { x: 250, y: 380 }, walls: [{ x: 510, y: 290, width: 80, height: 150 }] }
};

const finite = (n: number) => Number.isFinite(n);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
function unit(v: Vec2): Vec2 { const l = Math.hypot(v.x, v.y); return l > 0.00001 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 }; }
function cooldowns(): Cooldowns { return { auto: 0, ability1: 0, ability2: 0, dodge: 0, swap: 0 }; }

function validateContent(c: Content): void {
  for (const list of [c.heroes, c.weapons, c.encounters]) {
    if (!list.length || list.some(x => !x.id) || new Set(list.map(x => x.id)).size !== list.length) throw new Error('Content needs unique nonempty IDs');
  }
  for (const h of c.heroes) if (![h.maxHp, h.speed, h.damageScale].every(n => finite(n) && n > 0)) throw new Error('Invalid hero');
  for (const w of c.weapons) if (![w.damage, w.range, w.cooldown, w.windup].every(n => finite(n) && n > 0) || w.windup > w.cooldown) throw new Error('Invalid weapon');
  for (const e of c.encounters) if (![e.x, e.y, e.radius, e.bossHp, e.bossDamage].every(finite) || e.radius <= 0 || e.bossHp <= 0 || e.bossDamage <= 0) throw new Error('Invalid encounter');
  for (const z of [c.world, c.arena]) {
    for (const r of [z.bounds, ...z.walls]) if (![r.x, r.y, r.width, r.height].every(finite) || r.width <= 0 || r.height <= 0) throw new Error('Invalid zone rectangle');
    if (![z.spawn.x, z.spawn.y].every(finite) || !canStand(z.spawn, 18, z.walls, z.bounds)) throw new Error('Invalid spawn');
  }
}

export function createState(content: Content = DEFAULT_CONTENT): GameState {
  validateContent(content);
  const c: Content = structuredClone(content);
  const hero = c.heroes[0]!;
  const weapon = c.weapons[0]!;
  const heroHp: Record<string, number> = {};
  const heroWeapons: Record<string, string> = {};
  c.heroes.forEach((h, i) => { heroHp[h.id] = h.maxHp; heroWeapons[h.id] = c.weapons[i % c.weapons.length]!.id; });
  return {
    phase: 'world', tick: 0, time: 0, content: c,
    player: { id: 'player', ...c.world.spawn, radius: 18, hp: hero.maxHp, maxHp: hero.maxHp, facing: { x: 1, y: 0 }, pose: 'idle', poseTime: 0, poseRemaining: 0, heroId: hero.id, weaponId: weapon.id },
    enemies: [], effects: [], events: [], eventSerial: 0, effectSerial: 0,
    activeHeroId: hero.id, selectedWeaponId: weapon.id, heroHp, heroWeapons,
    encounterId: null, returnPoint: null, result: null, restoredIds: [], rewardedIds: [], rewardCount: 0,
    cooldowns: cooldowns(), pendingHits: [], dodgeRemaining: 0, dodgeDirection: { x: 1, y: 0 }, invulnerableFor: 0,
    message: 'Исследуйте карту и подойдите к одной из отмеченных встреч.', movementCalls: 0, movementMode: 'reference'
  };
}

export function getActiveHero(s: GameState): HeroDef { return s.content.heroes.find(h => h.id === s.activeHeroId)!; }
export function getWeapon(s: GameState): WeaponDef { return s.content.weapons.find(w => w.id === s.selectedWeaponId)!; }
export function getEncounter(s: GameState): EncounterDef | null { return s.content.encounters.find(e => e.id === s.encounterId) ?? null; }
export function getZone(s: GameState): ZoneDef { return s.phase === 'arena' || s.phase === 'result' ? s.content.arena : s.content.world; }
function nearby(s: GameState): EncounterDef | null {
  return s.content.encounters.filter(e => distance(s.player, e) <= e.radius + 55).sort((a, b) => distance(s.player, a) - distance(s.player, b))[0] ?? null;
}
export function getView(s: GameState) {
  const boss = s.enemies.find(e => e.kind === 'boss') ?? null;
  const encounter = getEncounter(s) ?? nearby(s);
  return {
    phase: s.phase, hero: getActiveHero(s), weapon: getWeapon(s), hp: s.player.hp, maxHp: s.player.maxHp,
    bossHp: boss?.hp ?? 0, maxBossHp: boss?.maxHp ?? 0, boss, encounter, cooldowns: s.cooldowns,
    message: s.message, result: s.result, rewardCount: s.rewardCount,
    canScout: s.phase === 'world' && nearby(s) !== null, canEnter: s.phase === 'scout', canDecline: s.phase === 'scout',
    canRetreat: s.phase === 'arena', canReturn: s.phase === 'result', canSwap: s.phase !== 'result' && s.cooldowns.swap <= 0,
    canEquip: s.phase === 'world' || s.phase === 'scout'
  };
}
function event(s: GameState, type: GameEvent['type'], sourceId = 'player', targetId?: string): void {
  const e: GameEvent = { id: ++s.eventSerial, tick: s.tick, type, sourceId };
  if (targetId !== undefined) e.targetId = targetId;
  s.events.push(e);
  if (s.events.length > 32) s.events.splice(0, s.events.length - 32);
}
function effect(s: GameState, kind: Effect['kind'], at: Vec2, radius: number, duration: number, color: number, angle = 0): void {
  s.effects.push({ id: ++s.effectSerial, kind, x: at.x, y: at.y, radius, ttl: duration, maxTtl: duration, color, angle });
  if (s.effects.length > 128) s.effects.splice(0, s.effects.length - 128);
}
function pose(a: Actor, next: Pose, duration: number): void { a.pose = next; a.poseTime = 0; a.poseRemaining = duration; }
function selectHero(s: GameState, id: string): void {
  s.heroHp[s.activeHeroId] = s.player.hp;
  const h = s.content.heroes.find(v => v.id === id)!;
  s.activeHeroId = h.id; s.selectedWeaponId = s.heroWeapons[h.id]!;
  s.player.heroId = h.id; s.player.weaponId = s.selectedWeaponId; s.player.maxHp = h.maxHp; s.player.hp = s.heroHp[h.id]!;
  s.pendingHits = [];
  s.dodgeRemaining = 0;
  pose(s.player, 'idle', 0);
}
function finish(s: GameState, kind: Result['kind']): void {
  if (s.phase !== 'arena' || s.encounterId === null) return;
  const firstClear = kind === 'victory' && !s.rewardedIds.includes(s.encounterId);
  if (kind === 'victory') {
    if (!s.restoredIds.includes(s.encounterId)) s.restoredIds.push(s.encounterId);
    if (firstClear) { s.rewardedIds.push(s.encounterId); s.rewardCount += 1; }
  }
  s.result = { kind, encounterId: s.encounterId, firstClear };
  s.phase = 'result'; s.pendingHits = []; s.dodgeRemaining = 0;
  s.enemies.forEach(e => { e.telegraph = null; });
  s.message = kind === 'victory' ? (firstClear ? 'Победа. Место восстановлено; первая награда учтена.' : 'Повторная победа. Восстановление сохранено; первая награда не повторяется.') : kind === 'retreat' ? 'Вы отступили. Прежнее восстановление сохранено.' : 'Отряд потерял боеспособность. Можно вернуться на карту.';
  event(s, 'result');
}

export function command(s: GameState, c: Command): boolean {
  if (c.type === 'scout') {
    if (s.phase !== 'world') return false;
    const e = c.id ? s.content.encounters.find(v => v.id === c.id) : nearby(s);
    if (!e || distance(s.player, e) > e.radius + 55) return false;
    s.encounterId = e.id; s.phase = 'scout';
    s.message = e.name + ': противник отмечает область перед ударом. Вход в бой добровольный.';
    event(s, 'scout', 'player', e.id); return true;
  }
  if (c.type === 'decline') {
    if (s.phase !== 'scout') return false;
    s.phase = 'world'; s.encounterId = null; s.message = 'Можно исследовать карту дальше.'; return true;
  }
  if (c.type === 'enter') {
    const e = getEncounter(s);
    if (s.phase !== 'scout' || !e) return false;
    s.returnPoint = { x: s.player.x, y: s.player.y };
    s.content.heroes.forEach(h => { s.heroHp[h.id] = h.maxHp; });
    const h = getActiveHero(s);
    s.player.x = s.content.arena.spawn.x; s.player.y = s.content.arena.spawn.y; s.player.hp = h.maxHp; s.player.maxHp = h.maxHp;
    s.player.facing = { x: 1, y: 0 }; pose(s.player, 'idle', 0);
    const b = s.content.arena.bounds;
    const bossAt = { x: b.x + b.width * 0.75, y: b.y + b.height * 0.43 };
    if (!canStand(bossAt, 26, s.content.arena.walls, b)) throw new Error('Encounter boss spawn obstructed');
    s.enemies = [{ id: 'boss:' + e.id, ...bossAt, radius: 26, hp: e.bossHp, maxHp: e.bossHp, facing: { x: -1, y: 0 }, pose: 'idle', poseTime: 0, poseRemaining: 0, kind: 'boss', color: e.bossColor, damage: e.bossDamage, attackCooldown: 1, telegraph: null }];
    s.phase = 'arena'; s.result = null; s.effects = []; s.pendingHits = []; s.cooldowns = cooldowns(); s.invulnerableFor = 0.35; s.dodgeRemaining = 0;
    s.message = 'Автоатака работает в пределах дальности. Двигайтесь, уклоняйтесь и используйте способности.';
    event(s, 'enter', 'player', e.id); return true;
  }
  if (c.type === 'retreat') { if (s.phase !== 'arena') return false; finish(s, 'retreat'); return true; }
  if (c.type === 'return') {
    if (s.phase !== 'result' || !s.returnPoint) return false;
    s.player.x = s.returnPoint.x; s.player.y = s.returnPoint.y;
    s.content.heroes.forEach(h => { s.heroHp[h.id] = h.maxHp; });
    s.player.hp = s.player.maxHp; pose(s.player, 'idle', 0);
    s.phase = 'world'; s.enemies = []; s.effects = []; s.pendingHits = []; s.result = null; s.encounterId = null; s.returnPoint = null; s.cooldowns = cooldowns(); s.invulnerableFor = 0;
    s.message = 'Вы вернулись к месту входа. Прогресс этого запуска сохранён в памяти.';
    event(s, 'return'); return true;
  }
  if (c.type === 'equip') {
    if (s.phase !== 'world' && s.phase !== 'scout') return false;
    const w = s.content.weapons.find(v => v.id === c.id);
    if (!w) return false;
    s.selectedWeaponId = w.id; s.heroWeapons[s.activeHeroId] = w.id; s.player.weaponId = w.id;
    s.message = 'Оружие: ' + w.name + '. Дальность и ритм автоатаки изменены.';
    event(s, 'equip'); return true;
  }
  if (c.type === 'swap') {
    if (s.phase === 'result' || s.cooldowns.swap > 0) return false;
    const list = s.content.heroes;
    const next = c.id ? list.find(h => h.id === c.id) : list.slice(list.findIndex(h => h.id === s.activeHeroId) + 1).concat(list).find(h => h.id !== s.activeHeroId && (s.phase !== 'arena' || s.heroHp[h.id]! > 0));
    if (!next || next.id === s.activeHeroId || (s.phase === 'arena' && s.heroHp[next.id]! <= 0)) return false;
    selectHero(s, next.id); s.cooldowns.swap = s.phase === 'arena' ? 0.5 : 0;
    s.message = 'Активный герой: ' + next.name; event(s, 'swap'); return true;
  }
  return false;
}

export function circleHitsRect(p: Vec2, radius: number, r: Rect): boolean {
  const x = clamp(p.x, r.x, r.x + r.width), y = clamp(p.y, r.y, r.y + r.height);
  return (p.x - x) ** 2 + (p.y - y) ** 2 < radius * radius - 1e-7;
}
export function canStand(p: Vec2, radius: number, walls: readonly Rect[], bounds: Rect): boolean {
  return p.x >= bounds.x + radius - 1e-6 && p.y >= bounds.y + radius - 1e-6 &&
    p.x <= bounds.x + bounds.width - radius + 1e-6 && p.y <= bounds.y + bounds.height - radius + 1e-6 &&
    !walls.some(r => circleHitsRect(p, radius, r));
}
/** Reference collision contract for tests. Live renderer supplies actual Arcade MovementPort. */
export const resolveMovement: MovementPort = (requests, walls, bounds, dt) => {
  const out: Record<string, Vec2> = {};
  for (const r of requests) {
    let x = r.x, y = r.y;
    const dx = r.vx * dt, dy = r.vy * dt;
    const slices = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, r.radius * 0.45)));
    if (slices > 512) throw new Error('Movement exceeds reference collision budget');
    for (let i = 0; i < slices; i++) {
      const nx = clamp(x + dx / slices, bounds.x + r.radius, bounds.x + bounds.width - r.radius);
      if (canStand({ x: nx, y }, r.radius, walls, bounds)) x = nx;
      const ny = clamp(y + dy / slices, bounds.y + r.radius, bounds.y + bounds.height - r.radius);
      if (canStand({ x, y: ny }, r.radius, walls, bounds)) y = ny;
    }
    out[r.id] = { x, y };
  }
  return out;
};
function clearLine(a: Vec2, b: Vec2, walls: readonly Rect[]): boolean {
  // Segment/rectangle clipping: combat cannot hit through a wall.
  for (const r of walls) {
    let lo = 0, hi = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    const p = [-dx, dx, -dy, dy], q = [a.x - r.x, r.x + r.width - a.x, a.y - r.y, r.y + r.height - a.y];
    let hit = true;
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]!) < 1e-10) { if (q[i]! < 0) { hit = false; break; } }
      else { const t = q[i]! / p[i]!; if (p[i]! < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t); if (lo > hi) { hit = false; break; } }
    }
    if (hit && lo <= hi) return false;
  }
  return true;
}
function steering(e: Enemy, target: Vec2, zone: ZoneDef): Vec2 {
  if (distance(e, target) < 112 || e.telegraph) return { x: 0, y: 0 };
  const desired = unit({ x: target.x - e.x, y: target.y - e.y });
  const a = Math.atan2(desired.y, desired.x);
  let best: Vec2 = { x: 0, y: 0 }, bestScore = -Infinity;
  // Bounded local steering only; this fixture does not claim general pathfinding.
  for (const turn of [0, 0.6, -0.6, 1.1, -1.1, 1.57, -1.57]) {
    const dir = { x: Math.cos(a + turn), y: Math.sin(a + turn) };
    const probe = { x: e.x + dir.x * 36, y: e.y + dir.y * 36 };
    if (!canStand(probe, e.radius, zone.walls, zone.bounds)) continue;
    const score = desired.x * dir.x + desired.y * dir.y - Math.abs(turn) * 0.02;
    if (score > bestScore) { best = dir; bestScore = score; }
  }
  return best;
}
function hurtEnemy(s: GameState, e: Enemy, damage: number): void {
  if (e.hp <= 0) return;
  e.hp = Math.max(0, e.hp - damage);
  pose(e, e.hp > 0 ? 'hit' : 'dead', e.hp > 0 ? 0.15 : 999);
  if (e.hp <= 0) e.telegraph = null;
  effect(s, 'hit', e, 28, 0.2, 0xffd791); event(s, 'hit', 'player', e.id);
}
function hurtPlayer(s: GameState, damage: number, sourceId: string): void {
  if (s.invulnerableFor > 0 || s.phase !== 'arena') return;
  s.player.hp = Math.max(0, s.player.hp - damage); s.heroHp[s.activeHeroId] = s.player.hp;
  effect(s, 'hit', s.player, 24, 0.2, 0xf48691); event(s, 'hit', sourceId, 'player');
  if (s.player.hp > 0) pose(s.player, 'hit', 0.15);
  else {
    const next = s.content.heroes.find(h => s.heroHp[h.id]! > 0);
    if (next) { selectHero(s, next.id); s.invulnerableFor = 0.5; event(s, 'swap'); }
    else { pose(s.player, 'dead', 999); finish(s, 'defeat'); }
  }
}
function beginAbility(s: GameState, which: 'ability1' | 'ability2'): void {
  if (s.cooldowns[which] > 0 || s.dodgeRemaining > 0) return;
  s.cooldowns[which] = which === 'ability1' ? 3.2 : 5;
  s.pendingHits.push({ remaining: 0.12, targetId: null, damage: which === 'ability1' ? 26 : 12, range: which === 'ability1' ? 170 : 225, kind: which === 'ability1' ? 'wave' : 'ward', heroId: s.activeHeroId });
  if (which === 'ability2') { s.player.hp = Math.min(s.player.maxHp, s.player.hp + 18); s.heroHp[s.activeHeroId] = s.player.hp; }
  pose(s.player, 'skill', 0.35); event(s, 'skill');
}

export function step(s: GameState, input: Input, dt: number = FIXED_DT, movement: MovementPort = resolveMovement): void {
  if (!finite(dt) || Math.abs(dt - FIXED_DT) > 1e-9) throw new Error('Core requires fixed 60 Hz ticks');
  s.tick++; s.time = s.tick * FIXED_DT;
  s.effects = s.effects.filter(e => { e.ttl -= dt; return e.ttl > 1e-9; });
  if (s.phase === 'scout' || s.phase === 'result') return;
  for (const key of Object.keys(s.cooldowns) as (keyof Cooldowns)[]) s.cooldowns[key] = Math.max(0, s.cooldowns[key] - dt);
  s.invulnerableFor = Math.max(0, s.invulnerableFor - dt);
  const raw = { x: finite(input.x) ? clamp(input.x, -1, 1) : 0, y: finite(input.y) ? clamp(input.y, -1, 1) : 0 };
  const len = Math.hypot(raw.x, raw.y); const move = len > 1 ? unit(raw) : raw;
  if (len > 0.001) s.player.facing = unit(raw);
  if (s.phase === 'arena') {
    if (input.dodge && s.cooldowns.dodge <= 0) {
      s.dodgeDirection = len > 0.001 ? unit(raw) : { ...s.player.facing };
      s.dodgeRemaining = 0.16; s.invulnerableFor = 0.22; s.cooldowns.dodge = 1.2;
      s.pendingHits = []; pose(s.player, 'dodge', 0.22); event(s, 'dodge');
    }
    if (input.ability1) beginAbility(s, 'ability1');
    if (input.ability2) beginAbility(s, 'ability2');
  }
  const zone = getZone(s); const hero = getActiveHero(s);
  const dashing = s.dodgeRemaining > 0;
  const velocity = dashing ? { x: s.dodgeDirection.x * 650, y: s.dodgeDirection.y * 650 } : { x: move.x * hero.speed, y: move.y * hero.speed };
  const requests: MovementRequest[] = [{ id: 'player', x: s.player.x, y: s.player.y, radius: s.player.radius, vx: velocity.x, vy: velocity.y }];
  const alive = s.enemies.filter(e => e.hp > 0);
  for (const e of alive) {
    const dir = steering(e, s.player, zone);
    if (Math.hypot(dir.x, dir.y) > 0.001) e.facing = dir;
    requests.push({ id: e.id, x: e.x, y: e.y, radius: e.radius, vx: dir.x * 86, vy: dir.y * 86 });
  }
  const positions = movement(requests, zone.walls, zone.bounds, dt);
  s.movementCalls++; s.movementMode = movement === resolveMovement ? 'reference' : 'adapter';
  for (const a of [s.player, ...alive]) {
    const p = positions[a.id];
    if (!p || !finite(p.x) || !finite(p.y)) throw new Error('Movement adapter omitted finite position for ' + a.id);
    const moved = distance(a, p) > 0.001;
    a.x = p.x; a.y = p.y; a.poseTime += dt; a.poseRemaining = Math.max(0, a.poseRemaining - dt);
    if (a.poseRemaining <= 0) { const next = moved ? 'walk' : 'idle'; if (a.pose !== next) pose(a, next, 0); }
  }
  s.dodgeRemaining = Math.max(0, s.dodgeRemaining - dt);
  if (s.phase !== 'arena') return;
  for (const hit of [...s.pendingHits]) {
    hit.remaining -= dt;
    if (hit.remaining > 1e-9) continue;
    s.pendingHits.splice(s.pendingHits.indexOf(hit), 1);
    if (hit.heroId !== s.activeHeroId) continue;
    const targets = hit.targetId ? s.enemies.filter(e => e.id === hit.targetId) : s.enemies;
    for (const e of targets) if (e.hp > 0 && distance(s.player, e) <= hit.range + e.radius && clearLine(s.player, e, zone.walls)) hurtEnemy(s, e, hit.damage);
    effect(s, hit.kind === 'auto' ? 'slash' : 'pulse', s.player, hit.range, 0.22, hit.kind === 'ward' ? 0x88dcb7 : getWeapon(s).color, Math.atan2(s.player.facing.y, s.player.facing.x));
  }
  if (s.enemies.length && s.enemies.every(e => e.hp <= 0)) { finish(s, 'victory'); return; }
  const w = getWeapon(s);
  if (s.cooldowns.auto <= 0 && s.dodgeRemaining <= 0 && s.player.pose !== 'skill') {
    const target = s.enemies.filter(e => e.hp > 0 && distance(s.player, e) <= w.range + e.radius && clearLine(s.player, e, zone.walls)).sort((a, b) => distance(s.player, a) - distance(s.player, b))[0];
    if (target) {
      s.player.facing = unit({ x: target.x - s.player.x, y: target.y - s.player.y });
      s.pendingHits.push({ remaining: w.windup, targetId: target.id, damage: Math.round(w.damage * hero.damageScale), range: w.range, kind: 'auto', heroId: hero.id });
      s.cooldowns.auto = w.cooldown; pose(s.player, 'attack', w.windup + 0.12); event(s, 'attack', 'player', target.id);
    }
  }
  for (const e of alive) {
    if (e.hp <= 0 || s.phase !== 'arena') continue;
    e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    if (e.telegraph) {
      e.telegraph.remaining -= dt;
      if (e.telegraph.remaining <= 1e-9) {
        const warning = e.telegraph; e.telegraph = null;
        pose(e, 'attack', 0.2); effect(s, 'pulse', warning, warning.radius, 0.25, 0xdf697d);
        if (distance(s.player, warning) <= warning.radius + s.player.radius && clearLine(e, s.player, zone.walls)) hurtPlayer(s, e.damage, e.id);
        e.attackCooldown = e.hp < e.maxHp / 2 ? 0.7 : 1.15;
      }
    } else if (e.attackCooldown <= 0 && distance(e, s.player) < 240 && clearLine(e, s.player, zone.walls)) {
      e.telegraph = { x: s.player.x, y: s.player.y, radius: 88, remaining: 0.8, duration: 0.8 };
      pose(e, 'skill', 0.8);
      effect(s, 'telegraph', e.telegraph, 88, 0.8, 0xe58c73);
    }
  }
}

/** Reproducible diagnostic load; not normal progression, balance or a production actor budget. */
export function createBenchmarkState(preset: 'normal' | 'stress' = 'normal'): GameState {
  if (preset !== 'normal' && preset !== 'stress') throw new Error('Unknown workload preset');
  const content: Content = structuredClone(DEFAULT_CONTENT);
  content.heroes.forEach(h => { h.maxHp = 1000000; });
  content.encounters.forEach(e => { e.bossHp = 1000000000; });
  const s = createState(content), encounter = content.encounters[0]!;
  s.player.x = encounter.x; s.player.y = encounter.y;
  command(s, { type: 'equip', id: 'staff' });
  command(s, { type: 'scout', id: encounter.id });
  command(s, { type: 'enter' });
  if (preset === 'stress') {
    const base = s.enemies[0]!;
    const positions = [{ x: 390, y: 190 }, { x: 400, y: 590 }, { x: 800, y: 580 }, { x: 850, y: 170 }, { x: 200, y: 180 }];
    positions.forEach((p, i) => s.enemies.push({ ...structuredClone(base), id: 'load:' + i, ...p, kind: 'mob', radius: 19, damage: 6, color: 0x7d8fba, attackCooldown: 0.3 + i * 0.17 }));
  }
  s.message = 'Диагностическая нагрузка: ' + preset + '. Значения здоровья технические.';
  return s;
}

export function benchmarkInput(s: GameState, tick: number = s.tick): Input {
  const waypoints = [{ x: 330, y: 190 }, { x: 440, y: 460 }, { x: 330, y: 610 }, { x: 190, y: 400 }];
  const target = waypoints[Math.floor(tick / 240) % waypoints.length]!;
  const direction = distance(s.player, target) < 10 ? { x: 0, y: 0 } : unit({ x: target.x - s.player.x, y: target.y - s.player.y });
  return { ...direction, ability1: tick % 210 === 0, ability2: tick % 360 === 0, dodge: tick % 300 === 0 };
}
