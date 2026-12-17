import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {IDBObjectStore} from 'fake-indexeddb';
import {openDB,deleteDB} from 'idb';
import {openPersistence} from '../test-build/persistence.js';
import {DEFAULT_CONTENT,validateContent} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {chapterAdventure} from '../test-build/thicket.js';
import {withActivities,activityAt} from '../test-build/activities.js';
import {Q2_LEDGER,applyAction,initialSave,toProgressView,migrateSave,validateSave,attemptQuote} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {command,step} from '../test-build/core.js';
const old=chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT)))),c=withActivities(old);
const fresh=()=>initialSave(c,Q2_LEDGER);
function enter(save,id,key=id,content=c){
 const e=content.encounters.find(e=>e.id===id);
 return applyAction(save,{type:'begin-encounter',checkpoint:{...save.checkpoint,point:{x:e.x,y:e.y},regionId:e.regionId},encounterId:id,sessionId:key,runId:'owner'},content,Q2_LEDGER).save;
}
const load=save=>restoreBattle(c,toProgressView(save),save.session.attempt.resume);
function playToVictory(save){
 let s=load(save);
 const prior={...save.guide};
 for(let i=0;i<6500&&s.phase==='arena';i++){
  const e=s.enemies.find(e=>e.hp>0),x=e?e.x-s.player.x:0,y=e?e.y-s.player.y:0,far=Math.hypot(x,y)>68;
  step(s,{x:far?x:0,y:far?y:0,ability1:true,ability2:true,ultimate:true});
  if(s.waveArrival?.tick===s.tick+90){
   save=applyAction(save,{type:'checkpoint-battle',sessionId:save.session.id,runId:'owner',resume:captureBattle(s)},c,Q2_LEDGER).save;
   assert.equal(save.guide[s.enemies.at(-1).definitionId]??0,prior[s.enemies.at(-1).definitionId]??0);
   s=load(save);
  }
 }
 assert.equal(s.result?.kind,'victory');
 const op={type:'finish-encounter',outcome:'victory',sessionId:save.session.id,runId:'owner',proof:captureBattle(s)};
 return {save,op};
}
function win(entry){
 const {save,op}=playToVictory(entry);
 const done=applyAction(save,op,c,Q2_LEDGER).save;
 assert.throws(()=>applyAction(done,op,c,Q2_LEDGER));return done;
}
test('legacy active profile continues without a new reserve and only met enemies unlock',()=>{
 validateContent(c);
 const before=enter(initialSave(old,Q2_LEDGER),'q11-s1','old',old);
 delete before.guide;
 const save=migrateSave(before,c,Q2_LEDGER).save;
 assert.deepEqual(save,before);
 const result=win(save);
 assert.deepEqual(result.guide,{upyr:1,volkolak:1});
 assert.equal(result.balances.energy,18);
 for(const guide of [{dragon:-1},{upyr:1.2},{unlisted:0}])assert.throws(()=>validateSave({...result,guide},c,Q2_LEDGER));
});
test('three waves settle once, retreat records only sightings and repeat keeps restoration',()=>{
 assert.throws(()=>enter(fresh(),'watch'));
 const start=enter(fresh(),'q11-s1');
 assert.deepEqual(start.guide,{upyr:0});
 const first=win(start),watch=enter(first,'watch');
 assert.equal(first.balances.supplies,3);
 const s=load(watch);command(s,{type:'retreat'});
 const left=applyAction(watch,{type:'finish-encounter',sessionId:'watch',runId:'owner',outcome:'retreat',proof:captureBattle(s)},c,Q2_LEDGER).save;
 assert.deepEqual(left.guide,{upyr:1,volkolak:1,zlyden:0});
 assert.equal(left.balances.supplies,3);
 const again=win(enter(left,'watch','again'));
 assert.equal(again.balances.supplies,5);
 assert.deepEqual(again.restoredIds,first.restoredIds);
 assert.deepEqual(again.rewardedIds,first.rewardedIds);
 assert.equal(again.guide.bannik,1);
});
test('hunt rotation requires victory, one settlement and no second recruit',()=>{
 let save=win(enter(fresh(),'q11-s1'));
 assert.throws(()=>enter(save,'hunt-woods'));
 save=win(enter(save,'q11-s3'));
 const items=save.items;
 assert.throws(()=>enter(save,'hunt-river'));
 for(const [id,payout] of [['hunt-woods',2],['hunt-river',2],['hunt-trail',3]]){
  assert.equal(activityAt(c,save,'q11-s3').id,id);
  assert.equal(activityAt(c,save,'q11-s3').activity.supplies,payout);
  const next=win(enter(save,id));
  assert.equal(next.balances.supplies,save.balances.supplies+payout);
  assert.equal(next.balances.energy,save.balances.energy-2);
  assert.deepEqual(next.items,items);assert.deepEqual(next.rewardedIds,save.rewardedIds);
  save=next;
 }
 assert.equal(save.guide.likho,2);
 assert.equal(activityAt(c,save,'q11-s3').id,'hunt-woods');
});

test('a legacy reserve keeps the quoted watch and trail awards through checkpoints and resume',()=>{
 let prior=win(enter(fresh(),'q11-s1'));
 for(const [id,oldAmount,newAmount] of [['watch',1,2],['hunt-trail',2,3]]){
  if(id==='hunt-trail'){
   prior=win(enter(prior,'q11-s3'));
   prior=win(enter(prior,'hunt-woods'));
   prior=win(enter(prior,'hunt-river'));
  }
  const active=enter(prior,id);
  assert.equal(active.session.attempt.rewardTable,2);
  const historical=structuredClone(active);
  delete historical.session.attempt.rewardTable; // The stored pre-update shape.
  const reopened=migrateSave(historical,c,Q2_LEDGER);
  assert.deepEqual(reopened,{save:historical,migrated:false});
  const claim=applyAction(reopened.save,{type:'resume-encounter',sessionId:id,runId:'owner',rewardTable:2},c,Q2_LEDGER).save;
  assert.equal(claim.session.attempt.rewardTable,undefined);
  const oldWin=win(claim),newWin=win(active);
  assert.equal(oldWin.balances.supplies,prior.balances.supplies+oldAmount);
  assert.equal(newWin.balances.supplies,prior.balances.supplies+newAmount);
  assert.equal(newWin.balances.energy,oldWin.balances.energy);
  assert.deepEqual(oldWin.attemptLedger,newWin.attemptLedger);
  assert.deepEqual(migrateSave(oldWin,c,Q2_LEDGER).save,oldWin);
  const unknown=structuredClone(active);unknown.session.attempt.rewardTable=3;
  assert.throws(()=>validateSave(unknown,c,Q2_LEDGER),/Unknown reward table/);
 }
});

test('third hunt cannot be chosen early, rerolled by an exit or paid on defeat',()=>{
 let save=win(enter(win(enter(fresh(),'q11-s1')),'q11-s3'));
 assert.throws(()=>enter(save,'hunt-trail'),/Activity unavailable/);
 const first=win(enter(save,'hunt-woods')),second=win(enter(first,'hunt-river'));
 const wrong=enter(second,'hunt-trail');
 delete wrong.attemptLedger['hunt-river'];
 assert.throws(()=>validateSave(wrong,c,Q2_LEDGER),/out of rotation/);
 save=second;
 for(const outcome of ['retreat','defeat']){
  if(outcome==='defeat')save=applyAction(save,{type:'squad',squadIds:['vanguard'],activeHeroId:'vanguard'},c,Q2_LEDGER).save;
  const a=enter(save,'hunt-trail',outcome),s=load(a);
  if(outcome==='retreat')assert.ok(command(s,{type:'retreat'}));
  else for(let i=0;i<6500&&s.phase==='arena';i++)step(s,{x:0,y:0});
  assert.equal(s.result?.kind,outcome);
  const done=applyAction(a,{type:'finish-encounter',sessionId:outcome,runId:'owner',outcome,proof:captureBattle(s)},c,Q2_LEDGER).save;
  assert.equal(done.balances.supplies,save.balances.supplies);
  assert.equal(done.balances.energy,save.balances.energy-(outcome==='defeat'?1:2));
  assert.equal(activityAt(c,done,'q11-s3').id,'hunt-trail');
  assert.throws(()=>enter(done,'hunt-woods','reroll'),/Activity unavailable/);
  save=done;
 }
 save=applyAction(save,{type:'squad',squadIds:second.checkpoint.squadIds,activeHeroId:'vanguard'},c,Q2_LEDGER).save;
 const won=win(enter(save,'hunt-trail','last'));
 assert.equal(won.balances.supplies,save.balances.supplies+3);
 assert.equal(activityAt(c,won,'q11-s3').id,'hunt-woods');
});

test('a failed trail receipt leaves the reserved hunt unchanged, a retry pays once and rotates once',async t=>{
 const dbName='restore-activity-receipt-test';
 const options={dbName,buildId:'demo',workerProof:{controllerBuildId:'demo',activeBuildId:'demo'},content:c,config:Q2_LEDGER};
 let store=await openPersistence(options);
 const db=await openDB(dbName);
 t.after(async()=>{store.close();db.close();await deleteDB(dbName);});
 let prior=await store.load(100);
 for(const id of ['q11-s1','q11-s3','hunt-woods','hunt-river'])prior=win(enter(prior,id));
 const {save,op}=playToVictory(enter(prior,'hunt-trail'));
 // Seed a completed encounter's last non-terminal checkpoint, not a paid result.
 await db.put('state',save,'current');
 const request={id:'trail-paid',expectedRevision:save.revision,action:op};
 const original=IDBObjectStore.prototype.add;
 IDBObjectStore.prototype.add=function(...args){
  if(this.name==='receipts')throw new DOMException('Injected quota failure','QuotaExceededError');
  return original.apply(this,args);
 };
 try{await assert.rejects(store.execute(request,500),e=>e.code==='storage');}
 finally{IDBObjectStore.prototype.add=original;}
 store.close();store=await openPersistence(options);
 assert.deepEqual(await store.load(501),save);
 assert.equal(activityAt(c,save,'q11-s3').id,'hunt-trail');
 const paid=await store.execute(request,502);
 assert.equal(paid.duplicate,false);assert.equal(paid.receipt.outcome,'activity-clear');
 assert.equal(paid.save.balances.supplies,prior.balances.supplies+3);
 assert.equal(paid.save.balances.energy,prior.balances.energy-2);
 store.close();store=await openPersistence(options);
 const again=await store.execute(request,503);
 assert.equal(again.duplicate,true);assert.deepEqual(again.save,paid.save);
 assert.equal(activityAt(c,again.save,'q11-s3').id,'hunt-woods');
 assert.equal(await db.count('receipts'),1);
});

test('a damaged hunt checkpoint returns the reserve only, retaining the same rotation',async t=>{
 const dbName='restore-activity-repair-test';
 const store=await openPersistence({dbName,buildId:'demo',workerProof:{controllerBuildId:'demo',activeBuildId:'demo'},content:c,config:Q2_LEDGER});
 const db=await openDB(dbName);
 t.after(async()=>{store.close();db.close();await deleteDB(dbName);});
 let prior=await store.load(100);
 for(const id of ['q11-s1','q11-s3','hunt-woods','hunt-river'])prior=win(enter(prior,id));
 const active=enter(prior,'hunt-trail','fault');
 active.session.attempt.resume.player.x=-500;
 const unknown=structuredClone(active);
 unknown.session.attempt.rewardTable=3;
 await db.put('state',unknown,'current');
 await assert.rejects(store.load(101),e=>e.code==='corrupt');
 assert.deepEqual(await db.get('state','current'),unknown);
 await db.put('state',active,'current');
 const recovered=await store.load(102);
 assert.deepEqual(recovered.balances,prior.balances);
 assert.deepEqual(recovered.rewardedIds,prior.rewardedIds);
 assert.equal(recovered.attemptLedger.fault.status,'released');
 assert.equal(activityAt(c,recovered,'q11-s3').id,'hunt-trail');
 assert.deepEqual(await store.load(103),recovered);
 assert.throws(()=>enter(recovered,'hunt-trail','fault'),/Attempt ID already used/);
 assert.equal(win(enter(recovered,'hunt-trail','new')).balances.supplies,prior.balances.supplies+3);
});

test('energy countdown reaches the next payable entry, preserving partial ticks and rollback guard',()=>{
 const zero=initialSave(c,Q2_LEDGER,1000);zero.balances.energy=0;
 const original=structuredClone(zero);
 for(const [now,n,at] of [[0,0,601000],[1000,0,601000],[300999,0,601000],[301000,1,601000],[600999,1,601000],[601000,2,601000],[902000,3,902000]]){
  const q=attemptQuote(zero,Q2_LEDGER,now);
  assert.equal(q.available,n);assert.equal(q.readyAt,at);
  if(!n)assert.equal(q.nextAt,301000);
 }
 assert.deepEqual(zero,original);
 const one=applyAction(zero,{type:'settings',settings:zero.settings},c,Q2_LEDGER,false,401000).save;
 assert.equal(one.balances.energy,1);
 assert.equal(attemptQuote(one,Q2_LEDGER,0).readyAt,601000);
 const point=c.encounters.find(e=>e.id==='q11-s1');
 const action={type:'begin-encounter',sessionId:'paid',runId:'owner',encounterId:point.id,
  checkpoint:{...one.checkpoint,regionId:point.regionId,point:{x:point.x,y:point.y}}};
 assert.throws(()=>applyAction(one,action,c,Q2_LEDGER,false,600999),/Insufficient/);
 assert.equal(applyAction(one,action,c,Q2_LEDGER,false,601000).save.balances.energy,0);
});

import {chapterGuide} from '../test-build/map-navigation.js';
test('the map follows committed progress and both seal orders, without stale directions after the pass',()=>{
 for(const [first,other] of [[3,'Заклятая чаща'],[4,'Лесная засека']]){
  const half=chapterGuide(['q11-r1','q11-r'+first]);
  assert.equal(half.ready,false);assert.ok(half.hints.lair.includes(other));
  assert.match(half.hints.lair,/1\/2/);assert.match(half.summary,/2\/6/);
 }
 const done=chapterGuide(['q11-r1','q11-r3','q11-r4','q11-r6']);
 assert.equal(done.ready,true);assert.match(done.hints.lair,/свободен/);
 assert.match(done.hints.barricade,/Охота/);assert.match(done.hints.outskirts,/Дозор/);
 assert.equal(done.cleared.size,4);assert.ok(!done.cleared.has('yard'));
 assert.match(chapterGuide([...c.restorations.map(r=>r.id)]).summary,/6\/6/);
});
test('a later snapshot cannot move a promised wave or undo a defeated enemy',()=>{
 const save=enter(win(enter(fresh(),'q11-s1')),'watch'),s=load(save);
 const early=captureBattle(s);
 for(let i=0;i<2400&&!s.waveArrival;i++)step(s,{x:0,y:0,ability1:true,ability2:true});
 assert.ok(s.waveArrival);
 const checkpoint=(save,resume)=>applyAction(save,{type:'checkpoint-battle',sessionId:'watch',runId:'owner',resume},c,Q2_LEDGER).save;
 const prior=checkpoint(save,captureBattle(s)),changed=captureBattle(s);
 changed.waveArrival.tick--;
 assert.throws(()=>checkpoint(prior,changed),/announced arrival/);
 for(let i=0;i<90;i++)step(s,{x:0,y:0});
 const next=checkpoint(prior,captureBattle(s));assert.equal(s.waveIndex,1);
 early.tick=s.tick+1;
 assert.throws(()=>checkpoint(next,early),/reversed a wave/);
 assert.equal(next.attemptLedger.watch.status,'reserved');
});
