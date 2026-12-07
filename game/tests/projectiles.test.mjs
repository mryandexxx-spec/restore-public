import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTENT, validateContent } from '../test-build/content.js';
import { initialSave, applyAction, toProgressView, validateSave } from '../test-build/progression.js';
import { createState, command, step } from '../test-build/core.js';
import { segmentCircle, segmentRect, shotPattern } from '../test-build/projectiles.js';
import { directFrame } from '../test-build/direct-art.js';
import { FixedClock } from '../test-build/clock.js';
const idle = { x: 0, y: 0 };
const ticks = (s, n, input = idle) => { for (let i = 0; i < n; i++) step(s, input); };
function fixture(weapon = 'bow', range = 190) {
  const c = structuredClone(DEFAULT_CONTENT); c.enemies[0].speed = .00001; c.enemies[0].maxHp = 10000;
  let save = applyAction(initialSave(c), { type: 'receive-combat-kit' }, c).save;
  save = applyAction(save, { type: 'equip', heroId: 'vanguard', itemId: weapon === 'staff' ? 'spare-staff' : 'probe-' + weapon }, c).save;
  const p = toProgressView(save); p.point = { x: 400, y: 380 };
  const s = createState(c, p); assert.equal(command(s, { type: 'scout', id: 'crossing' }), true); assert.equal(command(s, { type: 'enter' }), true);
  s.player.x = s.enemies[0].x - range; s.enemies[0].attackCooldown = 999;
  return s;
}
test('new equipment is an explicit idempotent grant; old saves, upgrades, ownership and costumes survive', () => {
  const old = initialSave(); old.balances.supplies = 17; old.items['starter-vanguard'].level = 3;
  const before = structuredClone(old), first = applyAction(old, { type: 'receive-combat-kit' }).save;
  assert.deepEqual(old, before); assert.deepEqual(first.equipment, before.equipment); assert.equal(first.balances.supplies, 17); assert.equal(first.items['starter-vanguard'].level, 3);
  const second = applyAction(first, { type: 'receive-combat-kit' }); assert.equal(second.outcome, 'combat-kit-already-owned'); assert.deepEqual(second.save, first);
  const red = applyAction(first, { type: 'costume', heroId: 'vanguard', costume: 'scarlet' }).save; validateSave(JSON.parse(JSON.stringify(red)));
  assert.equal(toProgressView(red).costumes.vanguard, 'scarlet');
  const visual = applyAction(red, { type: 'settings', settings: { ...red.settings, directClips: true } }).save;
  validateSave(JSON.parse(JSON.stringify(visual))); assert.equal(visual.settings.directClips, true);
  assert.throws(() => applyAction(red, { type: 'settings', settings: { ...red.settings, directClips: 'yes' } }), /preferences/);
  assert.throws(() => applyAction(red, { type: 'costume', heroId: 'warden', costume: 'scarlet' }), /unavailable/);
  first.items['probe-bow'].definitionId = 'blade'; assert.throws(() => applyAction(first, { type: 'receive-combat-kit' }), /occupied/);
  const busy = initialSave(); busy.checkpoint.point = { x: 400, y: 380 };
  const active = applyAction(busy, { type: 'begin-encounter', sessionId: 'kit-session', encounterId: 'crossing', checkpoint: busy.checkpoint }).save;
  assert.throws(() => applyAction(active, { type: 'receive-combat-kit' }), /returning from combat/);
  assert.throws(() => applyAction(active, { type: 'costume', heroId: 'vanguard', costume: 'scarlet' }), /returning from combat/);
});
test('swept collision chooses exact segment contact, including rounded wall corners and start overlap', () => {
  assert.equal(segmentCircle({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 500, y: 0 }, 5), .495);
  assert.equal(segmentCircle({ x: 0, y: 10 }, { x: 1000, y: 10 }, { x: 500, y: 0 }, 5), null);
  assert.equal(segmentCircle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, 5), 0);
  const wall = { x: 50, y: 50, width: 10, height: 10 };
  assert.equal(segmentRect({ x: 0, y: 55 }, { x: 100, y: 55 }, wall, 2), .48);
  assert.equal(segmentRect({ x: 47, y: 48 }, { x: 48, y: 48 }, wall, 2), null, 'Expanded-box corner must not make a false collision');
});
test('release follows windup, then only a real flight contact deals damage', () => {
  const s = fixture(); const hp = s.enemies[0].hp; step(s, idle); s.heroCombat.vanguard.cooldowns.auto = 999;
  ticks(s, 17); assert.equal(s.projectiles.length, 0); assert.equal(s.enemies[0].hp, hp);
  ticks(s, 1); assert.equal(s.projectiles.length, 1); assert.equal(s.enemies[0].hp, hp);
  ticks(s, 30); assert.equal(hp - s.enemies[0].hp, 12); assert.equal(s.projectiles.length, 0);
});
test('acquisition radius is weapon data and manual priority cannot shoot through walls', () => {
  const short = fixture('bow', 450), long = fixture('composite-bow', 450); step(short, idle); step(long, idle);
  assert.equal(short.pendingHits.length, 0); assert.equal(long.pendingHits.length, 1);
  const blocked = fixture(); blocked.content.arenas[0].zone.walls = [{ x: 690, y: 340, width: 2, height: 80 }];
  assert.equal(command(blocked, { type: 'target', id: blocked.enemies[0].id }), true); step(blocked, idle); assert.equal(blocked.targetId, null); assert.equal(blocked.pendingHits.length, 0);
  step(blocked, { ...idle, ability1: true, aim: { x: 1, y: 0 } }); ticks(blocked, 60);
  assert.equal(blocked.enemies[0].hp, blocked.enemies[0].maxHp); assert.equal(blocked.projectiles.length, 0);
});
test('double, fan and full-gesture burst share one aggregate damage budget', () => {
  for (const [weapon, which, count] of [['bow', 'ability1', 2], ['bow', 'ultimate', 3], ['composite-bow', 'ultimate', 3]]) {
    const s = fixture(weapon, 110); s.heroCombat.vanguard.cooldowns.auto = 999; s.heroCombat.vanguard.ultimate = 100;
    step(s, { ...idle, [which]: true }); const expected = s.content.heroes[0].skills[which].damage;
    let released = 0; const seen = new Set();
    for (let i = 0; i < 125; i++) { for (const p of [...s.projectiles,...s.effects.filter(e=>e.projectile).map(e=>e.projectile.shot)]) if (!seen.has(p.id)) { seen.add(p.id); released += p.damage; } step(s, idle); }
    assert.equal(seen.size, count); assert.equal(released, expected); assert.ok(s.enemies[0].maxHp - s.enemies[0].hp <= expected);
  }
  assert.equal(shotPattern({ x: 1, y: 0 }, 5, 'parallel').length, 5);
  assert.equal(shotPattern({ x: 1, y: 0 }, 7, 'fan').length, 7);
  assert.throws(() => shotPattern({ x: 0, y: 0 }, 3, 'fan'), /Invalid/);
});
test('moving out of the ray misses; the first obstacle or living actor intercepts', () => {
  const moving = fixture(); step(moving, idle); moving.heroCombat.vanguard.cooldowns.auto = 999; ticks(moving, 18);
  moving.enemies[0].y += 90; ticks(moving, 80); assert.equal(moving.enemies[0].hp, 10000); assert.equal(moving.projectiles.length, 0);
  const intercept = fixture(); step(intercept, idle); intercept.heroCombat.vanguard.cooldowns.auto = 999; ticks(intercept, 18);
  const other = structuredClone(intercept.enemies[0]); other.id = 'near-interceptor'; other.x -= 80; intercept.enemies.push(other);
  ticks(intercept, 30); assert.equal(other.hp, 9988); assert.equal(intercept.enemies[0].hp, 10000);
});
test('type, damage and owner snapshot survive swapping after release; charge belongs to original hero', () => {
  const s = fixture('fire-staff'); step(s, idle); s.heroCombat.vanguard.cooldowns.auto = 999;
  const def = s.content.weapons.find(w => w.id === 'fire-staff'); def.projectile.visual = 'ice'; def.projectile.speed = 999; def.damage = 999;
  ticks(s, 15); assert.equal(s.projectiles[0].spec.visual, 'fire'); assert.equal(s.projectiles[0].spec.speed, 270); assert.equal(s.projectiles[0].damage, 10);
  assert.equal(command(s, { type: 'swap', id: 'ranger' }), true); s.heroCombat.ranger.cooldowns.auto = 999;
  ticks(s, 45); assert.equal(s.enemies[0].maxHp - s.enemies[0].hp, 10); assert.equal(s.heroCombat.vanguard.ultimate, s.content.combat.ultimateGainPerHit); assert.equal(s.heroCombat.ranger.ultimate, 0);
});
test('dodge, hit and swap cancel unreleased gestures; released shots survive; retreat clears flights', () => {
  for (const cancel of ['dodge', 'swap', 'hit']) {
    const s = fixture(); step(s, idle); s.heroCombat.vanguard.cooldowns.auto = 999;
    if (cancel === 'swap') { command(s, { type: 'swap', id: 'ranger' }); s.heroCombat.ranger.cooldowns.auto = 999; }
    else if (cancel === 'dodge') step(s, { ...idle, dodge: true });
    else { s.enemies[0].telegraph = { x: s.player.x, y: s.player.y, radius: 30, remaining: .001, duration: .1 }; step(s, idle); }
    ticks(s, 18); assert.equal(s.projectiles.length, 0); assert.equal(s.enemies[0].hp, 10000);
  }
  const live = fixture(); step(live, idle); live.heroCombat.vanguard.cooldowns.auto = 999; ticks(live, 18); step(live, { ...idle, dodge: true }); assert.ok(live.projectiles.length);
  command(live, { type: 'retreat' }); assert.deepEqual(live.projectiles, []); assert.deepEqual(live.pendingHits, []);
  const burst = fixture('composite-bow', 250); burst.heroCombat.vanguard.ultimate = 100; burst.heroCombat.vanguard.cooldowns.auto = 999;
  step(burst, { ...idle, ultimate: true }); ticks(burst, 20); assert.equal(burst.projectiles.length, 1);
  step(burst, { ...idle, dodge: true }); assert.equal(burst.pendingHits.length, 0); ticks(burst, 100); assert.equal(burst.events.filter(e => e.type === 'release').length, 1);
});
test('clip frame four and every burst cycle match the actual release boundary', () => {
  for (const windup of [.25, .3, .32]) {
    assert.equal(directFrame(0, windup, windup * 2), 0); assert.equal(directFrame(windup - .0001, windup, windup * 2), 3);
    assert.equal(directFrame(windup, windup, windup * 2), 4); assert.equal(directFrame(windup * 3, windup, windup * 2), 4);
  }
  const c = structuredClone(DEFAULT_CONTENT); c.weapons[1].projectile.speed = NaN; assert.throws(() => validateContent(c), /projectile/);
});
test('30Hz and 60Hz rendering produce identical flights and a stopped clock cannot spend range', () => {
  const run = fps => { const s = fixture('composite-bow', 250), clock = new FixedClock(); s.heroCombat.vanguard.ultimate = 100;
    clock.advance(0, () => {});
    for(let i=1;i<=fps*2;i++)clock.advance(i*1000/fps,()=>step(s,{...idle,ultimate:s.tick===0}));
    const frozen=structuredClone(s); clock.reset(100000); clock.advance(100000,()=>step(s,idle)); assert.deepEqual(s,frozen); return s;
  };
  assert.deepEqual(run(30),run(60));
});

test('manual priority stays selected across the increased offensive skill reach',()=>{
  const s=fixture('staff',420);
  assert.equal(command(s,{type:'target',id:s.enemies[0].id}),true);
  step(s,idle);assert.equal(s.targetId,s.enemies[0].id);
  assert.equal(s.pendingHits.length,0,'The distant target must not extend auto range');
  s.heroCombat.vanguard.ultimate=100;step(s,{...idle,ultimate:true});ticks(s,120);
  assert.ok(s.enemies[0].hp<s.enemies[0].maxHp,'The ranged ultimate must reach the selected target');
});

test('incoming real damage interrupts an unreleased ranged skill',()=>{
  const s=fixture('staff',110);s.heroCombat.vanguard.cooldowns.auto=999;
  s.enemies[0].telegraph={x:s.player.x,y:s.player.y,radius:82,remaining:.1,duration:.85};
  const hp=s.player.hp;step(s,{...idle,ability1:true});assert.ok(s.pendingHits.length>0);
  ticks(s,20);assert.ok(s.player.hp<hp);assert.equal(s.pendingHits.length,0);
  assert.equal(s.projectiles.length,0);assert.ok(!s.events.some(e=>e.type==='release'));
});
