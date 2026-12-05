import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { IDBObjectStore } from 'fake-indexeddb';
import { openDB, deleteDB } from 'idb';
import { createState, command, DEFAULT_CONTENT } from '../test-build/core.js';
import {
  openPersistence, checkpointFromState, stateFromSave, applySaveProgress, elapsedSince,
  FIXTURE_LEDGER, DATABASE_VERSION, PersistenceError
} from '../test-build/persistence.js';
import { createMockCommerce } from '../test-build/mock-commerce.js';

let serial = 0;
const unique = () => 'persistence-test-' + ++serial;
const errorCode = code => error => error instanceof PersistenceError && error.code === code;
const testResources = new WeakMap();
function resources(t) {
  let owned = testResources.get(t);
  if (!owned) {
    owned = { handles: new Set(), names: new Set() };
    testResources.set(t, owned);
    t.after(async () => {
      // Close every connection before any deletion, independent of hook order
      // and even when an earlier assertion throws before an explicit close.
      for (const handle of owned.handles) handle.close();
      for (const name of owned.names) await deleteDB(name);
    });
  }
  return owned;
}
function track(t, handle) { resources(t).handles.add(handle); return handle; }
function databaseName(t) { const name = unique(); resources(t).names.add(name); return name; }
async function fixture(t, options = {}) {
  const name = databaseName(t), stores = [];
  const connect = async extra => {
    const store = track(t, await openPersistence({ buildId: 'build-a', dbName: name, ...options, ...extra }));
    stores.push(store); return store;
  };
  const store = await connect(), save = await store.load(1000);
  return { name, stores, store, save, connect };
}
const op = (id, save, action) => ({ id, expectedRevision: save.revision, action });
const balance = save => save.balances['test-credits'];
async function seed(t, value, { version = 2, control = { activeBuildId: 'build-a', barrier: null } } = {}) {
  const name = databaseName(t), db = track(t, await openDB(name, version, { upgrade(db) {
    db.createObjectStore('state');
    if (version >= 2) { db.createObjectStore('receipts'); db.createObjectStore('control'); }
  }}));
  await db.put('state', value, 'current');
  if (version >= 2 && control !== undefined) await db.put('control', control, 'current');
  db.close();
  return name;
}

test('checkpoint and settings survive reopening; arena persistence resumes at the exact safe world point', async t => {
  const f = await fixture(t), state = stateFromSave(f.save);
  state.player.x = 810; state.player.y = 380;
  command(state, { type: 'equip', id: 'staff' });
  command(state, { type: 'scout', id: 'crossing' }); command(state, { type: 'enter' });
  state.player.x = 333; state.player.y = 444; state.player.hp = 7; state.cooldowns.ability1 = 3;
  const point = checkpointFromState(state);
  assert.deepEqual(point.point, { x: 810, y: 380 });
  let result = await f.store.execute(op('entry', f.save, { type: 'checkpoint', checkpoint: point }), 2000);
  result = await f.store.execute(op('preferences', result.save, { type: 'settings', settings: { fps: 30, sound: false } }), 2100);
  f.store.close();
  const reopened = await f.connect(), loaded = await reopened.load(3000), restored = stateFromSave(loaded);
  assert.equal(loaded.revision, 2); assert.deepEqual(loaded.settings, { fps: 30, sound: false });
  assert.equal(restored.phase, 'world'); assert.deepEqual({ x: restored.player.x, y: restored.player.y }, point.point);
  assert.equal(restored.selectedWeaponId, 'staff'); assert.equal(restored.player.hp, restored.player.maxHp);
  assert.equal(restored.cooldowns.ability1, 0); assert.equal(restored.tick, 0); assert.equal(restored.enemies.length, 0);
});

test('first-clear reward, restoration and operation receipt commit once and survive reload/replay', async t => {
  const f = await fixture(t);
  const action = { type: 'victory', encounterId: 'crossing', checkpoint: f.save.checkpoint };
  const first = await f.store.execute(op('first-victory', f.save, action), 2000);
  assert.equal(first.receipt.outcome, 'first-clear'); assert.equal(first.duplicate, false);
  assert.equal(first.save.rewardCount, 1); assert.equal(balance(first.save), 25);
  f.store.close(); const other = await f.connect(), loaded = await other.load(4000);
  const replay = await other.execute(op('replay-victory', loaded, action), 5000);
  assert.equal(replay.receipt.outcome, 'already-claimed');
  assert.equal(replay.save.rewardCount, 1); assert.equal(balance(replay.save), 25);
  assert.deepEqual(replay.save.restoredIds, ['crossing']); assert.deepEqual(replay.save.rewardedIds, ['crossing']);
  const duplicate = await other.execute(op('first-victory', f.save, action), 6000);
  assert.equal(duplicate.duplicate, true); assert.equal(duplicate.receipt.revision, 1);
  assert.equal(duplicate.save.revision, replay.save.revision); // Never return an obsolete save to the UI.
  await assert.rejects(other.execute(op('first-victory', replay.save, { ...action, encounterId: 'grove' })), errorCode('mismatch'));
});

test('checkpoint cannot import uncommitted domain rewards', async t => {
  const f = await fixture(t), state = createState();
  state.restoredIds = ['crossing']; state.rewardedIds = ['crossing']; state.rewardCount = 99;
  const result = await f.store.execute(op('move', f.save, { type: 'checkpoint', checkpoint: checkpointFromState(state) }));
  assert.equal(result.save.rewardCount, 0); assert.equal(balance(result.save), 20);
  applySaveProgress(state, result.save);
  assert.deepEqual(state.restoredIds, []); assert.equal(state.rewardCount, 0);
});

test('two connections serialize commits and reject a stale revision without losing the winner', async t => {
  const f = await fixture(t), other = await f.connect();
  const commands = [
    op('tab-a', f.save, { type: 'reserve', reservationId: 'reservation-a', resourceId: 'test-credits', amount: 3 }),
    op('tab-b', f.save, { type: 'reserve', reservationId: 'reservation-b', resourceId: 'test-credits', amount: 4 })
  ];
  const results = await Promise.allSettled([f.store.execute(commands[0]), other.execute(commands[1])]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const failed = results.findIndex(result => result.status === 'rejected');
  assert.equal(results[failed].reason.code, 'conflict');
  const current = await other.load();
  assert.equal(current.revision, 1); assert.equal(Object.keys(current.reservations).length, 1);
  const retry = await other.execute({ ...commands[failed], expectedRevision: current.revision });
  assert.equal(retry.save.revision, 2); assert.equal(balance(retry.save), 13);
});

test('simultaneous retry of one operation creates one receipt and one debit', async t => {
  const f = await fixture(t), other = await f.connect();
  const operation = op('same-command', f.save, { type: 'reserve', reservationId: 'same-reservation', resourceId: 'test-credits', amount: 6 });
  const results = await Promise.all([f.store.execute(operation), other.execute(operation)]);
  assert.deepEqual(results.map(result => result.duplicate).sort(), [false, true]);
  const current = await other.load(); assert.equal(current.revision, 1); assert.equal(balance(current), 14);
});

test('reservation debit, commit and refund are mutually exclusive, durable and idempotent', async t => {
  const f = await fixture(t); let save = f.save;
  let result = await f.store.execute(op('reserve-a', save, { type: 'reserve', reservationId: 'a', resourceId: 'test-credits', amount: 3 }));
  save = result.save; assert.equal(balance(save), 17);
  result = await f.store.execute(op('commit-a', save, { type: 'settle', reservationId: 'a', outcome: 'commit' }));
  save = result.save; assert.equal(balance(save), 17); assert.equal(save.reservations.a.status, 'committed');
  result = await f.store.execute(op('commit-a-again', save, { type: 'settle', reservationId: 'a', outcome: 'commit' }));
  save = result.save; assert.equal(balance(save), 17);
  await assert.rejects(f.store.execute(op('refund-a', save, { type: 'settle', reservationId: 'a', outcome: 'refund' })), errorCode('reservation'));
  result = await f.store.execute(op('reserve-b', save, { type: 'reserve', reservationId: 'b', resourceId: 'test-credits', amount: 5 }));
  save = result.save; assert.equal(balance(save), 12);
  f.store.close(); const reopened = await f.connect(); save = await reopened.load();
  result = await reopened.execute(op('refund-b', save, { type: 'settle', reservationId: 'b', outcome: 'refund' }));
  save = result.save; assert.equal(balance(save), 17); assert.equal(save.reservations.b.status, 'refunded');
  result = await reopened.execute(op('refund-b-retry', save, { type: 'settle', reservationId: 'b', outcome: 'refund' }));
  save = result.save; assert.equal(balance(save), 17);
  await assert.rejects(reopened.execute(op('reserve-b-mismatch', save, { type: 'reserve', reservationId: 'b', resourceId: 'test-credits', amount: 4 })), errorCode('mismatch'));
  await assert.rejects(reopened.execute(op('too-expensive', save, { type: 'reserve', reservationId: 'c', resourceId: 'test-credits', amount: 18 })), errorCode('balance'));
  await assert.rejects(reopened.execute(op('negative', save, { type: 'reserve', reservationId: 'c', resourceId: 'test-credits', amount: -1 })), errorCode('invalid'));
  assert.deepEqual(await reopened.load(), save);
});

test('canonical payload tolerates object key order but detects changed intent', async t => {
  const f = await fixture(t);
  const a = { type: 'reserve', reservationId: 'toString', resourceId: 'test-credits', amount: 3 };
  await f.store.execute(op('canonical', f.save, a));
  const b = { amount: 3, resourceId: 'test-credits', reservationId: 'toString', type: 'reserve' };
  const repeated = await f.store.execute(op('canonical', f.save, b));
  assert.equal(repeated.duplicate, true); assert.equal(balance(repeated.save), 17);
  await assert.rejects(f.store.execute(op('canonical', f.save, { ...b, amount: 4 })), errorCode('mismatch'));
});

for (const injected of ['QuotaExceededError', 'AbortError']) {
  test(injected + ' after the state request rolls back both state and receipt; same retry can then commit', async t => {
    const f = await fixture(t), original = IDBObjectStore.prototype.add;
    const operation = op('interrupted', f.save, { type: 'victory', encounterId: 'crossing', checkpoint: f.save.checkpoint });
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'receipts') {
        if (injected === 'AbortError') this.transaction.abort();
        throw new DOMException('Injected storage failure', injected);
      }
      return original.apply(this, args);
    };
    try {
      await assert.rejects(f.store.execute(operation), error => errorCode('storage')(error) && error.cause?.name === injected);
    } finally { IDBObjectStore.prototype.add = original; }
    assert.deepEqual(await f.store.load(), f.save);
    const raw = track(t, await openDB(f.name)); assert.equal(await raw.count('receipts'), 0); raw.close();
    const retry = await f.store.execute(operation);
    assert.equal(retry.duplicate, false); assert.equal(retry.save.rewardCount, 1); assert.equal(balance(retry.save), 25);
  });
}

test('schema 1 migration preserves progression, balance and settings without reissuing a first-clear', async t => {
  const state = createState(); command(state, { type: 'equip', id: 'staff' });
  const legacy = { schema: 1, configId: 'fixture-v1', revision: 7, savedAt: 1234, checkpoint: checkpointFromState(state),
    restoredIds: ['crossing'], rewardedIds: ['crossing'], balance: 31, settings: { fps: 30, sound: false } };
  const name = await seed(t, legacy, { version: 1 });
  const store = track(t, await openPersistence({ buildId: 'build-a', dbName: name }));
  const migrated = await store.load(5000);
  assert.equal(migrated.schema, 2); assert.equal(migrated.revision, 8); assert.equal(migrated.savedAt, 1234);
  assert.equal(balance(migrated), 31); assert.equal(migrated.rewardCount, 1); assert.equal(migrated.settings.fps, 30);
  const replay = await store.execute(op('old-victory', migrated, { type: 'victory', encounterId: 'crossing', checkpoint: migrated.checkpoint }));
  assert.equal(balance(replay.save), 31); assert.equal(replay.receipt.outcome, 'already-claimed');
  const raw = track(t, await openDB(name)); assert.equal(raw.version, DATABASE_VERSION); assert.equal((await raw.get('state', 'current')).schema, 2); raw.close();
});

test('corrupt and future-schema records remain untouched instead of silently resetting', async t => {
  const good = (await fixture(t)).save;
  for (const [value, code] of [[{ ...good, balances: { 'test-credits': -1 } }, 'corrupt'], [{ ...good, schema: 99 }, 'future-schema']]) {
    const name = await seed(t, value), store = track(t, await openPersistence({ buildId: 'build-a', dbName: name }));
    await assert.rejects(store.load(), errorCode(code)); store.close();
    const raw = track(t, await openDB(name)); assert.deepEqual(await raw.get('state', 'current'), value); raw.close();
  }
});

test('a missing state with an existing journal and a newer database version are not recreated', async t => {
  const f = await fixture(t), raw = track(t, await openDB(f.name));
  await raw.delete('state', 'current'); raw.close();
  await assert.rejects(f.store.load(), errorCode('corrupt'));
  const name = databaseName(t), future = track(t, await openDB(name, DATABASE_VERSION + 1));
  future.close();
  await assert.rejects(openPersistence({ buildId: 'build-a', dbName: name }).then(store => track(t, store)), errorCode('future-schema'));
});

test('unknown content or config IDs fail explicitly; additional definitions preserve existing saves', async t => {
  const f = await fixture(t); f.store.close();
  const expanded = structuredClone(DEFAULT_CONTENT);
  while (expanded.heroes.length < 9) expanded.heroes.push({ ...expanded.heroes[0], id: 'hero-' + expanded.heroes.length });
  while (expanded.encounters.length < 7) expanded.encounters.push({ ...expanded.encounters[0], id: 'place-' + expanded.encounters.length });
  expanded.weapons.push({ ...expanded.weapons[1], id: 'extra-staff' });
  const more = await f.connect({ content: expanded }), loaded = await more.load(), state = stateFromSave(loaded, expanded);
  assert.equal(Object.keys(state.heroWeapons).length, 9);
  command(state, { type: 'swap', id: 'hero-8' }); command(state, { type: 'equip', id: 'extra-staff' });
  const changed = await more.execute(op('extra-data', loaded, { type: 'checkpoint', checkpoint: checkpointFromState(state) }));
  assert.equal(changed.save.checkpoint.activeHeroId, 'hero-8');
  more.close();
  const oldContent = await f.connect(); await assert.rejects(oldContent.load(), errorCode('content-mismatch')); oldContent.close();
  const wrongConfig = await f.connect({ content: expanded, config: { ...FIXTURE_LEDGER, id: 'different-config' } });
  await assert.rejects(wrongConfig.load(), errorCode('content-mismatch'));
});

test('wall-clock rollback and large gaps are bounded observations, never offline simulation or rewards', async t => {
  assert.deepEqual(elapsedSince(1000, 900), { rawMs: -100, elapsedMs: 0, reason: 'clock-backward' });
  assert.deepEqual(elapsedSince(1000, 1100), { rawMs: 100, elapsedMs: 100, reason: 'normal' });
  assert.deepEqual(elapsedSince(1000, 100000, 5000), { rawMs: 99000, elapsedMs: 5000, reason: 'clamped' });
  assert.throws(() => elapsedSince(1000, NaN), errorCode('invalid'));
  const f = await fixture(t);
  const saved = await f.store.execute(op('backward-clock', f.save, { type: 'settings', settings: { fps: 30, sound: true } }), 500);
  assert.equal(saved.save.savedAt, 1000);
  const later = await f.store.load(10 ** 12);
  assert.equal(later.savedAt, 1000); assert.equal(later.rewardCount, 0); assert.equal(balance(later), 20);
  assert.equal(stateFromSave(later).tick, 0);
});

test('versionchange closes the writer and blocked upgrade reports its condition without deleting data', async t => {
  let changed = '';
  const f = await fixture(t, { onVersionChange: reason => { changed = reason; } });
  const newer = track(t, await openDB(f.name, DATABASE_VERSION + 1));
  assert.equal(changed, 'versionchange'); assert.equal(f.store.diagnostics().closed, true);
  await assert.rejects(f.store.execute(op('closed', f.save, { type: 'settings', settings: { fps: 30, sound: true } })), errorCode('closed'));
  assert.deepEqual(await newer.get('state', 'current'), f.save); newer.close();
  const name = databaseName(t), old = track(t, await openDB(name, 1, { upgrade(db) { db.createObjectStore('state'); } }));
  let blocked = 0;
  const upgraded = track(t, await openPersistence({ buildId: 'build-a', dbName: name, onBlocked() { blocked++; old.close(); } }));
  assert.equal(blocked, 1); await upgraded.load(); upgraded.close();
});

test('mock commerce is disabled by default and for commercial mode; an allowed receipt grants only once', async t => {
  const denied = await fixture(t);
  assert.throws(() => createMockCommerce(denied.store, 'commercial'), errorCode('mock-disabled'));
  await assert.rejects(createMockCommerce(denied.store, 'qualification').purchase({ operationId: 'denied', expectedRevision: 0, offerId: 'test-supply' }), errorCode('mock-disabled'));
  const f = await fixture(t, { allowMockCommerce: true }), commerce = createMockCommerce(f.store, 'qualification');
  const request = { operationId: 'mock-receipt-1', expectedRevision: 0, offerId: 'test-supply' };
  const first = await commerce.purchase(request), again = await commerce.purchase(request);
  assert.equal(commerce.kind, 'mock'); assert.equal(balance(first.save), 27);
  assert.equal(again.duplicate, true); assert.equal(balance(again.save), 27); assert.equal(again.save.revision, 1);
});

test('persistent update barrier blocks current and late clients; only preparing can be cancelled', async t => {
  const f = await fixture(t);
  const gate = await f.store.beginUpdate('update-1', 'build-b');
  assert.equal(gate.barrier.phase, 'preparing');
  const late = await f.connect(), lateSave = await late.load();
  const action = { type: 'settings', settings: { fps: 30, sound: true } };
  await assert.rejects(late.execute(op('late-write', lateSave, action)), errorCode('update-pending'));
  assert.deepEqual(await f.store.readControl(), await late.readControl());
  await assert.rejects(late.cancelUpdate('wrong-token'), errorCode('update-pending'));
  await f.store.cancelUpdate('update-1');
  const next = await late.execute(op('late-write', lateSave, action));
  assert.equal(next.save.settings.fps, 30);
  await f.store.beginUpdate('update-2', 'build-b'); await f.store.markUpdateActivating('update-2');
  await assert.rejects(f.store.cancelUpdate('update-2'), errorCode('update-pending'));
});

test('activated build adoption fences old writers; opening a new bundle never adopts on its own', async t => {
  const f = await fixture(t), next = await f.connect({ buildId: 'build-b' });
  await next.load();
  assert.equal((await next.readControl()).activeBuildId, 'build-a');
  await assert.rejects(next.execute(op('premature-new', f.save, { type: 'settings', settings: { fps: 30, sound: true } })), errorCode('stale-build'));
  await f.store.beginUpdate('activation', 'build-b'); await f.store.markUpdateActivating('activation');
  f.store.close(); const oldReopened = await f.connect();
  assert.equal((await oldReopened.readControl()).barrier.phase, 'activating');
  // Synthetic worker authority boundary: browser smoke must verify the real
  // active/controller build before the host invokes this method.
  await next.adoptActivatedBuild('build-a');
  await assert.rejects(oldReopened.adoptActivatedBuild('build-a'), errorCode('stale-build'));
  assert.deepEqual(await next.readControl(), { activeBuildId: 'build-b', barrier: null });
  await assert.rejects(oldReopened.execute(op('old-after-activation', f.save, { type: 'settings', settings: { fps: 30, sound: true } })), errorCode('stale-build'));
  const committed = await next.execute(op('new-after-activation', f.save, { type: 'settings', settings: { fps: 30, sound: true } }));
  assert.equal(committed.save.revision, 1);
});

test('obsolete update recovery uses full control CAS, preserves save and receipts, and fences old writers', async t => {
  const f = await fixture(t), next = await f.connect({ buildId: 'build-c' }), normalTarget = await f.connect({ buildId: 'build-b' });
  const granted = await f.store.execute(op('before-obsolete-update', f.save, { type: 'reserve', reservationId: 'keep-this', resourceId: 'test-credits', amount: 3 }), 2000);
  const noBarrier = await next.readControl();
  await assert.rejects(next.reconcileActivatedBuild(noBarrier), errorCode('invalid'));
  const preparing = await f.store.beginUpdate('a-to-b', 'build-b');
  await assert.rejects(normalTarget.reconcileActivatedBuild(preparing), errorCode('invalid'));
  await assert.rejects(f.store.reconcileActivatedBuild(preparing), errorCode('invalid'));
  await f.store.markUpdateActivating('a-to-b');
  await assert.rejects(next.reconcileActivatedBuild(preparing), errorCode('stale-build')); // Real stale phase.
  const proof = await next.readControl();
  for (const stale of [
    { ...proof, activeBuildId: 'different-owner', barrier: { ...proof.barrier, fromBuildId: 'different-owner' } },
    { ...proof, barrier: { ...proof.barrier, token: 'different-token' } },
    { ...proof, barrier: { ...proof.barrier, toBuildId: 'different-target' } }
  ]) await assert.rejects(next.reconcileActivatedBuild(stale), errorCode('stale-build'));
  await assert.rejects(next.adoptActivatedBuild('build-a'), errorCode('stale-build')); // Ordinary adoption remains strict.
  const raw = track(t, await openDB(f.name));
  const before = { save: await raw.get('state', 'current'), receipts: await raw.getAll('receipts') };
  assert.equal(before.receipts.length, 1);
  // Synthetic worker authority boundary: actual browser smoke verifies active
  // worker identity and no competing installation before calling recovery.
  const recovered = await next.reconcileActivatedBuild(proof);
  assert.deepEqual(recovered, { activeBuildId: 'build-c', barrier: null });
  assert.deepEqual({ save: await raw.get('state', 'current'), receipts: await raw.getAll('receipts') }, before);
  await assert.rejects(next.reconcileActivatedBuild(proof), errorCode('stale-build'));
  await assert.rejects(f.store.execute(op('old-writer-after-recovery', granted.save, { type: 'settings', settings: { fps: 30, sound: true } })), errorCode('stale-build'));
  const progress = await next.execute(op('new-writer-after-recovery', granted.save, { type: 'settings', settings: { fps: 30, sound: true } }));
  assert.equal(progress.save.revision, granted.save.revision + 1);
  assert.equal(balance(progress.save), 17);
  raw.close();
});

test('reset starts an explicit new generation while old operation retries cannot roll it back', async t => {
  const f = await fixture(t), victory = { type: 'victory', encounterId: 'crossing', checkpoint: f.save.checkpoint };
  const won = await f.store.execute(op('victory-before-reset', f.save, victory));
  const reset = await f.store.execute(op('explicit-reset', won.save, { type: 'reset' }));
  assert.equal(reset.save.generation, 1); assert.equal(reset.save.revision, 2);
  assert.equal(reset.save.rewardCount, 0); assert.equal(balance(reset.save), 20);
  const oldRetry = await f.store.execute(op('victory-before-reset', f.save, victory));
  assert.equal(oldRetry.duplicate, true); assert.equal(oldRetry.save.rewardCount, 0); assert.equal(oldRetry.save.generation, 1);
  const resetRetry = await f.store.execute(op('explicit-reset', won.save, { type: 'reset' }));
  assert.equal(resetRetry.duplicate, true); assert.equal(resetRetry.save.generation, 1);
  const newVictory = await f.store.execute(op('victory-new-game', reset.save, victory));
  assert.equal(newVictory.save.rewardCount, 1); assert.equal(balance(newVictory.save), 25);
});

test('invalid checkpoint and unsafe IDs abort without changing the last committed save', async t => {
  const f = await fixture(t);
  await assert.rejects(f.store.execute(op('wall-point', f.save, { type: 'checkpoint', checkpoint: { ...f.save.checkpoint, point: { x: 550, y: 350 } } })), errorCode('content-mismatch'));
  await assert.rejects(f.store.execute(op('__proto__', f.save, { type: 'reset' })), errorCode('invalid'));
  await assert.rejects(f.store.execute(op('bad-number', f.save, { type: 'reserve', reservationId: 'r', resourceId: 'test-credits', amount: NaN })), errorCode('invalid'));
  assert.deepEqual(await f.store.load(), f.save);
});
