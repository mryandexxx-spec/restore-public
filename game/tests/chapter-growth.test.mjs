import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {IDBObjectStore} from 'fake-indexeddb';
import {openDB,deleteDB} from 'idb';
import {openPersistence} from '../test-build/persistence.js';
import {CHAPTER_LEDGER as rules,Q2_LEDGER as old,migrateSave,validateSave,toProgressView} from '../test-build/progression.js';
import {pending} from '../test-build/growth.js';
import {recipes} from '../test-build/equipment.js';
import {availableActivities} from '../test-build/activities.js';
import {practice} from '../test-build/practice.js';
import {fresh,direct,clear,begin,play,act,change,c} from './chapter-fixture.mjs';
const rank=(skill='ability1')=>({kind:'rank',hero:'vanguard',skill});
const improve=(item='starter-vanguard')=>({kind:'improve',item});
const claim=(key,choice)=>({kind:'claim',key,choice});
const craft=definition=>({kind:'craft',definition});
const teach=(hero,amount)=>({kind:'teach',hero,amount});
const run=(s,...steps)=>steps.reduce(change,s);
const funds=s=>['supplies','teaching','skill','craft','energy'].map(k=>s.balances[k]);
const migrate=s=>migrateSave(s,c,rules);
const valid=s=>validateSave(s,c,rules);
const oldDirect=()=>[1,3,4].reduce((s,n)=>clear(s,n,{config:old}),fresh(old));

for(const [a,b] of [[3,4],[4,3]])test('direct budgets and recruits, first branch '+a,()=>{
 const s1=clear(fresh(),1);
 const late=b===3?'dobrynya':'vasilisa';
 const alt=a===3?'heavy-blade':'fire-staff';
 assert.deepEqual(funds(s1),[18,60,4,4,18]);
 assert.throws(()=>change(s1,craft(alt)));
 for(const [first,second,last,want] of [
  [[],[],[],[48,180,12,12,14]],
  [[improve(),rank()],[improve(),rank('ability2')],[rank(),improve('gift-q11-first-s1'),teach(late,100)],[14,80,4,5,14]],
  [[craft('staff')],[rank(),improve()],[improve(),teach(late,100)],[22,80,10,3,14]],
  [[rank()],[craft(alt),improve('made-1')],[improve('made-1'),teach(late,100)],[18,80,10,1,14]],
  [[rank(),rank('ability2')],[],[rank(),improve(),teach(late,100)],[25,80,4,10,14]]
 ]){
  const firstWing=clear(run(s1,...first),a);
  assert.equal(pending(firstWing).length,4);
  const both=clear(run(firstWing,...second),b);
  assert.equal(both.heroes[late].level,4);
  const done=run(both,...last);
  assert.deepEqual(funds(done),want);
  assert.equal(done.heroes[late].level,last.length?5:4);
  for(const id of done.checkpoint.squadIds)assert.equal(done.growth.book[id].xp,280);
  assert.equal(done.growth.book.yaga.xp,0);
  assert.equal(pending(done).filter(r=>r.fragments).length,3);
  assert.equal(pending(done).filter(r=>r.key==='first-wing').length,1);
 }
});
test('all 15 recipes independently reachable, instance transfer, extra slots and ranks',()=>{
 const s=direct();
 assert.equal(recipes.length,15);
 for(const r of recipes){
  const made=change(s,craft(r.id));
  assert.deepEqual(made.items['made-1'],{definitionId:r.id,level:1});
  assert.equal(made.balances.craft,r.special?6:8);
 }
 const wear={kind:'wear',slot:'armor',hero:'ivan',item:'gift-q11-first-s1',from:null};
 const copy=change(s,wear);
 assert.throws(()=>change(copy,{...wear,hero:'warden'}));
 const next=change(copy,{...wear,hero:'warden',from:'ivan'});
 assert.deepEqual(next.growth.armor,{warden:wear.item});
 assert.throws(()=>change(next,{...wear,slot:'accessory'}));
 assert.throws(()=>change(s,{...wear,slot:'weapon',item:'starter-warden',from:'warden'}));
 assert.throws(()=>change(s,{...wear,slot:'weapon',item:'spare-blade'}));
 assert.throws(()=>change(s,rank('unknown')));
 assert.throws(()=>run(s,rank(),rank(),rank()));
 assert.throws(()=>change(s,teach('ivan',181)));
 assert.throws(()=>run(s,improve(),improve(),improve(),improve()));
 assert.throws(()=>act(s,{type:'upgrade-item',itemId:'starter-warden'}));
 const spec={kind:'style',hero:'warden',style:2};
 assert.throws(()=>change(s,spec));
 assert.equal(run(s,teach('warden',120),spec,{...spec,style:0}).growth.book.warden.style,0);
 assert.throws(()=>change(begin(s,'q11-s1'),spec));
});
test('common and epic personal claims, no duplicate, full route and final trophy',()=>{
 const full=['crossing','workshop',1,2,3,4,5].reduce((s,n)=>clear(s,n,{cache:true}),fresh());
 assert.deepEqual(funds(full),[88,310,20,24,10]);
 assert.equal(full.growth.book.ranger.xp,500);
 assert.equal(run(full,improve(),improve(),improve(),improve()).items['starter-vanguard'].level,5);
 const final=clear(full,6);
 assert.deepEqual(funds(final),[112,390,25,30,8]);
 assert.equal(final.growth.book.ranger.xp,640);
 assert.equal(pending(final).find(r=>r.key==='q11-first-s6').options.length,15);
 const duplicate=claim('q11-first-s6','blade');
 assert.throws(()=>run(final,duplicate,duplicate));
 for(const hero of ['warden','vasilisa']){
  const star={kind:'star',hero},choices=pending(final).filter(r=>r.fragments).map(r=>claim(r.key,hero));
  if(hero==='vasilisa')assert.throws(()=>run(final,...choices.slice(0,2),star));
  const result=run(final,...choices,star);
  assert.equal(result.growth.book[hero].star,2);
  assert.equal(result.growth.book[hero].fragments,hero==='warden'?10:0);
  assert.throws(()=>change(result,choices[0]));
  assert.throws(()=>change(result,star));
 }
});
test('defeat, ordinary repeat, training and event rotation have distinct settlement',()=>{
 const solo=act(fresh(),{type:'squad',squadIds:['vanguard'],activeHeroId:'vanguard'});
 const loss=act(clear(solo,1,{outcome:'defeat'}),{type:'squad',squadIds:fresh().checkpoint.squadIds,activeHeroId:'vanguard'});
 assert.deepEqual(funds(loss),[0,0,0,0,19]);
 const s=[1,4,3].reduce((s,n)=>clear(s,n),loss);
 assert.deepEqual(funds(s),[48,180,12,12,13]);
 const again=clear(s,1);
 assert.deepEqual(funds(again),[48,180,12,12,11]);
 assert.deepEqual(again.growth,s.growth);
 const site='q11-s1',offers=availableActivities(c,s,site);
 assert.throws(()=>begin(s,offers[0].id));
 assert.throws(()=>begin(s,offers[0].id,'unowned'));
 const entered=begin(s,offers[0].id,'ivan');
 assert.throws(()=>valid({...entered,session:{...entered.session,target:'unknown'}}));
 const win=play(entered);
 assert.equal(win.growth.book.ivan.fragments,2);
 assert.equal(win.growth.book.ivan.xp,0);
 assert.equal(win.growth.book.warden.xp,305);
 assert.deepEqual(funds(win),[52,195,14,13,11]);
 assert.ok(!availableActivities(c,win,site).includes(offers[0]));
 const before=structuredClone(win);
 const battle=practice(c,win,offers[0],offers[0].id,[{hero:'ivan',item:'starter-ivan'}]);
 assert.ok(battle.practice);assert.deepEqual(before,win);
});
test('migration supplements consumed resources once, preserves inventory, rejects malformed or future data',()=>{
 const legacy=oldDirect();
 legacy.balances.supplies=0;
 legacy.items['starter-warden'].level=5;
 legacy.heroes.ivan.level=6;
 const before=structuredClone(legacy);
 const {save,migrated}=migrate(legacy);
 assert.ok(migrated);assert.deepEqual(legacy,before);
 assert.equal(save.heroes.ivan.level,6);
 assert.equal(save.items['starter-warden'].level,5);
 assert.equal(save.heroes.dobrynya.level,4);
 assert.deepEqual(funds(save),[45,180,12,12,14]);
 assert.deepEqual(migrate(save),{save,migrated:false});
 assert.throws(()=>validateSave(save,c,old));
 for(const mutate of [s=>s.configVersion++,s=>s.schema++,s=>s.growth.book.ivan.xp=-1,s=>s.growth.book.ivan.ranks.ability2=4,
   s=>s.growth.claims['first-wing']='bad',s=>s.growth.armor.ivan='starter-ivan',s=>delete s.growth,s=>delete s.items['gift-q11-first-s1']]){
  const x=structuredClone(save);mutate(x);assert.throws(()=>migrate(x));
 }
 const complete=[1,4,3,6].reduce((s,n)=>clear(s,n,{config:old,cache:true}),fresh(old));
 assert.equal(migrate(complete).save.balances.supplies,74);
});
test('legacy pending checkpoint settles under old rules before migration, no re-entry',()=>{
 const s=begin(fresh(old),'q11-s1',undefined,old);
 assert.deepEqual(migrate(s),{save:s,migrated:false});
 const resumed=act(s,{type:'resume-encounter',sessionId:s.session.id,runId:'new-owner'});
 assert.equal(resumed.configVersion,2);
 assert.deepEqual(toProgressView(resumed),toProgressView(s));
 const win=play(resumed);
 assert.deepEqual(funds(win),[18,60,4,4,18]);
 assert.equal(win.configVersion,3);
 assert.equal(migrate(win).migrated,false);
 const retreat=play(s,{outcome:'retreat'});
 assert.deepEqual(funds(retreat),[0,0,0,0,18]);
 const prior=oldDirect();
 const evt=begin(prior,'watch-night',undefined,old);
 const settled=play(evt);
 assert.equal(settled.balances.supplies,50);
 assert.equal(settled.growth.book.ivan.fragments,0);
 assert.throws(()=>migrate({...evt,session:{...evt.session,attempt:{...evt.session.attempt,rewardTable:3}}}));
});
test('build adoption, rollback and claim replay use a single transaction',async t=>{
 const dbName='test-'+crypto.randomUUID();
 const proof=id=>({controllerBuildId:id,activeBuildId:id});
 const open=(buildId,config)=>openPersistence({dbName,buildId,config,content:c,workerProof:proof(buildId)});
 const prior=await open('previous',old);await prior.load(1000);
 const db=await openDB(dbName);
 await db.put('state',oldDirect(),'current');
 const store=await open('current',rules);
 t.after(async()=>{store.close();prior.close();db.close();await deleteDB(dbName)});
 await assert.rejects(store.load(1000),{code:'stale-build'});
 await store.adoptActivatedBuild('previous',proof('current'));
 const s=await store.load(1000);
 const request={id:'claim-one',expectedRevision:s.revision,action:{type:'develop',change:claim('first-wing','skill-knot')}};
 const add=IDBObjectStore.prototype.add;
 try{
  IDBObjectStore.prototype.add=function(){throw Error('quota')};
  await assert.rejects(store.execute(request,1000));
 }finally{IDBObjectStore.prototype.add=add}
 assert.deepEqual(await store.load(1000),s);
 const done=await store.execute(request,1000);
 assert.equal(done.save.items['choice-first-wing'].definitionId,'skill-knot');
 assert.equal((await store.execute(request,1000)).duplicate,true);
 await assert.rejects(store.execute({...request,id:'stale'},1000),{code:'conflict'});
 await assert.rejects(store.execute({...request,action:{type:'develop',change:claim('first-wing','sun-bead')}},1000),{code:'mismatch'});
 await assert.rejects(prior.execute(request,1000),{code:'stale-build'});
 assert.deepEqual(await store.load(1000),done.save);
});

test('pre-activity zero supplies are not deducted, including through window change',async()=>{
 const {grayboxContent}=await import('../test-build/graybox-content.js');
 const {unifiedContent}=await import('../test-build/factory-content.js');
 const {DEFAULT_CONTENT}=await import('../test-build/content.js');
 const {chapterArenas}=await import('../test-build/chapter-arenas.js');
 const {chapterAdventure}=await import('../test-build/thicket.js');
 const {initialSave,applyAction}=await import('../test-build/progression.js');
 const prior=chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT))));
 assert.equal(prior.configVersion,7);
 const s=initialSave(prior,old,1000);
 for(const id of ['q11-s1','q11-s2','q11-s5']){
  const e=prior.encounters.find(e=>e.id===id);
  assert.equal(prior.rewards.find(r=>r.id===e.rewardId).resources.supplies,0);
  s.restoredIds.push(e.restorationId);s.rewardedIds.push(e.rewardId);
 }
 assert.equal(migrate(s).save.balances.supplies,36);
 const e=prior.encounters.find(e=>e.id==='q11-s3');
 const active=applyAction(s,{type:'begin-encounter',checkpoint:{...s.checkpoint,point:{x:e.x,y:e.y},regionId:e.regionId},
  encounterId:e.id,runId:'owner',sessionId:'prior'},prior,old).save;
 const resumed=act(migrate(active).save,{type:'resume-encounter',sessionId:'prior',runId:'new-owner'});
 assert.equal(play(migrate(resumed).save).balances.supplies,51);
});
test('unknown or inconsistent battle editions never release an energy reservation',async t=>{
 const dbName='test-'+crypto.randomUUID();
 const store=await openPersistence({dbName,buildId:'new',workerProof:{controllerBuildId:'new',activeBuildId:'new'},config:rules,content:c});
 await store.load(1000);
 const db=await openDB(dbName);
 t.after(async()=>{store.close();db.close();await deleteDB(dbName)});
 for(const edition of [4,undefined]){
  const raw=begin(fresh(),'q11-s1');
  raw.session.attempt.resume.edition=edition;
  await db.put('state',raw,'current');
  await assert.rejects(store.load(1000));
  assert.deepEqual(await db.get('state','current'),raw);
  assert.equal(await db.count('receipts'),0);
 }
});

test('energy projection does not mutate prior balances, regenerate held cost or consult a stale rotation',async()=>{
 const {attemptQuote,CHAPTER_LEDGER}=await import('../test-build/progression.js');
 const won=play(begin(direct(),'watch-night','ivan'));
 const offered=availableActivities(c,won,'q11-s1'),saved=structuredClone(won);
 const held=begin(won,offered[1].id,'ranger'),before=structuredClone(held);
 for(const sample of [won,held]){
  Object.freeze(sample.balances);Object.freeze(sample.attemptLedger);Object.freeze(sample);
  assert.equal(attemptQuote(sample,CHAPTER_LEDGER,1000+86400000).available,sample===won?20:18);
  assert.deepEqual(availableActivities(c,sample,'q11-s1'),offered);
 }
 assert.deepEqual(won,saved);assert.deepEqual(held,before);
});
