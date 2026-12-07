import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTENT, validateContent, getWorldZone, canStand, canApproachEncounter, SCOUT_APPROACH_MARGIN } from '../test-build/content.js';
import { FIXED_DT, createState, applyProgress, command, step, getView, getZone, getWeapon, getCheckpoint, resolveMovement } from '../test-build/core.js';
import { FixedClock } from '../test-build/clock.js';

const idle = { x: 0, y: 0 };
function progressFor(content = DEFAULT_CONTENT) {
  const heroes = {}, items = {}, equipment = {};
  for (const hero of content.heroes) {
    heroes[hero.id] = { level: 1 };
    const weapon = content.weapons.find(w => hero.weaponKinds.includes(w.kind));
    const instance = 'starter-' + hero.id;
    items[instance] = { definitionId: weapon.id, level: 1 }; equipment[hero.id] = instance;
  }
  items['spare-blade'] = { definitionId: 'blade', level: 1 };
  items['spare-staff'] = { definitionId: 'staff', level: 1 };
  const region = content.regions.find(r => r.id === content.startRegionId);
  return { regionId: region.id, point: { ...region.zone.spawn }, squad: content.heroes.slice(0, content.combat.defaultSquadSize).map(h => h.id), activeHeroId: content.heroes[0].id, heroes, items, equipment, restoredIds: [], rewardedIds: [] };
}
function fixture({ weapon = 'blade', hp = 1000, walls, content: supplied } = {}) {
  const content = structuredClone(supplied ?? DEFAULT_CONTENT);
  content.enemies[0].maxHp = hp;
  if (walls) content.arenas[0].zone.walls = walls;
  const progress = progressFor(content); progress.equipment.vanguard = 'spare-' + weapon;
  const s = createState(content, progress), encounter = content.encounters[0];
  s.player.x = encounter.x - 30; s.player.y = encounter.y + 10;
  assert.equal(command(s, { type: 'scout', id: encounter.id }), true);
  assert.equal(command(s, { type: 'enter' }), true);
  s.enemies.forEach(e => { e.attackCooldown = 999; });
  return s;
}
function ticks(s, count, input = idle) { for (let i = 0; i < count; i++) step(s, typeof input === 'function' ? input(s, i) : input); }
function near(s, distance = 80) { s.player.x = s.enemies[0].x - distance; s.player.y = s.enemies[0].y; }
function acknowledge(s) {
  const p = structuredClone(s.progress);
  if (s.result.kind === 'victory') {
    if (!p.restoredIds.includes(s.result.restorationId)) p.restoredIds.push(s.result.restorationId);
    if (!p.rewardedIds.includes(s.result.rewardId)) p.rewardedIds.push(s.result.rewardId);
  }
  applyProgress(s, p);
}

test('data validation rejects duplicate IDs, broken references and unsupported definitions', () => {
  validateContent(DEFAULT_CONTENT);
  const duplicate = structuredClone(DEFAULT_CONTENT); duplicate.heroes.push({ ...duplicate.heroes[0] });
  assert.throws(() => validateContent(duplicate), /unique/);
  const broken = structuredClone(DEFAULT_CONTENT); broken.encounters[0].arenaId = 'missing';
  assert.throws(() => validateContent(broken), /Unknown content/);
  const invalid = structuredClone(DEFAULT_CONTENT); invalid.heroes[0].weaponKinds = ['laser'];
  assert.throws(() => validateContent(invalid), /Invalid hero/);
  const gate = structuredClone(DEFAULT_CONTENT); gate.regions[0].gates[0].restorationId = 'old-forge';
  assert.throws(() => validateContent(gate), /gate restoration/);
  const nonfinite = structuredClone(DEFAULT_CONTENT); nonfinite.enemies[0].telegraphSeconds = Infinity;
  assert.throws(() => validateContent(nonfinite), /Invalid enemy/);
  const fractionalHeroHp = structuredClone(DEFAULT_CONTENT); fractionalHeroHp.heroes[0].maxHp = 0.1;
  assert.throws(() => validateContent(fractionalHeroHp), /Invalid hero/);
  const fractionalEnemyHp = structuredClone(DEFAULT_CONTENT); fractionalEnemyHp.enemies[0].maxHp = 0.1;
  assert.throws(() => validateContent(fractionalEnemyHp), /Invalid enemy/);
  const pairing = structuredClone(DEFAULT_CONTENT); pairing.encounters[1].rewardId = pairing.encounters[0].rewardId;
  assert.throws(() => validateContent(pairing), /entitlement pair/);
  const starters = structuredClone(DEFAULT_CONTENT); starters.starter.equipment.ranger = 'blade';
  assert.throws(() => validateContent(starters), /starter equipment/);
});

test('free movement never starts combat; scouting freezes movement and can be declined', () => {
  const s = createState(DEFAULT_CONTENT, progressFor());
  assert.equal(command(s, { type: 'enter' }), false);
  assert.equal(command(s, { type: 'scout', id: 'crossing' }), false);
  ticks(s, 25, { x: 1, y: 0 });
  assert.equal(s.phase, 'world');
  assert.equal(command(s, { type: 'scout', id: 'crossing' }), true);
  const position = { x: s.player.x, y: s.player.y }, before = structuredClone(s.progress);
  ticks(s, 60, { x: 1, y: 1, ability1: true, ultimate: true });
  assert.deepEqual({ x: s.player.x, y: s.player.y }, position);
  assert.equal(command(s, { type: 'decline' }), true);
  assert.equal(s.phase, 'world'); assert.deepEqual(s.progress, before);
});

test('exploration is quicker across heroes while arena pace and analogue precision remain intact', () => {
  for (const hero of DEFAULT_CONTENT.heroes) {
    const make = arena => {
      const progress = progressFor(); progress.activeHeroId = hero.id;
      progress.point = { x: 100, y: 380 };
      const state = createState(DEFAULT_CONTENT, progress);
      if (arena) {
        state.player.x = DEFAULT_CONTENT.encounters[0].x;
        assert.equal(command(state, { type: 'scout', id: DEFAULT_CONTENT.encounters[0].id }), true);
        assert.equal(command(state, { type: 'enter' }), true);
        state.player.x = 100; state.player.y = 380;
        state.enemies.forEach(enemy => { enemy.attackCooldown = 999; });
      }
      return state;
    };
    // This existing clear lane stays before the closed bridge in all three cases.
    const world = make(false), precise = make(false), arena = make(true);
    ticks(world, 60, { x: 1, y: 0 }); ticks(precise, 60, { x: .5, y: 0 }); ticks(arena, 60, { x: 1, y: 0 });
    const worldDistance = world.player.x - 100, arenaDistance = arena.player.x - 100;
    assert.ok(worldDistance > arenaDistance * 1.45 && worldDistance < arenaDistance * 1.55, hero.id + ' should cross open ground at the quicker exploration pace');
    assert.ok(Math.abs(arenaDistance - hero.speed) < 1e-8, hero.id + ' arena pace must retain its authored combat speed');
    assert.ok(Math.abs((precise.player.x - 100) * 2 - worldDistance) < 1e-8, hero.id + ' half-stick should retain precise half-speed movement');
    assert.equal(world.phase, 'world'); assert.equal(precise.phase, 'world'); assert.equal(arena.phase, 'arena');
    assert.equal(world.player.y, 380); assert.equal(precise.player.y, 380); assert.equal(arena.player.y, 380);
  }
});

test('scout preview and encounter entry share the same exact approach boundary', () => {
  const encounter = DEFAULT_CONTENT.encounters[0], radius = encounter.radius + SCOUT_APPROACH_MARGIN;
  const s = createState(DEFAULT_CONTENT, progressFor());
  s.player.x = encounter.x - radius - 0.01; s.player.y = encounter.y;
  assert.equal(canApproachEncounter(s.player, encounter), false); assert.equal(getView(s).canScout, false);
  assert.equal(command(s, { type: 'scout', id: encounter.id }), false);
  s.player.x = encounter.x - radius;
  assert.equal(canApproachEncounter(s.player, encounter), true); assert.equal(getView(s).canScout, true);
  assert.equal(command(s, { type: 'scout', id: encounter.id }), true); assert.equal(command(s, { type: 'enter' }), true);
});

test('victory waits for durable acknowledgment and never grants progress inside core', () => {
  const s = fixture({ hp: 10 }); near(s);
  const point = { ...s.returnPoint }, before = structuredClone(s.progress);
  ticks(s, 30);
  assert.equal(s.result.kind, 'victory'); assert.equal(s.result.firstClear, true); assert.equal(s.result.committed, false);
  assert.deepEqual(s.progress, before); assert.equal(command(s, { type: 'return' }), false);
  assert.throws(() => applyProgress(s, before), /Victory is not committed/);
  acknowledge(s);
  assert.equal(getView(s).canReturn, true); assert.equal(command(s, { type: 'return' }), true);
  assert.deepEqual({ x: s.player.x, y: s.player.y }, point);
  assert.deepEqual(s.progress.restoredIds, ['old-bridge']); assert.deepEqual(s.progress.rewardedIds, ['first-crossing']);
  assert.equal(command(s, { type: 'scout', id: 'crossing' }), true); assert.equal(command(s, { type: 'enter' }), true);
  near(s); s.enemies[0].attackCooldown = 999; ticks(s, 30);
  assert.equal(s.result.kind, 'victory'); assert.equal(s.result.firstClear, false);
  assert.deepEqual(s.progress.rewardedIds, ['first-crossing']);
});

test('retreat preserves earlier progress and returns to the exact safe entry checkpoint', () => {
  const content = structuredClone(DEFAULT_CONTENT), p = progressFor(content);
  p.restoredIds = ['old-bridge']; p.rewardedIds = ['first-crossing'];
  const s = createState(content, p), encounter = content.encounters[1];
  s.player.x = encounter.x - 32; s.player.y = encounter.y + 24;
  const point = { x: s.player.x, y: s.player.y };
  command(s, { type: 'scout', id: encounter.id }); command(s, { type: 'enter' });
  ticks(s, 30, { x: 1, y: -1 });
  assert.deepEqual(getCheckpoint(s).point, point);
  assert.equal(command(s, { type: 'retreat' }), true); assert.equal(command(s, { type: 'retreat' }), false);
  assert.deepEqual(s.progress, p); assert.equal(s.result.firstClear, false);
  acknowledge(s); assert.equal(command(s, { type: 'return' }), true);
  assert.deepEqual({ x: s.player.x, y: s.player.y }, point); assert.deepEqual(s.progress, p);
});

test('restoration opens a physical shortcut and the restored workshop is a usable service', () => {
  const p = progressFor(), s = createState(DEFAULT_CONTENT, p), bridge = { x: 555, y: 380 };
  assert.equal(canStand(bridge, 18, getWorldZone(s.content, s.regionId, []).walls, getZone(s).bounds), false);
  s.player.x = 452; s.player.y = 380;
  ticks(s, 30, { x: 1, y: 0 }); assert.ok(s.player.x <= 462.0001);
  p.restoredIds = ['old-bridge']; p.rewardedIds = ['first-crossing']; applyProgress(s, p);
  ticks(s, 50, { x: 1, y: 0 }); assert.ok(s.player.x > 590);
  s.player.x = 840; s.player.y = 410; assert.equal(getView(s).canUpgrade, false);
  p.restoredIds.push('old-forge'); p.rewardedIds.push('first-workshop'); applyProgress(s, p);
  assert.equal(getView(s).service.id, 'old-forge'); assert.equal(getView(s).canUpgrade, true);
});

test('owned weapon changes attack range and timing without mutating persistent equipment in combat', () => {
  const blade = fixture(), staff = fixture({ weapon: 'staff' }); near(blade, 180); near(staff, 180);
  step(blade, idle); step(staff, idle);
  assert.equal(blade.pendingHits.length, 0); assert.equal(staff.pendingHits.length, 1);
  assert.equal(staff.pendingHits[0].kind, 'bolt'); assert.equal(staff.pendingHits[0].remaining, getWeapon(staff).windup);
  assert.throws(() => applyProgress(staff, staff.progress), /during combat/);
  assert.equal(command(staff, { type: 'equip', id: 'blade' }), false);
});

test('autoattack has a hit window; leaving its reach before impact causes a miss', () => {
  const s = fixture(); near(s);
  const hp = s.enemies[0].hp; step(s, idle);
  assert.ok(s.pendingHits.length > 0); assert.equal(s.enemies[0].hp, hp);
  ticks(s, Math.floor(getWeapon(s).windup / FIXED_DT) - 1); assert.equal(s.enemies[0].hp, hp);
  ticks(s, 2); assert.ok(s.enemies[0].hp < hp);
  const miss = fixture(); near(miss); step(miss, idle);
  miss.player.x = 180; miss.player.y = 600; ticks(miss, 20);
  assert.equal(miss.enemies[0].hp, miss.enemies[0].maxHp);
});

test('manual target wins over the nearest eligible enemy; unreachable priority falls back', () => {
  const c = structuredClone(DEFAULT_CONTENT);
  c.encounters[0].enemySpawns.push({ id: 'other', enemyId: 'sentinel', x: 830, y: 390 });
  const s = fixture({ weapon: 'staff', content: c }); near(s, 150);
  assert.equal(command(s, { type: 'target', id: s.enemies[1].id }), true);
  step(s, idle); assert.equal(s.pendingHits[0].targetId, s.enemies[1].id);
  s.pendingHits = []; s.heroCombat[s.activeHeroId].cooldowns.auto = 0;
  s.enemies[1].x = 1060; s.enemies[1].y = 690; step(s, idle);
  assert.equal(s.targetId, null); assert.equal(s.pendingHits[0].targetId, s.enemies[0].id);
});

test('aim preview and cancel spend nothing; directional release changes the actual hit', () => {
  const s = fixture({ weapon: 'staff' }); near(s, 160);
  const before = structuredClone(s.heroCombat[s.activeHeroId]);
  assert.equal(command(s, { type: 'aim', skill: 'ability1', direction: { x: -1, y: 0 } }), true);
  ticks(s, 2); assert.equal(s.pendingHits.length, 0);
  assert.equal(command(s, { type: 'cancel-aim' }), true);
  assert.deepEqual(s.heroCombat[s.activeHeroId], before);
  command(s, { type: 'aim', skill: 'ability1', direction: { x: -1, y: 0 } });
  step(s, { ...idle, ability1: true }); ticks(s, 9);
  assert.equal(s.enemies[0].hp, s.enemies[0].maxHp);
  const hit = fixture({ weapon: 'staff' }); near(hit, 160);
  command(hit, { type: 'aim', skill: 'ability1', direction: { x: 1, y: 0 } });
  hit.heroCombat.vanguard.cooldowns.auto = 999;
  step(hit, { ...idle, ability1: true }); ticks(hit, 15);
  assert.ok(hit.projectiles.length > 0); assert.equal(hit.enemies[0].hp, hit.enemies[0].maxHp);
  ticks(hit, 25);
  assert.ok(hit.enemies[0].hp < hit.enemies[0].maxHp); assert.equal(hit.aim, null);
});

test('hero swaps preserve own health, cooldowns and ultimate, and cancel pending attacks', () => {
  const s = fixture(); near(s, 150); s.player.hp = 43;
  s.heroCombat.vanguard.ultimate = 50;
  step(s, { ...idle, ability1: true });
  const cooldown = s.heroCombat.vanguard.cooldowns.ability1;
  assert.equal(command(s, { type: 'swap', id: 'ranger' }), true);
  assert.deepEqual(s.pendingHits, []); assert.equal(s.heroHp.vanguard, 43);
  assert.equal(s.heroCombat.ranger.ultimate, 0); assert.equal(s.heroCombat.vanguard.ultimate, 50);
  assert.equal(command(s, { type: 'swap', id: 'vanguard' }), false);
  ticks(s, 31); assert.equal(command(s, { type: 'swap', id: 'vanguard' }), true);
  assert.equal(s.player.hp, 43);
  assert.ok(s.heroCombat.vanguard.cooldowns.ability1 > 0 && s.heroCombat.vanguard.cooldowns.ability1 < cooldown);
  assert.equal(s.heroCombat.vanguard.ultimate, 50); assert.equal(s.invulnerableFor, 0);
});

test('dodge uses a shared rechargeable pool; swap cannot refill it or extend immunity', () => {
  const s = fixture();
  step(s, { x: 0, y: 1, dodge: true }); assert.equal(s.dodgeCharges, 1);
  ticks(s, 10); step(s, { x: 0, y: -1, dodge: true }); assert.equal(s.dodgeCharges, 0);
  const immunity = s.invulnerableFor;
  assert.equal(command(s, { type: 'swap', id: 'ranger' }), true);
  assert.equal(s.dodgeCharges, 0); assert.equal(s.invulnerableFor, immunity);
  ticks(s, 180); assert.equal(s.dodgeCharges, 1); assert.equal(s.invulnerableFor, 0);
  ticks(s, 180); assert.equal(s.dodgeCharges, 2); assert.equal(s.dodgeRechargeRemaining, 0);
});

test('ultimate is charged by effective actions, activates manually and does not recharge itself', () => {
  const s = fixture(); near(s);
  step(s, { ...idle, ultimate: true }); assert.equal(s.events.some(e => e.targetId === 'ultimate'), false);
  ticks(s, 12); assert.ok(s.heroCombat.vanguard.ultimate > 0);
  s.heroCombat.vanguard.ultimate = s.content.combat.ultimateMax;
  s.heroCombat.vanguard.cooldowns.auto = 999; s.pendingHits = [];
  const before = s.enemies[0].hp;
  step(s, { ...idle, ultimate: true }); ticks(s, 9);
  assert.equal(s.heroCombat.vanguard.ultimate, 0); assert.ok(s.enemies[0].hp < before);
  assert.equal(s.events.filter(e => e.targetId === 'ultimate').length, 1);
  step(s, { ...idle, ultimate: true }); assert.equal(s.events.filter(e => e.targetId === 'ultimate').length, 1);
  const aimedAway = fixture(); near(aimedAway); aimedAway.heroCombat.vanguard.ultimate = aimedAway.content.combat.ultimateMax; aimedAway.heroCombat.vanguard.cooldowns.auto = 999;
  command(aimedAway, { type: 'aim', skill: 'ultimate', direction: { x: -1, y: 0 } });
  step(aimedAway, { ...idle, ultimate: true }); ticks(aimedAway, 9);
  assert.equal(aimedAway.enemies[0].hp, aimedAway.enemies[0].maxHp); assert.equal(aimedAway.heroCombat.vanguard.ultimate, 0);
});

test('a fallen hero forces a reserve without swap bonuses; all fallen means defeat and no reward', () => {
  const s = fixture(); near(s);
  s.enemies[0].damage = 1000;
  const hit = () => {
    s.enemies[0].telegraph = { x: s.player.x, y: s.player.y, radius: 1000, remaining: FIXED_DT, duration: FIXED_DT };
    step(s, idle);
  };
  hit(); assert.equal(s.activeHeroId, 'ranger'); assert.equal(s.heroHp.vanguard, 0); assert.equal(s.swapCooldown, 0); assert.equal(s.invulnerableFor, 0);
  assert.equal(command(s, { type: 'swap', id: 'vanguard' }), false);
  hit(); assert.equal(s.activeHeroId, 'warden'); hit();
  assert.equal(s.result.kind, 'defeat'); assert.deepEqual(s.progress.rewardedIds, []); assert.deepEqual(s.progress.restoredIds, []);
  acknowledge(s); assert.equal(command(s, { type: 'return' }), true);
  assert.equal(s.player.hp, s.player.maxHp); assert.equal(s.phase, 'world');
});

test('ordinary re-entry starts full and ready instead of carrying previous battle resources', () => {
  const s = fixture(); s.player.hp = 1; s.heroCombat.vanguard.cooldowns.ability1 = 2; s.heroCombat.vanguard.ultimate = 80; s.dodgeCharges = 0;
  command(s, { type: 'retreat' }); acknowledge(s); command(s, { type: 'return' });
  command(s, { type: 'scout', id: 'crossing' }); command(s, { type: 'enter' });
  assert.equal(s.player.hp, s.player.maxHp); assert.equal(s.heroCombat.vanguard.cooldowns.ability1, 0);
  assert.equal(s.heroCombat.vanguard.ultimate, s.content.combat.ultimateStart); assert.equal(s.dodgeCharges, s.content.combat.dodgeCharges);
});

test('reference movement blocks normal movement and dodge at walls; attacks respect line of sight', () => {
  const wall = { x: 510, y: 290, width: 80, height: 150 };
  for (const dodge of [false, true]) {
    const s = fixture({ walls: [wall] }); s.player.x = 480; s.player.y = 350;
    for (let i = 0; i < 50; i++) {
      step(s, { x: 1, y: 0, dodge: dodge && i === 0 });
      assert.equal(canStand(s.player, 18, [wall], getZone(s).bounds), true); assert.ok(s.player.x <= wall.x - 18 + 1e-6);
    }
  }
  const blocked = fixture({ weapon: 'staff', walls: [wall] }); blocked.player.x = 470; blocked.player.y = 350; blocked.enemies[0].x = 640; blocked.enemies[0].y = 350;
  ticks(blocked, 10); assert.equal(blocked.enemies[0].hp, blocked.enemies[0].maxHp); assert.equal(blocked.events.some(e => e.type === 'attack'), false);
});

test('telegraphed hits keep the warned point and moving away avoids the actual damage', () => {
  const moving = fixture(); near(moving, 120); moving.enemies[0].attackCooldown = 0;
  step(moving, idle); const mark = { x: moving.enemies[0].telegraph.x, y: moving.enemies[0].telegraph.y }, hp = moving.player.hp;
  ticks(moving, 25, { x: 0, y: 1 });
  assert.deepEqual({ x: moving.enemies[0].telegraph.x, y: moving.enemies[0].telegraph.y }, mark);
  ticks(moving, 30, { x: 0, y: 1 }); assert.equal(moving.player.hp, hp);
  const staying = fixture(); near(staying, 120); staying.enemies[0].attackCooldown = 0;
  ticks(staying, 55); assert.ok(staying.player.hp < staying.player.maxHp);
});

test('upgraded owned instances and heroes affect combat without changing their definitions', () => {
  const base = fixture(), upgraded = fixture();
  upgraded.progress.items[upgraded.progress.equipment.vanguard].level = 2;
  near(base); near(upgraded); ticks(base, 14); ticks(upgraded, 14);
  assert.ok(upgraded.enemies[0].hp < base.enemies[0].hp);
  assert.deepEqual(upgraded.content.weapons, base.content.weapons);
  const progress = progressFor(); progress.heroes.vanguard.level = 2;
  assert.ok(createState(DEFAULT_CONTENT, progress).player.maxHp > DEFAULT_CONTENT.heroes[0].maxHp);
});

test('movement adapter is called once per simulation tick and invalid output fails explicitly', () => {
  const s = fixture(); let calls = 0;
  const adapter = (requests, walls, bounds, dt) => { calls++; assert.equal(dt, FIXED_DT); assert.equal(requests[0].id, 'player'); return resolveMovement(requests, walls, bounds, dt); };
  for (let i = 0; i < 6; i++) step(s, idle, FIXED_DT, adapter);
  assert.equal(calls, 6); assert.equal(s.movementMode, 'adapter');
  assert.throws(() => step(s, idle, FIXED_DT, () => ({})), /Movement adapter/);
  assert.throws(() => step(s, idle, 1 / 30), /fixed 60 Hz/);
});

test('30 and 60 render schedules yield the same state and hidden time cannot fast-forward combat', () => {
  const run = fps => {
    const s = fixture(), clock = new FixedClock();
    clock.advance(0, () => {});
    for (let frame = 1; frame <= fps * 5; frame++) clock.advance(frame * 1000 / fps, dt => step(s, { x: 0, y: Math.floor(s.tick / 60) % 2 ? 1 : -1 }, dt));
    assert.equal(clock.totalSteps, 300); return s;
  };
  assert.deepEqual(run(30), run(60));
  const clock = new FixedClock(); let count = 0; clock.advance(0, () => count++);
  const late = clock.advance(5000, () => count++); assert.equal(late.steps, 5); assert.ok(late.droppedMs > 4900);
  clock.reset(100000); const resumed = clock.advance(100000 + 1000 / 60, () => count++);
  assert.equal(resumed.steps, 1); assert.equal(resumed.droppedMs, 0); assert.equal(count, 6);
});

test('content expands with new heroes, weapon, epic, region and encounter without losing old progress', () => {
  const c = structuredClone(DEFAULT_CONTENT), old = progressFor(); old.restoredIds = ['old-bridge']; old.rewardedIds = ['first-crossing'];
  c.configVersion++;
  for (let i = 0; i < 6; i++) c.heroes.push({ ...structuredClone(c.heroes[0]), id: 'extra-hero-' + i });
  c.weapons.push({ ...structuredClone(c.weapons[1]), id: 'extra-staff' });
  c.epics.push({ id: 'synthetic-epic', name: 'Synthetic' });
  c.regions.push({ ...structuredClone(c.regions[0]), id: 'synthetic-region', epicId: 'synthetic-epic', gates: [] });
  c.arenas.push({ ...structuredClone(c.arenas[0]), id: 'synthetic-arena' });
  c.rewards.push({ id: 'synthetic-reward', resources: { supplies: 1 } });
  c.restorations.push({ ...structuredClone(c.restorations[1]), id: 'synthetic-forge', regionId: 'synthetic-region' });
  c.encounters.push({ ...structuredClone(c.encounters[0]), id: 'synthetic-encounter', regionId: 'synthetic-region', arenaId: 'synthetic-arena', rewardId: 'synthetic-reward', restorationId: 'synthetic-forge' });
  validateContent(c);
  const preserved = createState(c, old); assert.deepEqual(preserved.progress, old); assert.equal(Object.keys(preserved.progress.heroes).length, 3);
  const p = progressFor(c); p.regionId = 'synthetic-region'; p.point = { x: 390, y: 380 }; p.activeHeroId = 'extra-hero-5'; p.squad = ['extra-hero-5'];
  p.items['synthetic-owned-staff'] = { definitionId: 'extra-staff', level: 1 }; p.equipment['extra-hero-5'] = 'synthetic-owned-staff';
  const s = createState(c, p); assert.equal(command(s, { type: 'scout', id: 'synthetic-encounter' }), true); assert.equal(command(s, { type: 'enter' }), true);
  assert.equal(s.activeHeroId, 'extra-hero-5'); assert.equal(s.selectedWeaponId, 'extra-staff'); assert.equal(s.encounterId, 'synthetic-encounter');
});

test('invalid equipment projection cannot create a playable state or silently grant an item', () => {
  const duplicate = progressFor(); duplicate.equipment.warden = duplicate.equipment.vanguard;
  assert.throws(() => createState(DEFAULT_CONTENT, duplicate), /equipment ownership/);
  const incompatible = progressFor(); incompatible.equipment.ranger = 'spare-blade';
  assert.throws(() => createState(DEFAULT_CONTENT, incompatible), /equipment ownership/);
  const missing = progressFor(); delete missing.items[missing.equipment.vanguard];
  assert.throws(() => createState(DEFAULT_CONTENT, missing), /equipment ownership/);
});

test('derived combat arithmetic rejects unsafe HP or damage while retaining healing-only skills', () => {
  const hpOverflow = progressFor(); hpOverflow.heroes.vanguard.level = Number.MAX_SAFE_INTEGER;
  assert.throws(() => createState(DEFAULT_CONTENT, hpOverflow), /Derived hero HP/);
  const itemOverflow = progressFor(); itemOverflow.items[itemOverflow.equipment.vanguard].level = Number.MAX_SAFE_INTEGER;
  assert.throws(() => createState(DEFAULT_CONTENT, itemOverflow), /Derived attack damage/);
  const scaleOverflow = structuredClone(DEFAULT_CONTENT); scaleOverflow.heroes[0].damageScale = Number.MAX_VALUE;
  assert.throws(() => createState(scaleOverflow, progressFor(scaleOverflow)), /Derived attack damage/);
  const passiveOverflow = structuredClone(DEFAULT_CONTENT);
  passiveOverflow.heroes[0].passive = { name: 'Overflow probe', kind: 'power', amount: 0.5 };
  passiveOverflow.weapons[0].damage = Number.MAX_SAFE_INTEGER * 0.75;
  assert.throws(() => createState(passiveOverflow, progressFor(passiveOverflow)), /Derived attack damage/);
  const skillOverflow = structuredClone(DEFAULT_CONTENT); skillOverflow.heroes[0].skills.ability1.damage = Number.MAX_SAFE_INTEGER; skillOverflow.heroes[0].damageScale = 2;
  assert.throws(() => createState(skillOverflow, progressFor(skillOverflow)), /Derived skill damage/);
  const healer = structuredClone(DEFAULT_CONTENT); healer.heroes[0].skills.ability1.damage = 0; healer.heroes[0].skills.ability1.heal = 1;
  assert.doesNotThrow(() => createState(healer, progressFor(healer)));
});
