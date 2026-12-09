import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { IDBObjectStore } from 'fake-indexeddb';
import { openDB, deleteDB } from 'idb';
import { DEFAULT_CONTENT,canStand,getWorldZone } from '../test-build/content.js';
import { DEMO_LEDGER, Q2_LEDGER, initialSave, ProgressionError, toProgressView, attemptQuote, migrateSave, validateSave } from '../test-build/progression.js';
import { openPersistence, DATABASE_NAME, DATABASE_VERSION } from '../test-build/persistence.js';
import { createMockCommerce } from '../test-build/mock-commerce.js';
import { createCommercialCommerce } from '../test-build/commerce.js';
import { grayboxContent } from '../test-build/graybox-content.js';
import { WORLD_MAP } from '../test-build/graybox-layout.js';
import { captureBattle,restoreBattle } from '../test-build/battle-resume.js';
import { command,step } from '../test-build/core.js';

let sequence = 0;
// Node-only synthetic identities exercise the storage contract, not actual worker verification.
const proof = buildId => ({ controllerBuildId: buildId, activeBuildId: buildId });
const code = expected => error => error instanceof ProgressionError && error.code === expected;
const resources = new WeakMap();
function owned(t) {
  let group = resources.get(t);
  if (!group) {
    group = { names: new Set(), handles: new Set() }; resources.set(t, group);
    t.after(async () => { for (const handle of group.handles) handle.close(); for (const name of group.names) await deleteDB(name); });
  }
  return group;
}
function name(t) { const result = 'restore-game-test-' + ++sequence; owned(t).names.add(result); return result; }
function track(t, handle) { owned(t).handles.add(handle); return handle; }
async function fixture(t, options = {}) {
  const dbName = name(t);
  const connect = async extra => {
    const config = { buildId: 'build-a', workerProof: proof('build-a'), dbName, ...options, ...extra };
    return track(t, await openPersistence(config));
  };
  const store = await connect(), save = await store.load(1000);
  return { dbName, connect, store, save };
}
const op = (id, save, action) => ({ id, expectedRevision: save.revision, action });
const point = (save, x = 420, y = 380) => ({ ...structuredClone(save.checkpoint), point: { x, y } });
async function enter(store, save, id = 'crossing', prefix = 'run') {
  const checkpoint = id === 'crossing' ? point(save) : point(save, 820, 410);
  return store.execute(op(prefix + '-begin', save, { type: 'begin-encounter', sessionId: prefix, encounterId: id, checkpoint }), save.savedAt + 1);
}
async function victory(store, save, id = 'crossing', prefix = 'run') {
  const entry = await enter(store, save, id, prefix);
  return store.execute(op(prefix + '-finish', entry.save, { type: 'finish-encounter', sessionId: prefix, outcome: 'victory' }), entry.save.savedAt + 1);
}
async function rawConnection(t, dbName, version = DATABASE_VERSION) { return track(t, await openDB(dbName, version)); }
async function seed(t, value, { version = 2, control = { activeBuildId: 'build-a' } } = {}) {
  const dbName = name(t), db = track(t, await openDB(dbName, version, { upgrade(database) { database.createObjectStore('state'); if (version >= 2) { database.createObjectStore('receipts'); database.createObjectStore('control'); } } }));
  await db.put('state', value, 'current'); if (version >= 2 && control !== undefined) await db.put('control', control, 'current'); db.close(); return dbName;
}

test('game namespace and exact world checkpoint survive reopen; interrupted combat recovers explicitly without rewards', async t => {
  assert.equal(DATABASE_NAME, 'restore-game'); assert.notEqual(DATABASE_NAME, 'restore-qualification');
  const f = await fixture(t);
  let result = await f.store.execute(op('preferences', f.save, { type: 'settings', settings: { fps: 30, sound: false } }), 2000);
  result = await enter(f.store, result.save, 'crossing', 'interrupted');
  assert.deepEqual(result.save.checkpoint.point, { x: 420, y: 380 });
  f.store.close(); const reopened = await f.connect(), loaded = await reopened.load(86_400_000);
  assert.deepEqual(loaded, result.save, 'read neither clears activity nor simulates elapsed combat');
  assert.deepEqual(loaded.settings, { fps: 30, sound: false }); assert.equal(loaded.balances.supplies, 0);
  result = await reopened.execute(op('recover', loaded, { type: 'finish-encounter', sessionId: 'interrupted', outcome: 'interrupted' }), 3000);
  assert.equal(result.save.session, null); assert.deepEqual(result.save.checkpoint.point, { x: 420, y: 380 }); assert.deepEqual(result.save.rewardedIds, []);
  const next = await victory(reopened, result.save, 'crossing', 'next'); assert.equal(next.save.balances.supplies, 8);
});

test('first-clear reward, restoration and receipt commit once; later duplicate returns current save and original receipt', async t => {
  const f = await fixture(t), first = await victory(f.store, f.save, 'crossing', 'first');
  assert.equal(first.receipt.outcome, 'first-clear'); assert.deepEqual(first.save.restoredIds, ['old-bridge']); assert.deepEqual(first.save.rewardedIds, ['first-crossing']);
  f.store.close(); const reopened = await f.connect(), loaded = await reopened.load(5000);
  const repeat = await victory(reopened, loaded, 'crossing', 'again');
  assert.equal(repeat.receipt.outcome, 'already-claimed'); assert.equal(repeat.save.balances.supplies, 8);
  const duplicate = await reopened.execute(op('first-finish', f.save, { type: 'finish-encounter', sessionId: 'first', outcome: 'victory' }), 7000);
  assert.equal(duplicate.duplicate, true); assert.deepEqual(duplicate.receipt, first.receipt); assert.deepEqual(duplicate.save, repeat.save);
  await assert.rejects(reopened.execute(op('first-finish', repeat.save, { type: 'finish-encounter', sessionId: 'first', outcome: 'retreat' })), code('mismatch'));
  assert.deepEqual(await reopened.load(), repeat.save);
});

test('two windows serialize writes and reject stale revisions; loser can reload and complete the next real action', async t => {
  const f = await fixture(t); const other = await f.connect();
  const outcomes = await Promise.allSettled([
    f.store.execute(op('window-a', f.save, { type: 'settings', settings: { fps: 30, sound: false } })),
    other.execute(op('window-b', f.save, { type: 'equip', heroId: 'vanguard', itemId: 'spare-staff' }))
  ]);
  assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(item => item.status === 'rejected').reason.code, 'conflict');
  const latest = await other.load(), next = await victory(other, latest, 'crossing', 'after-conflict');
  assert.equal(next.save.balances.supplies, 8); assert.equal(next.save.revision, 3);
});

test('simultaneous duplicate operation creates one grant and one durable receipt despite stale expected revision', async t => {
  const f = await fixture(t, { allowMockCommerce: true }), other = await f.connect();
  const request = op('one-click', f.save, { type: 'mock-purchase', offerId: 'demo-supplies' });
  const responses = await Promise.all([f.store.execute(request), other.execute(request)]);
  assert.deepEqual(responses.map(item => item.duplicate).sort(), [false, true]);
  const current = await other.load(); assert.equal(current.balances.supplies, 4); assert.equal(current.revision, 1);
  const db = await rawConnection(t, f.dbName); assert.equal(await db.count('receipts'), 1);
});

test('reservation debit, commit and refund are mutually exclusive, idempotent and preserve later operations', async t => {
  const f = await fixture(t); let save = (await victory(f.store, f.save)).save;
  save = (await f.store.execute(op('reserve-a', save, { type: 'reserve', reservationId: 'a', resourceId: 'supplies', amount: 3 }))).save;
  assert.equal(save.balances.supplies, 5);
  save = (await f.store.execute(op('commit-a', save, { type: 'settle', reservationId: 'a', outcome: 'commit' }))).save;
  save = (await f.store.execute(op('commit-a-again', save, { type: 'settle', reservationId: 'a', outcome: 'commit' }))).save;
  assert.equal(save.balances.supplies, 5);
  await assert.rejects(f.store.execute(op('opposite-a', save, { type: 'settle', reservationId: 'a', outcome: 'refund' })), code('reservation'));
  save = (await f.store.execute(op('reserve-b', save, { type: 'reserve', reservationId: 'b', resourceId: 'supplies', amount: 4 }))).save;
  f.store.close(); const reopened = await f.connect(); save = await reopened.load();
  save = (await reopened.execute(op('refund-b', save, { type: 'settle', reservationId: 'b', outcome: 'refund' }))).save;
  save = (await reopened.execute(op('refund-b-again', save, { type: 'settle', reservationId: 'b', outcome: 'refund' }))).save;
  assert.equal(save.balances.supplies, 5);
  await assert.rejects(reopened.execute(op('different-b', save, { type: 'reserve', reservationId: 'b', resourceId: 'supplies', amount: 2 })), code('mismatch'));
  await assert.rejects(reopened.execute(op('overdraw', save, { type: 'reserve', reservationId: 'c', resourceId: 'supplies', amount: 6 })), code('balance'));
  assert.deepEqual(await reopened.load(), save);
  const next = await reopened.execute(op('next-valid', save, { type: 'reserve', reservationId: 'c', resourceId: 'supplies', amount: 1 })); assert.equal(next.save.balances.supplies, 4);
});

test('injected quota failure between save and receipt aborts both; retry with same ID commits once', async t => {
  const f = await fixture(t), entered = await enter(f.store, f.save, 'crossing', 'quota');
  const db = await rawConnection(t, f.dbName), original = IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add = function (...args) { if (this.name === 'receipts') throw new DOMException('Injected quota failure', 'QuotaExceededError'); return original.apply(this, args); };
  const operation = op('quota-finish', entered.save, { type: 'finish-encounter', sessionId: 'quota', outcome: 'victory' });
  try { await assert.rejects(f.store.execute(operation), error => error.code === 'storage' && error.cause?.name === 'QuotaExceededError'); }
  finally { IDBObjectStore.prototype.add = original; }
  assert.deepEqual(await f.store.load(), entered.save); assert.equal(await db.get('receipts', 'quota-finish'), undefined);
  const retried = await f.store.execute(operation); assert.equal(retried.save.balances.supplies, 8); assert.equal(retried.duplicate, false);
  const duplicate = await f.store.execute(operation); assert.equal(duplicate.duplicate, true); assert.equal(duplicate.save.balances.supplies, 8);
});

test('durable acknowledgement follows transaction completion, not the successful receipt request', async t => {
  const f = await fixture(t), original = IDBObjectStore.prototype.add, events = []; let resolved = false;
  IDBObjectStore.prototype.add = function (...args) {
    const request = original.apply(this, args);
    if (this.name === 'receipts') {
      request.addEventListener('success', () => { events.push('request-success'); assert.equal(resolved, false); });
      this.transaction.addEventListener('complete', () => events.push('transaction-complete'));
    }
    return request;
  };
  try { await f.store.execute(op('commit-order', f.save, { type: 'settings', settings: { fps: 30, sound: false } })).then(() => { resolved = true; events.push('acknowledged'); }); }
  finally { IDBObjectStore.prototype.add = original; }
  assert.deepEqual(events, ['request-success', 'transaction-complete', 'acknowledged']);
});

test('synthetic schema-1 migration preserves collection, settings and first-clear ownership, and happens once', async t => {
  const fixtureSave = initialSave(DEFAULT_CONTENT, DEMO_LEDGER, 4000);
  fixtureSave.revision = 8; fixtureSave.balances.supplies = 19; fixtureSave.restoredIds = ['old-bridge']; fixtureSave.rewardedIds = ['first-crossing']; fixtureSave.settings = { fps: 30, sound: false }; fixtureSave.items['starter-vanguard'].level = 2;
  const legacy = { ...fixtureSave, schema: 1 }; delete legacy.counters;
  const dbName = await seed(t, legacy, { version: 1 });
  const store = track(t, await openPersistence({ buildId: 'build-a', workerProof: proof('build-a'), dbName }));
  const migrated = await store.load(9000);
  assert.equal(migrated.schema, 2); assert.equal(migrated.revision, 9); assert.equal(migrated.savedAt, 4000); assert.equal(migrated.balances.supplies, 19);
  assert.deepEqual(migrated.items, fixtureSave.items); assert.deepEqual(migrated.settings, fixtureSave.settings); assert.deepEqual(migrated.rewardedIds, fixtureSave.rewardedIds);
  assert.deepEqual(await store.load(20000), migrated);
  const next = await victory(store, migrated, 'crossing', 'legacy-replay'); assert.equal(next.save.balances.supplies, 19); assert.equal(next.receipt.outcome, 'already-claimed');

  const updatedName = await seed(t, legacy), updated = track(t, await openPersistence({ buildId: 'build-b', workerProof: proof('build-b'), dbName: updatedName }));
  await assert.rejects(updated.load(), code('stale-build'));
  const previousOwner = await updated.readControl(); await updated.adoptActivatedBuild(previousOwner.activeBuildId, proof('build-b'));
  const updatedMigration = await updated.load(); assert.equal(updatedMigration.revision, 9); assert.deepEqual(updatedMigration.items, fixtureSave.items); assert.equal(updatedMigration.balances.supplies, 19);
});

test('malformed, future and missing-authority records are preserved with explicit errors, never replaced', async t => {
  for (const variant of ['negative', 'future', 'missing-control', 'removed-owned-id']) {
    const saved = initialSave();
    if (variant === 'negative') saved.balances.supplies = -1;
    if (variant === 'future') saved.schema = 999;
    if (variant === 'removed-owned-id') saved.items['starter-vanguard'].definitionId = 'removed-weapon';
    const dbName = await seed(t, saved, { control: variant === 'missing-control' ? null : { activeBuildId: 'build-a' } });
    if (variant === 'missing-control') { const raw = await rawConnection(t, dbName); await raw.delete('control', 'current'); }
    const store = track(t, await openPersistence({ buildId: 'build-a', workerProof: proof('build-a'), dbName }));
    await assert.rejects(store.load(), code(variant === 'future' ? 'future-schema' : variant === 'removed-owned-id' ? 'content-mismatch' : 'corrupt'));
    const raw = await rawConnection(t, dbName); assert.deepEqual(await raw.get('state', 'current'), saved);
  }
  const dbName = name(t), future = track(t, await openDB(dbName, DATABASE_VERSION + 1, { upgrade(db) { db.createObjectStore('untouched'); } }));
  await future.put('untouched', 'keep', 'proof'); future.close();
  await assert.rejects(openPersistence({ buildId: 'build-a', workerProof: proof('build-a'), dbName }), code('future-schema'));
  const read = await rawConnection(t, dbName, DATABASE_VERSION + 1); assert.equal(await read.get('untouched', 'proof'), 'keep');
});

test('build proof and compare-and-swap fence old windows, including duplicate commands, without touching saves', async t => {
  await assert.rejects(openPersistence({ buildId: 'build-b', workerProof: proof('build-a'), dbName: name(t) }), code('stale-build'));
  const f = await fixture(t), saved = await f.store.execute(op('saved-a', f.save, { type: 'settings', settings: { fps: 30, sound: true } }));
  const next = await f.connect({ buildId: 'build-b', workerProof: proof('build-b') });
  assert.deepEqual(await next.load(), saved.save); assert.equal((await next.readControl()).activeBuildId, 'build-a');
  await assert.rejects(next.execute(op('too-early', saved.save, { type: 'settings', settings: { fps: 60, sound: true } })), code('stale-build'));
  const observed = await next.readControl(); await next.adoptActivatedBuild(observed.activeBuildId, proof('build-b'));
  assert.deepEqual(await next.load(), saved.save);
  await assert.rejects(f.store.adoptActivatedBuild(observed.activeBuildId, proof('build-a')), code('stale-build'));
  await assert.rejects(f.store.execute(op('saved-a', f.save, { type: 'settings', settings: { fps: 30, sound: true } })), code('stale-build'));
  const valid = await victory(next, saved.save, 'crossing', 'new-owner'); assert.equal(valid.save.balances.supplies, 8);
});

test('mock grants require independent adapter and storage permissions; commercial contract grants nothing', async t => {
  const f = await fixture(t);
  assert.throws(() => createMockCommerce(f.store, 'commercial'), code('mock-disabled'));
  const demo = createMockCommerce(f.store, 'demo');
  await assert.rejects(demo.purchase({ operationId: 'denied', expectedRevision: f.save.revision, offerId: 'demo-supplies' }), code('mock-disabled'));
  await assert.rejects(createCommercialCommerce().purchase({ operationId: 'commercial', expectedRevision: f.save.revision, offerId: 'demo-supplies' }), /not connected/);
  assert.deepEqual(await f.store.load(), f.save);
  const allowed = await f.connect({ allowMockCommerce: true }), adapter = createMockCommerce(allowed, 'demo');
  const first = await adapter.purchase({ operationId: 'allowed', expectedRevision: f.save.revision, offerId: 'demo-supplies' });
  const again = await adapter.purchase({ operationId: 'allowed', expectedRevision: f.save.revision, offerId: 'demo-supplies' });
  assert.equal(first.save.balances.supplies, 4); assert.equal(again.save.balances.supplies, 4); assert.equal(again.duplicate, true);
});

test('wall clock rollback never lowers committed time; canonical command keys tolerate object order', async t => {
  const f = await fixture(t, { allowMockCommerce: true });
  const first = await f.store.execute(op('ordered', f.save, { type: 'mock-purchase', offerId: 'demo-supplies' }), 5000);
  const duplicate = await f.store.execute(op('ordered', f.save, { offerId: 'demo-supplies', type: 'mock-purchase' }), 6000);
  assert.equal(duplicate.duplicate, true);
  const backwards = await f.store.execute(op('backwards', first.save, { type: 'settings', settings: { fps: 30, sound: false } }), 100);
  assert.equal(backwards.save.savedAt, 5000); assert.equal(backwards.receipt.committedAt, 5000);
  assert.equal(backwards.save.balances.supplies, 4);
  f.store.close(); await assert.rejects(f.store.load(), code('closed'));
});

function previousRiverContent(){
 const c=structuredClone(DEFAULT_CONTENT);c.configVersion=1;
 for(const r of c.regions){const old=r.previousGeometry?.find(h=>h.version===1);if(old){r.zone=old.zone;r.gates=old.gates;}delete r.previousGeometry;delete r.river;}
 return c;
}
test('river geometry transition relocates a valid legacy checkpoint and interrupted return atomically without changing ownership or journal',async t=>{
 const old=previousRiverContent(),f=await fixture(t,{content:old});
 const entered=await f.store.execute(op('legacy-water-entry',f.save,{type:'begin-encounter',sessionId:'legacy-water-session',encounterId:'crossing',checkpoint:point(f.save,490,380)}),2000);
 const next=await f.connect({content:DEFAULT_CONTENT,buildId:'build-b',workerProof:proof('build-b')});
 await assert.rejects(next.load(),code('stale-build'));
 await next.adoptActivatedBuild('build-a',proof('build-b'));
 const migrated=await next.load(9000),zone=getWorldZone(DEFAULT_CONTENT,'borderland',migrated.restoredIds);
 assert.equal(migrated.contentVersion,DEFAULT_CONTENT.configVersion);assert.equal(migrated.revision,entered.save.revision+1);
 assert.notDeepEqual(migrated.checkpoint.point,entered.save.checkpoint.point);assert.ok(canStand(migrated.checkpoint.point,18,zone.walls,zone.bounds));
 assert.ok(migrated.checkpoint.point.x<480,'Legacy left-bank checkpoint moved to the opposite bank');
 assert.deepEqual(migrated.session.checkpoint,migrated.checkpoint);
 for(const k of ['savedAt','heroes','items','equipment','balances','restoredIds','rewardedIds','reservations','counters','settings'])assert.deepEqual(migrated[k],entered.save[k],k);
 const raw=await rawConnection(t,f.dbName);assert.equal(await raw.count('receipts'),1);assert.deepEqual(await raw.get('state','current'),migrated);
 assert.deepEqual(await next.load(12000),migrated,'Geometry migration repeated');
 await assert.rejects(f.store.execute(op('stale-after-river',entered.save,{type:'settings',settings:{fps:30,sound:false}})),code('stale-build'));
 const recovered=await next.execute(op('recover-legacy-river',migrated,{type:'finish-encounter',sessionId:'legacy-water-session',outcome:'interrupted'}));
 assert.deepEqual(recovered.save.balances,migrated.balances);assert.deepEqual(recovered.save.rewardedIds,[]);assert.equal(recovered.save.session,null);
});
test('river transition keeps a valid restored-bridge point and refuses corrupt legacy input without rewriting it',async t=>{
 const old=previousRiverContent(),f=await fixture(t,{content:old});
 const win=await victory(f.store,f.save,'crossing','legacy-river-win');
 const crossed=await f.store.execute(op('legacy-deck',win.save,{type:'checkpoint',checkpoint:point(win.save,555,380)}));
 f.store.close();const next=await f.connect({content:DEFAULT_CONTENT});const updated=await next.load();
 assert.deepEqual(updated.checkpoint.point,{x:555,y:380});assert.deepEqual(updated.balances,crossed.save.balances);assert.deepEqual(updated.rewardedIds,crossed.save.rewardedIds);
 const bad=initialSave(old);bad.checkpoint.point={x:490,y:380};bad.items['starter-vanguard'].level=0;
 const dbName=await seed(t,bad);const store=track(t,await openPersistence({dbName,buildId:'build-a',workerProof:proof('build-a')}));
 await assert.rejects(store.load(),code('corrupt'));const raw=await rawConnection(t,dbName);assert.deepEqual(await raw.get('state','current'),bad);assert.equal(await raw.count('receipts'),0);
});

test('concurrent windows adopt one verified new build without mutating progression or letting an old writer return',async t=>{
 const f=await fixture(t),first=await f.connect({buildId:'build-b',workerProof:proof('build-b')}),second=await f.connect({buildId:'build-b',workerProof:proof('build-b')});
 const a=await first.readControl(),b=await second.readControl();
 const results=await Promise.allSettled([first.adoptActivatedBuild(a.activeBuildId,proof('build-b')),second.adoptActivatedBuild(b.activeBuildId,proof('build-b'))]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.code,'stale-build');
 // The host can recognise a lost adoption race only after observing the same
 // new owner and re-proving the actual active worker; the strict CAS stays strict.
 assert.equal((await second.readControl()).activeBuildId,'build-b');assert.deepEqual(await second.load(),f.save);
 await assert.rejects(f.store.adoptActivatedBuild('build-a',proof('build-a')),code('stale-build'));
 await assert.rejects(f.store.execute(op('late-old-after-update',f.save,{type:'settings',settings:{fps:30,sound:false}})),code('stale-build'));
});

// Qualification-only battle state fixtures. Synthetic enemy/HP changes exercise the
// transaction contract; real input, contacts and navigation are checked by graybox smoke.
const q2Content=grayboxContent(DEFAULT_CONTENT);
const q2Options={content:q2Content,config:Q2_LEDGER};
async function q2Entry(f,sessionId='q2-attempt',runId='q2-window-a',current=f.save,now=1001){
  const spot=WORLD_MAP.places.find(p=>p.id==='outskirts');
  const checkpoint={...current.checkpoint,regionId:WORLD_MAP.id,point:{x:spot.x,y:spot.y}};
  return f.store.execute(op(sessionId+'-entry',current,{type:'begin-encounter',sessionId,runId,encounterId:'q11-s1',checkpoint}),now);
}
function battle(save){return restoreBattle(q2Content,toProgressView(save),save.session.attempt.resume);}
function clearWave(s){for(const enemy of s.enemies){enemy.hp=0;enemy.telegraph=null;}step(s,{x:0,y:0});}
test('Q2 migration grants only the explicitly versioned starter energy once and preserves existing ownership',()=>{
  const old=initialSave(q2Content,DEMO_LEDGER,1000);old.balances.supplies=13;old.restoredIds=['old-bridge'];old.rewardedIds=['first-crossing'];
  const first=migrateSave(old,q2Content,Q2_LEDGER);assert.equal(first.migrated,true);assert.equal(first.save.revision,1);assert.equal(first.save.balances.energy,20);
  for(const key of ['heroes','items','equipment','restoredIds','rewardedIds','checkpoint','settings'])assert.deepEqual(first.save[key],old[key]);
  assert.equal(first.save.balances.supplies,13);assert.equal(old.balances.energy,undefined);assert.deepEqual(migrateSave(first.save,q2Content,Q2_LEDGER),{save:first.save,migrated:false});
});
test('Q2 entry reserve, same-attempt reopen, old-window fencing and checkpoint idempotency',async t=>{
  const f=await fixture(t,q2Options),entry=await q2Entry(f),s=battle(entry.save);
  assert.equal(entry.save.balances.energy,18);assert.equal(entry.save.attemptLedger['q2-attempt'].status,'reserved');
  assert.equal(attemptQuote(entry.save,Q2_LEDGER,1001+30000000).available,18);
  clearWave(s);assert.equal(s.waveIndex,1);assert.equal(s.result,null);
  s.player.hp=50;s.heroHp[s.activeHeroId]=50;s.heroCombat[s.activeHeroId].ultimate=40;
  const resume=captureBattle(s),req=op('q2-wave-checkpoint',entry.save,{type:'checkpoint-battle',sessionId:'q2-attempt',runId:'q2-window-a',resume});
  const stored=await f.store.execute(req,1002);assert.equal(stored.save.balances.energy,18);assert.match(stored.receipt.payload,/^sha256:[a-f0-9]{64}$/);
  f.store.close();const other=await f.connect(),loaded=await other.load(5000);assert.deepEqual(loaded,stored.save);
  const claimed=await other.execute(op('q2-claim',loaded,{type:'resume-encounter',sessionId:'q2-attempt',runId:'q2-window-b'}),5001);
  assert.deepEqual(captureBattle(battle(claimed.save)),resume);assert.equal(claimed.save.balances.energy,18);
  assert.equal((await other.execute(req,5002)).duplicate,true);
  await assert.rejects(other.execute(op('old-window',claimed.save,{...req.action}),5003),code('session'));
  await assert.rejects(other.execute(op('q2-stale',claimed.save,{...req.action,runId:'q2-window-b',resume:entry.save.session.attempt.resume}),5004),code('session'));
  await assert.rejects(other.execute(op('q2-interrupted',claimed.save,{type:'finish-encounter',sessionId:'q2-attempt',runId:'q2-window-b',outcome:'interrupted'}),5005),code('session'));
  assert.deepEqual(await other.load(),claimed.save);
});
test('Q2 first clear settles reserve and restoration atomically; failed receipt and retry cannot duplicate',async t=>{
  const f=await fixture(t,q2Options),entry=await q2Entry(f),s=battle(entry.save);clearWave(s);clearWave(s);assert.equal(s.result.kind,'victory');
  const req=op('q2-victory',entry.save,{type:'finish-encounter',sessionId:'q2-attempt',runId:'q2-window-a',outcome:'victory',proof:captureBattle(s)});
  const original=IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add=function(...args){if(this.name==='receipts')throw new DOMException('Injected quota failure','QuotaExceededError');return original.apply(this,args);};
  try{await assert.rejects(f.store.execute(req,1002),code('storage'));}finally{IDBObjectStore.prototype.add=original;}
  assert.deepEqual(await f.store.load(),entry.save);
  const win=await f.store.execute(req,1002);assert.equal(win.save.session,null);assert.equal(win.save.balances.energy,18);
  assert.equal(win.save.attemptLedger['q2-attempt'].spent,2);assert.equal(win.save.attemptLedger['q2-attempt'].outcome,'victory');
  assert.deepEqual(win.save.restoredIds,['q11-r1']);assert.deepEqual(win.save.rewardedIds,['q11-first-s1']);
  assert.equal((await f.store.execute(req,1003)).duplicate,true);
  await assert.rejects(f.store.execute(op('q2-double-win',win.save,req.action),1004),code('session'));
  await assert.rejects(q2Entry(f,'q2-attempt','q2-window-b',win.save,1004),code('mismatch'));
  const replay=await q2Entry(f,'q2-attempt','q2-window-a',win.save,1004);assert.equal(replay.duplicate,true);
  assert.equal(attemptQuote(win.save,Q2_LEDGER,1002+300000).available,19);assert.equal(attemptQuote(win.save,Q2_LEDGER,0).available,18);
});
test('Q2 retreat spends full cost, defeat spends partial cost, invalid victory and generic refunds are rejected',async t=>{
  const f=await fixture(t,q2Options),entry=await q2Entry(f),s=battle(entry.save);
  const fake=captureBattle(s);fake.outcome='victory';
  await assert.rejects(f.store.execute(op('q2-false-win',entry.save,{type:'finish-encounter',sessionId:'q2-attempt',runId:'q2-window-a',outcome:'victory',proof:fake}),1002),code('invalid'));
  await assert.rejects(f.store.execute(op('q2-bypass',entry.save,{type:'reserve',reservationId:'bypass',resourceId:'energy',amount:1}),1002));
  assert.ok(command(s,{type:'retreat'}));const ret=await f.store.execute(op('q2-retreat',entry.save,{type:'finish-encounter',sessionId:'q2-attempt',runId:'q2-window-a',outcome:'retreat',proof:captureBattle(s)}),1002);
  assert.equal(ret.save.balances.energy,18);assert.equal(ret.save.attemptLedger['q2-attempt'].spent,2);assert.deepEqual(ret.save.restoredIds,[]);
  const next=await q2Entry(f,'q2-defeat','q2-window-a',ret.save,1003),d=battle(next.save);
  // Synthetic terminal loss; this is deliberately not the real combat input test.
  for(const hero of Object.keys(d.heroHp))d.heroHp[hero]=0;d.player.hp=0;d.phase='result';d.result={kind:'defeat'};
  const loss=await f.store.execute(op('q2-loss',next.save,{type:'finish-encounter',sessionId:'q2-defeat',runId:'q2-window-a',outcome:'defeat',proof:captureBattle(d)}),1004);
  assert.equal(loss.save.balances.energy,17);assert.equal(loss.save.attemptLedger['q2-defeat'].spent,1);assert.deepEqual(loss.save.rewardedIds,[]);
  const bad=structuredClone(loss.save);bad.reservations.bypass={resourceId:'energy',amount:1,status:'reserved'};assert.throws(()=>validateSave(bad,q2Content,Q2_LEDGER),code('corrupt'));
});

test('Q2 confirmed damaged battle releases reserve once atomically, archives the original and allows a new real attempt',async t=>{
  const f=await fixture(t,q2Options),entry=await q2Entry(f),db=await rawConnection(t,f.dbName);
  const broken=structuredClone(entry.save);broken.session.attempt.resume.player.x=-500;
  await db.put('state',broken,'current');
  const original=IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add=function(...args){if(this.name==='receipts')throw new DOMException('Injected repair quota failure','QuotaExceededError');return original.apply(this,args);};
  try{await assert.rejects(f.store.load(2000),code('storage'));}finally{IDBObjectStore.prototype.add=original;}
  assert.deepEqual(await db.get('state','current'),broken);assert.equal(await db.get('state','failed-attempt-fault:'+broken.revision),undefined);
  const recovered=await f.store.load(2000);
  assert.equal(recovered.balances.energy,20);assert.equal(recovered.session,null);assert.equal(recovered.revision,broken.revision+1);
  assert.deepEqual(recovered.attemptLedger['q2-attempt'],{...entry.save.attemptLedger['q2-attempt'],status:'released',spent:0,fault:'invalid-battle-checkpoint'});
  for(const key of ['heroes','items','equipment','settings','checkpoint','restoredIds','rewardedIds','counters','reservations'])assert.deepEqual(recovered[key],entry.save[key]);
  const receipt=await db.get('receipts','attempt-fault:'+broken.revision);assert.equal(receipt.outcome,'attempt-reserve-released');
  assert.deepEqual((await db.get('state','failed-'+receipt.id)).raw,broken);
  const other=await f.connect();assert.deepEqual(await other.load(3000),recovered);assert.deepEqual(await f.store.load(4000),recovered);
  await assert.rejects(f.store.execute(op('fault-stale-finish',recovered,{type:'finish-encounter',sessionId:'q2-attempt',runId:'q2-window-a',outcome:'retreat'})),code('session'));
  const next=await q2Entry(f,'after-fault','q2-window-c',recovered,4001);assert.equal(next.save.balances.energy,18);assert.ok(battle(next.save));
});

test('Q2 fault repair refuses restorable close, future checkpoint, permanent corruption and incompatible or stale builds',async t=>{
  const f=await fixture(t,q2Options),entry=await q2Entry(f),db=await rawConnection(t,f.dbName);
  assert.deepEqual(await f.store.load(10000000),entry.save,'ordinary close must retain the attempt and reserve');
  const future=structuredClone(entry.save);future.session.attempt.resume.version=2;
  const permanent=structuredClone(entry.save);permanent.session.attempt.resume.player.x=-500;permanent.balances.supplies=-1;
  const incompatible=structuredClone(entry.save);incompatible.contentVersion++;incompatible.session.attempt.resume.player.x=-500;
  const terminal=structuredClone(entry.save);terminal.session.attempt.resume.outcome='victory';
  for(const invalid of [future,permanent,incompatible,terminal]){
    await db.put('state',invalid,'current');await assert.rejects(f.store.load(2000));assert.deepEqual(await db.get('state','current'),invalid);
  }
  const broken=structuredClone(entry.save);broken.session.attempt.resume.player.x=-500;await db.put('state',broken,'current');
  await db.put('control',{activeBuildId:'newer-build'},'current');await assert.rejects(f.store.load(2000),code('stale-build'));
  assert.deepEqual(await db.get('state','current'),broken);
});

test('Q2 fault release preserves already earned regeneration time below the cap',async t=>{
  const f=await fixture(t,q2Options),db=await rawConnection(t,f.dbName),low=structuredClone(f.save);
  low.balances.energy=2;await db.put('state',low,'current');
  const entry=await q2Entry(f,'low-fault','q2-window-a',low),broken=structuredClone(entry.save);
  broken.session.attempt.resume.player.x=-500;await db.put('state',broken,'current');
  const at=low.energyAt+600000,recovered=await f.store.load(at);
  assert.equal(recovered.balances.energy,2);assert.equal(recovered.energyAt,low.energyAt);
  assert.equal(attemptQuote(recovered,Q2_LEDGER,at).available,4);
  const next=await f.store.execute(op('after-low-fault',recovered,{type:'settings',settings:recovered.settings}),at);
  assert.equal(next.save.balances.energy,4);assert.equal(next.save.energyAt,at);
});

test('v0.1.8 acknowledged wolf survives tuning update without reset or fault refund; mixed stats remain invalid',async t=>{
 const legacy=structuredClone(q2Content);
 Object.assign(legacy.enemies.find(e=>e.id==='volkolak'),{maxHp:144,damage:16,speed:122,radius:34,telegraphRadius:56,cooldown:1.75});
 const f=await fixture(t,{...q2Options,content:legacy}),entry=await q2Entry(f);
 const running=restoreBattle(legacy,toProgressView(entry.save),entry.save.session.attempt.resume);
 clearWave(running);const wolf=running.enemies.find(e=>e.definitionId==='volkolak');wolf.hp=97;
 const old=await f.store.execute(op('old-wolf-checkpoint',entry.save,{type:'checkpoint-battle',sessionId:'q2-attempt',runId:'q2-window-a',resume:captureBattle(running)}),1002);
 const updated=await f.connect({content:q2Content});const loaded=await updated.load(2000);
 assert.deepEqual(loaded,old.save);assert.equal(updated.diagnostics().recoveredAttemptId,null);
 assert.equal(loaded.balances.energy,18);assert.equal(loaded.attemptLedger['q2-attempt'].status,'reserved');
 const resumed=battle(loaded),kept=resumed.enemies.find(e=>e.definitionId==='volkolak');
 assert.deepEqual([kept.hp,kept.maxHp,kept.damage,kept.radius],[97,144,16,34]);
 assert.equal(resumed.tick,running.tick);assert.deepEqual(resumed.heroHp,running.heroHp);
 const malformed=structuredClone(loaded.session.attempt.resume);malformed.enemies.find(e=>e.definitionId==='volkolak').maxHp=145;
 assert.throws(()=>restoreBattle(q2Content,toProgressView(loaded),malformed),/enemy identity/);
 const next=await updated.execute(op('new-build-wolf-checkpoint',loaded,{type:'checkpoint-battle',sessionId:'q2-attempt',runId:'q2-window-a',resume:captureBattle(resumed)}),2001);
 assert.equal(next.save.session.id,'q2-attempt');assert.equal(next.save.balances.energy,18);
 const db=await rawConnection(t,f.dbName);assert.equal(await db.get('receipts','attempt-fault:'+old.save.revision),undefined);
});
