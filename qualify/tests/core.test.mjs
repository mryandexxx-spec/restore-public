import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXED_DT, DEFAULT_CONTENT, createState, command, step, getView, getWeapon,
  canStand, resolveMovement, createBenchmarkState, benchmarkInput
} from '../test-build/core.js';
import { FixedClock } from '../test-build/clock.js';

const idle = { x: 0, y: 0 };
function arena({ weapon = 'blade', hp = 180, walls = [] } = {}) {
  const content = structuredClone(DEFAULT_CONTENT);
  content.arena.walls = walls;
  content.encounters[0].bossHp = hp;
  const s = createState(content);
  s.player.x = content.encounters[0].x - 30;
  s.player.y = content.encounters[0].y + 10;
  assert.equal(command(s, { type: 'equip', id: weapon }), true);
  assert.equal(command(s, { type: 'scout', id: content.encounters[0].id }), true);
  assert.equal(command(s, { type: 'enter' }), true);
  s.enemies[0].attackCooldown = 999;
  return s;
}
function ticks(s, count, input = idle) {
  for (let i = 0; i < count; i++) step(s, typeof input === 'function' ? input(s) : input);
}
function standNearBoss(s, distance = 80) {
  s.player.x = s.enemies[0].x - distance;
  s.player.y = s.enemies[0].y;
}

test('world exploration never enters combat; scout can be declined without a side effect', () => {
  const s = createState();
  assert.equal(command(s, { type: 'enter' }), false);
  assert.equal(command(s, { type: 'scout', id: 'crossing' }), false);
  s.player.x = 810; s.player.y = 380;
  const before = { x: s.player.x, y: s.player.y };
  ticks(s, 12);
  assert.equal(s.phase, 'world');
  assert.equal(command(s, { type: 'scout', id: 'crossing' }), true);
  ticks(s, 20, { x: 1, y: 1, ability1: true });
  assert.deepEqual({ x: s.player.x, y: s.player.y }, before);
  assert.equal(command(s, { type: 'decline' }), true);
  assert.equal(s.phase, 'world');
  assert.equal(s.rewardCount, 0);
  assert.deepEqual(s.restoredIds, []);
});

test('retreat returns to the exact entry point and preserves earlier restoration', () => {
  const s = arena();
  const entry = { ...s.returnPoint };
  s.restoredIds.push('previous');
  s.rewardedIds.push('previous'); s.rewardCount = 1;
  ticks(s, 30, { x: 1, y: 0 });
  assert.equal(command(s, { type: 'retreat' }), true);
  assert.equal(s.result.kind, 'retreat');
  assert.equal(command(s, { type: 'retreat' }), false);
  assert.equal(command(s, { type: 'return' }), true);
  assert.deepEqual({ x: s.player.x, y: s.player.y }, entry);
  assert.deepEqual(s.restoredIds, ['previous']);
  assert.equal(s.rewardCount, 1);
  assert.equal(command(s, { type: 'return' }), false);
});

test('actual combat victory grants first-clear once across replay in the same memory state', () => {
  const s = arena({ hp: 14 });
  const point = { ...s.returnPoint };
  standNearBoss(s);
  ticks(s, 30);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'victory');
  assert.equal(s.result.firstClear, true);
  assert.equal(s.rewardCount, 1);
  ticks(s, 100, { x: 1, y: 1, ability1: true });
  assert.equal(s.rewardCount, 1);
  assert.equal(command(s, { type: 'return' }), true);
  assert.deepEqual({ x: s.player.x, y: s.player.y }, point);
  assert.equal(command(s, { type: 'scout', id: 'crossing' }), true);
  assert.equal(command(s, { type: 'enter' }), true);
  standNearBoss(s); s.enemies[0].attackCooldown = 999;
  ticks(s, 30);
  assert.equal(s.result.kind, 'victory');
  assert.equal(s.result.firstClear, false);
  assert.deepEqual(s.restoredIds, ['crossing']);
  assert.deepEqual(s.rewardedIds, ['crossing']);
  assert.equal(s.rewardCount, 1);
});

test('autoattack waits for its hit window and moving out of reach can make it miss', () => {
  const s = arena();
  standNearBoss(s);
  const initial = s.enemies[0].hp, weapon = getWeapon(s);
  step(s, idle); // Begin the attack; its windup has not elapsed.
  assert.equal(s.pendingHits.length, 1);
  assert.equal(s.enemies[0].hp, initial);
  ticks(s, Math.floor(weapon.windup / FIXED_DT) - 1);
  assert.equal(s.enemies[0].hp, initial);
  ticks(s, 2);
  assert.equal(s.enemies[0].hp, initial - weapon.damage);

  const miss = arena(); standNearBoss(miss);
  step(miss, idle);
  miss.player.x = 200; miss.player.y = 600;
  ticks(miss, 20);
  assert.equal(miss.enemies[0].hp, miss.enemies[0].maxHp);
});

test('equipment changes range and timing outside combat; in-combat change is rejected', () => {
  const blade = arena({ weapon: 'blade' }), staff = arena({ weapon: 'staff' });
  standNearBoss(blade, 180); standNearBoss(staff, 180);
  step(blade, idle); step(staff, idle);
  assert.equal(blade.pendingHits.length, 0);
  assert.equal(staff.pendingHits.length, 1);
  assert.equal(staff.pendingHits[0].remaining, getWeapon(staff).windup);
  assert.equal(command(staff, { type: 'equip', id: 'blade' }), false);
  assert.equal(staff.player.weaponId, 'staff');
});

test('hero swaps preserve individual health and equipment, and cancel a pending attack', () => {
  const world = createState();
  world.player.hp = 33;
  command(world, { type: 'equip', id: 'staff' });
  assert.equal(command(world, { type: 'swap', id: 'ranger' }), true);
  assert.equal(world.player.hp, 100);
  assert.equal(command(world, { type: 'swap', id: 'vanguard' }), true);
  assert.equal(world.player.hp, 33);
  assert.equal(world.player.weaponId, 'staff');

  const s = arena(); standNearBoss(s);
  step(s, idle);
  assert.ok(s.pendingHits.length > 0);
  assert.equal(command(s, { type: 'swap', id: 'ranger' }), true);
  assert.deepEqual(s.pendingHits, []);
  assert.equal(command(s, { type: 'swap', id: 'warden' }), false);
  ticks(s, 31);
  assert.equal(command(s, { type: 'swap', id: 'warden' }), true);
});

test('normal movement and dash stay outside a solid wall in the reference movement contract', () => {
  const wall = { x: 510, y: 290, width: 80, height: 150 };
  for (const dodge of [false, true]) {
    const s = arena({ walls: [wall] });
    s.player.x = 480; s.player.y = 350;
    for (let i = 0; i < 50; i++) {
      step(s, { x: 1, y: 0, dodge: dodge && i === 0 });
      assert.equal(canStand(s.player, s.player.radius, [wall], s.content.arena.bounds), true);
      assert.ok(s.player.x <= wall.x - s.player.radius + 1e-6);
    }
    assert.equal(s.movementMode, 'reference'); // This is not a Phaser qualification result.
  }
});

test('wall also blocks a long-range autoattack, not only movement', () => {
  const s = arena({ weapon: 'staff', walls: [{ x: 510, y: 290, width: 80, height: 150 }] });
  s.player.x = 470; s.player.y = 350;
  s.enemies[0].x = 640; s.enemies[0].y = 350;
  ticks(s, 30);
  assert.equal(s.enemies[0].hp, s.enemies[0].maxHp);
  assert.equal(s.events.some(e => e.type === 'attack'), false);
});

test('boss telegraph locks its target; walking out avoids damage and standing still does not', () => {
  const moving = arena(); standNearBoss(moving, 120);
  moving.invulnerableFor = 0; moving.enemies[0].attackCooldown = 0;
  step(moving, idle);
  const locked = { x: moving.enemies[0].telegraph.x, y: moving.enemies[0].telegraph.y };
  const hp = moving.player.hp;
  ticks(moving, 25, { x: 0, y: 1 });
  assert.deepEqual({ x: moving.enemies[0].telegraph.x, y: moving.enemies[0].telegraph.y }, locked);
  ticks(moving, 30, { x: 0, y: 1 });
  assert.equal(moving.player.hp, hp);

  const staying = arena(); standNearBoss(staying, 120);
  staying.invulnerableFor = 0; staying.enemies[0].attackCooldown = 0;
  ticks(staying, 55);
  assert.equal(staying.player.hp, staying.player.maxHp - staying.enemies[0].damage);
});

test('two abilities have real effects and held input cannot bypass their cooldowns', () => {
  const wave = arena(); standNearBoss(wave, 180);
  step(wave, { ...idle, ability1: true });
  ticks(wave, 9);
  assert.equal(wave.enemies[0].hp, wave.enemies[0].maxHp - 26);

  const ward = arena();
  ward.player.hp = 60;
  ticks(ward, 20, { ...idle, ability2: true });
  assert.equal(ward.player.hp, 78);
  assert.equal(ward.events.filter(e => e.type === 'skill').length, 1);
});

test('all heroes defeated produces an explicit result and a usable return action', () => {
  const s = arena(); standNearBoss(s, 120);
  for (const id of Object.keys(s.heroHp)) s.heroHp[id] = 0;
  s.player.hp = 1; s.heroHp[s.activeHeroId] = 1;
  s.invulnerableFor = 0; s.enemies[0].attackCooldown = 0;
  ticks(s, 55);
  assert.equal(s.result.kind, 'defeat');
  assert.equal(getView(s).canReturn, true);
  assert.equal(command(s, { type: 'return' }), true);
  assert.equal(s.phase, 'world');
  assert.equal(s.player.hp, s.player.maxHp);
});

test('movement adapter is called exactly once per domain tick and missing output fails visibly', () => {
  const s = arena(); let calls = 0;
  const port = (requests, walls, bounds, dt) => {
    calls++;
    assert.equal(dt, FIXED_DT);
    assert.deepEqual(requests.map(r => r.id), ['player', 'boss:crossing']);
    return resolveMovement(requests, walls, bounds, dt);
  };
  for (let i = 0; i < 6; i++) step(s, idle, FIXED_DT, port);
  assert.equal(calls, 6);
  assert.equal(s.movementMode, 'adapter');
  assert.throws(() => step(s, idle, FIXED_DT, () => ({})), /Movement adapter/);
  assert.throws(() => step(s, idle, 1 / 30), /fixed 60 Hz/);
});

test('identical deterministic load has identical state under 30 and 60 render callbacks', () => {
  const run = fps => {
    const s = createBenchmarkState('stress'), clock = new FixedClock();
    clock.advance(0, () => {});
    for (let frame = 1; frame <= fps * 12; frame++) clock.advance(frame * 1000 / fps, dt => step(s, benchmarkInput(s), dt));
    assert.equal(clock.totalSteps, 720);
    assert.equal(clock.totalDroppedMs, 0);
    assert.equal(s.phase, 'arena');
    assert.equal(s.enemies.length, 6);
    return s;
  };
  assert.deepEqual(run(30), run(60));
});

test('catch-up is bounded, dropped time is reported, and resume resets the elapsed gap', () => {
  const clock = new FixedClock({ hz: 60, maxSteps: 5 }); let ticks = 0;
  clock.advance(0, () => ticks++);
  const late = clock.advance(5000, () => ticks++);
  assert.equal(late.steps, 5);
  assert.equal(ticks, 5);
  assert.ok(late.droppedMs > 4900);
  assert.ok(late.alpha >= 0 && late.alpha < 1);
  clock.reset(100000);
  const resumed = clock.advance(100000 + 1000 / 60, () => ticks++);
  assert.equal(resumed.steps, 1);
  assert.equal(resumed.droppedMs, 0);
  assert.throws(() => clock.advance(NaN, () => {}), /timestamp/);
});

test('additional IDs for existing mechanics work without fixed roster or encounter slots', () => {
  const content = structuredClone(DEFAULT_CONTENT);
  while (content.heroes.length < 9) content.heroes.push({ ...content.heroes[0], id: 'extra-hero-' + content.heroes.length });
  while (content.encounters.length < 7) content.encounters.push({ ...content.encounters[0], id: 'extra-place-' + content.encounters.length });
  content.weapons.push({ ...content.weapons[1], id: 'extra-staff', name: 'Дополнительный тестовый посох' });
  const s = createState(content);
  assert.equal(command(s, { type: 'swap', id: 'extra-hero-8' }), true);
  assert.equal(command(s, { type: 'equip', id: 'extra-staff' }), true);
  const e = content.encounters[6];
  s.player.x = e.x; s.player.y = e.y;
  assert.equal(command(s, { type: 'scout', id: e.id }), true);
  assert.equal(command(s, { type: 'enter' }), true);
  assert.equal(s.enemies[0].id, 'boss:' + e.id);
  assert.equal(s.player.heroId, 'extra-hero-8');
  assert.equal(s.player.weaponId, 'extra-staff');
  const bad = structuredClone(content); bad.heroes.push({ ...bad.heroes[0] });
  assert.throws(() => createState(bad), /unique/);
});
