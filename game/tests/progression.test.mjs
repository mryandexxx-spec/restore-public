import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTENT, SCOUT_APPROACH_MARGIN, validateContent, getWorldZone, canStand } from '../test-build/content.js';
import { DEMO_LEDGER, ProgressionError, initialSave, applyAction, validateSave, toProgressView, getUpgradeQuote, elapsedSince, resetWindow } from '../test-build/progression.js';

const code = expected => error => error instanceof ProgressionError && error.code === expected;
const checkpoint = (save, x = 420, y = 380) => ({ ...structuredClone(save.checkpoint), point: { x, y } });
function finish(save, encounterId = 'crossing', outcome = 'victory') {
  const point = encounterId === 'crossing' ? checkpoint(save) : checkpoint(save, 820, 410);
  const entered = applyAction(save, { type: 'begin-encounter', sessionId: 'session-' + encounterId, encounterId, checkpoint: point }).save;
  return applyAction(entered, { type: 'finish-encounter', sessionId: entered.session.id, outcome }).save;
}
function expandedContent() {
  const content = structuredClone(DEFAULT_CONTENT); content.configVersion += 1;
  content.epics.push({ id: 'synthetic-epic', name: 'Synthetic epic' });
  content.regions.push({ ...structuredClone(content.regions[0]), id: 'synthetic-region', epicId: 'synthetic-epic', gates: [] });
  content.heroes.push({ ...structuredClone(content.heroes[0]), id: 'synthetic-hero', epicId: 'synthetic-epic' });
  content.weapons.push({ ...structuredClone(content.weapons[0]), id: 'synthetic-blade' });
  content.restorations.push({ ...structuredClone(content.restorations[1]), id: 'synthetic-forge', regionId: 'synthetic-region' });
  content.rewards.push({ id: 'synthetic-reward', resources: { supplies: 2 } });
  content.encounters.push({ ...structuredClone(content.encounters[1]), id: 'synthetic-encounter', regionId: 'synthetic-region', rewardId: 'synthetic-reward', restorationId: 'synthetic-forge' });
  return content;
}

test('victory opens real world collision and a resource-spending workshop; the next upgrade changes the owned instance', () => {
  const fresh = initialSave(DEFAULT_CONTENT, DEMO_LEDGER, 1000), before = structuredClone(fresh);
  const blocked = getWorldZone(DEFAULT_CONTENT, fresh.checkpoint.regionId, fresh.restoredIds);
  assert.equal(canStand({ x: 555, y: 380 }, 18, blocked.walls, blocked.bounds), false);
  assert.throws(() => applyAction(fresh, { type: 'upgrade-item', itemId: 'starter-vanguard' }), code('equipment'));
  let save = finish(fresh);
  assert.deepEqual(fresh, before, 'pure progression must not mutate the last committed snapshot');
  const opened = getWorldZone(DEFAULT_CONTENT, save.checkpoint.regionId, save.restoredIds);
  assert.equal(canStand({ x: 555, y: 380 }, 18, opened.walls, opened.bounds), true);
  assert.equal(save.balances.supplies, 8);
  assert.throws(() => applyAction(save, { type: 'upgrade-item', itemId: 'starter-vanguard' }), code('equipment'));
  save = finish(save, 'workshop');
  const quote = getUpgradeQuote(save, 'starter-vanguard');
  assert.deepEqual(quote, { resourceId: 'supplies', amount: 3, nextLevel: 2, available: true });
  const upgraded = applyAction(save, { type: 'upgrade-item', itemId: 'starter-vanguard' }).save;
  assert.equal(upgraded.balances.supplies, 17); assert.equal(upgraded.items['starter-vanguard'].level, 2);
  assert.equal(upgraded.equipment.vanguard, 'starter-vanguard'); assert.equal(save.items['starter-vanguard'].level, 1);
});

test('defeat, retreat and technical interruption preserve progress without granting; later real victory remains possible', () => {
  let save = initialSave();
  for (const outcome of ['defeat', 'retreat', 'interrupted']) {
    save = finish(save, 'crossing', outcome);
    assert.equal(save.balances.supplies, 0); assert.deepEqual(save.rewardedIds, []); assert.deepEqual(save.restoredIds, []); assert.equal(save.session, null);
  }
  save = finish(save); const after = structuredClone(save); save = finish(save);
  assert.deepEqual(save.balances, after.balances); assert.deepEqual(save.rewardedIds, ['first-crossing']); assert.deepEqual(save.restoredIds, ['old-bridge']);
});

test('durable entry uses the same accepted scout distance and rejects the adjacent outside point', () => {
  const save = initialSave(), encounter = DEFAULT_CONTENT.encounters[0], boundary = encounter.x - encounter.radius - SCOUT_APPROACH_MARGIN;
  const action = { type: 'begin-encounter', sessionId: 'boundary', encounterId: encounter.id, checkpoint: checkpoint(save, boundary, encounter.y) };
  assert.equal(applyAction(save, action).save.session.encounterId, encounter.id);
  assert.throws(() => applyAction(save, { ...action, checkpoint: checkpoint(save, boundary - 0.01, encounter.y) }), code('session'));
});

test('collection has separate owned instances, compatibility, combat locks and durable transfer without duplication', () => {
  let save = initialSave();
  assert.notEqual(save.equipment.vanguard, save.equipment.warden);
  assert.equal(save.items[save.equipment.vanguard].definitionId, save.items[save.equipment.warden].definitionId);
  assert.throws(() => applyAction(save, { type: 'equip', heroId: 'ranger', itemId: 'spare-blade' }), code('equipment'));
  assert.throws(() => applyAction(save, { type: 'equip', heroId: 'vanguard', itemId: 'unowned-item' }), code('equipment'));
  assert.throws(() => applyAction(save, { type: 'equip', heroId: 'vanguard', itemId: save.equipment.warden }), code('equipment'));
  assert.throws(() => applyAction(save, { type: 'equip', heroId: 'vanguard', itemId: null }), code('equipment'));
  save = applyAction(save, { type: 'equip', heroId: 'warden', itemId: 'spare-blade' }).save;
  save = applyAction(save, { type: 'equip', heroId: 'vanguard', itemId: 'starter-warden' }).save;
  assert.equal(new Set(Object.values(save.equipment)).size, Object.keys(save.equipment).length);
  save = applyAction(save, { type: 'begin-encounter', sessionId: 'locked', encounterId: 'crossing', checkpoint: checkpoint(save) }).save;
  for (const action of [{ type: 'equip', heroId: 'vanguard', itemId: 'spare-staff' }, { type: 'upgrade-item', itemId: 'starter-warden' }, { type: 'squad', squadIds: ['vanguard'], activeHeroId: 'vanguard' }, { type: 'checkpoint', checkpoint: checkpoint(save) }]) assert.throws(() => applyAction(save, action), code('busy'));
  save = applyAction(save, { type: 'finish-encounter', sessionId: 'locked', outcome: 'retreat' }).save;
  save = applyAction(save, { type: 'equip', heroId: 'vanguard', itemId: 'spare-staff' }).save;
  assert.equal(toProgressView(save).items[toProgressView(save).equipment.vanguard].definitionId, 'staff');
});

test('ordinary checkpoint cannot import rewards, temporary combat progress or expedition balances', () => {
  const fresh = initialSave();
  const proposed = { ...checkpoint(fresh), restoredIds: ['old-bridge'], balances: { supplies: 900 }, expedition: { temporaryResources: { supplies: 900 } } };
  const result = applyAction(fresh, { type: 'checkpoint', checkpoint: proposed }).save;
  assert.equal(result.balances.supplies, 0); assert.deepEqual(result.restoredIds, []); assert.deepEqual(result.rewardedIds, []); assert.equal(result.expedition, null);
  assert.equal(result.checkpoint.balances, undefined); assert.equal(result.checkpoint.expedition, undefined);
  const altered = structuredClone(fresh); altered.expedition = { id: 'future-run', formatId: 'future-mode', stage: 1, temporaryResources: { supplies: 900 }, temporaryEffects: [] };
  assert.throws(() => validateSave(altered), code('content-mismatch'));
  assert.throws(() => applyAction(fresh, { type: 'finish-encounter', sessionId: 'none', outcome: 'victory' }), code('session'));
});

test('compatible content and resource additions preserve old collection and values without free new-game grants', () => {
  const save = finish(initialSave()), content = expandedContent(); validateContent(content);
  const config = structuredClone(DEMO_LEDGER); config.version = 2; config.resources.push({ id: 'synthetic-resource', initialAmount: 99, introducedVersion: 2 });
  validateSave(save, content, config);
  const extended = applyAction(save, { type: 'settings', settings: { fps: 30, sound: false } }, content, config).save;
  assert.deepEqual(extended.heroes, save.heroes); assert.deepEqual(extended.items, save.items); assert.deepEqual(extended.rewardedIds, save.rewardedIds);
  assert.equal(extended.balances.supplies, 8); assert.equal(extended.balances['synthetic-resource'], 0); assert.equal(extended.contentVersion, content.configVersion); assert.equal(extended.configVersion, 2);
  assert.equal(extended.heroes['synthetic-hero'], undefined, 'new definitions are not automatic entitlements');
  const newRun = initialSave(content, config, 1000);
  assert.equal(newRun.heroes['synthetic-hero'], undefined, 'new-game ownership uses explicit starter data, not the whole catalogue');
  assert.equal(Object.values(newRun.items).some(item => item.definitionId === 'synthetic-blade'), false);
  const removed = structuredClone(content); removed.heroes = removed.heroes.filter(hero => hero.id !== 'vanguard');
  assert.throws(() => validateSave(save, removed, config), code('content-mismatch'));
  assert.equal(save.balances['synthetic-resource'], undefined, 'read validation never mutates the old record');
});

test('integer arithmetic rejects overflow, negative or fractional amounts without partially changing progress', () => {
  let save = initialSave(); save.balances.supplies = Number.MAX_SAFE_INTEGER;
  const entered = applyAction(save, { type: 'begin-encounter', sessionId: 'overflow', encounterId: 'crossing', checkpoint: checkpoint(save) }).save;
  const previous = structuredClone(entered);
  assert.throws(() => applyAction(entered, { type: 'finish-encounter', sessionId: 'overflow', outcome: 'victory' }), code('balance'));
  assert.deepEqual(entered, previous);
  for (const amount of [-1, 0, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => applyAction(save, { type: 'reserve', reservationId: 'bad', resourceId: 'supplies', amount }), code('invalid'));
});

test('independent pity and target IDs survive unrelated actions and local time cannot issue offline income', () => {
  const save = initialSave(DEFAULT_CONTENT, DEMO_LEDGER, 1000);
  save.counters = { pity: { 'hero-chest-a': 12, 'weapon-chest-a': 3 }, target: { 'hero-target-a': { targetId: 'vanguard', count: 7 }, 'weapon-target-a': { targetId: 'blade', count: 2 } } };
  const result = applyAction(save, { type: 'settings', settings: { fps: 30, sound: false } }).save;
  assert.deepEqual(result.counters, save.counters); assert.equal(result.balances.supplies, 0);
  assert.deepEqual(elapsedSince(1000, 500), { rawMs: -500, elapsedMs: 0, reason: 'clock-backward' });
  assert.equal(elapsedSince(1000, 100_000_000).reason, 'clamped'); assert.equal(elapsedSince(1000, 100_000_000).elapsedMs, 86_400_000);
  assert.equal(resetWindow(1000, 1000), 1); assert.equal(resetWindow(999, 1000), 0);
  assert.throws(() => resetWindow(1000, 0), code('invalid')); assert.equal(result.balances.supplies, 0);
});
