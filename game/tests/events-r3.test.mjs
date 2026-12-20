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
import {livingEvents,availableActivities} from '../test-build/activities.js';
import {approaches} from '../test-build/story.js';
import {rhythm} from '../test-build/rhythm.js';
import {arrivalPoints} from '../test-build/core.js';
const old=withActivities(chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT)))));
const c=rhythm(approaches(livingEvents(old)));
const execute=(save,action,content=c)=>applyAction(save,action,content,Q2_LEDGER,false,1000).save;
const choices=(save,site='q11-s1')=>availableActivities(c,save,site).map(e=>e.id);
function enter(save,id,key=id,content=c){
 const e=content.encounters.find(e=>e.id===id);
 return execute(save,{type:'begin-encounter',checkpoint:{...save.checkpoint,point:{x:e.x,y:e.y},regionId:e.regionId},encounterId:id,sessionId:key,runId:'owner'},content);
}
const load=save=>restoreBattle(c,toProgressView(save),save.session.attempt.resume);
function finish(save,kind='victory'){
 let s=load(save);
 if(kind==='retreat')command(s,{type:'retreat'});
 let announced;
 for(let i=0;i<7000&&s.phase==='arena';i++){
  const e=s.enemies.find(e=>e.hp>0),x=e?e.x-s.player.x:0,y=e?e.y-s.player.y:0,far=Math.hypot(x,y)>68;
  step(s,kind==='defeat'?{x:0,y:0}:{x:far?x:0,y:far?y:0,ability1:true,ability2:true,ultimate:true});
  if(s.waveArrival&&!announced){
   announced=arrivalPoints(s);
   if(s.encounterId.startsWith('watch-')){
    assert.equal(announced.length,2);
    assert.ok(announced.every(p=>Math.hypot(p.x-s.player.x,p.y-s.player.y)>370));
   }
   save=execute(save,{type:'checkpoint-battle',sessionId:save.session.id,runId:'owner',resume:captureBattle(s)});
   s=load(save);assert.deepEqual(arrivalPoints(s),announced);
  }
  assert.ok(s.enemies.filter(e=>e.telegraph).length<=1);
 }
 assert.equal(s.result?.kind,kind);
 const op={type:'finish-encounter',outcome:kind,sessionId:save.session.id,runId:'owner',proof:captureBattle(s)};
 const done=execute(save,op);
 assert.throws(()=>execute(done,op));
 return done;
}
const fresh=()=>initialSave(c,Q2_LEDGER,1000);
const first=finish(enter(fresh(),'q11-s1'));
const both=finish(enter(first,'q11-s3'));
test('one pair per actual unlock, victory only replaces selected choice, no paid reroll',()=>{
 assert.deepEqual(choices(fresh()),[]);assert.deepEqual(choices(first,'q11-s3'),[]);
 assert.deepEqual(choices(first),['watch-night','watch-forest']);
 for(const id of ['watch','watch-smoke','hunt-woods'])assert.throws(()=>enter(first,id));
 const after=finish(enter(first,'watch-forest'));
 assert.deepEqual(choices(after),['watch-night','watch-smoke']);
 assert.deepEqual(after.rewardedIds,first.rewardedIds);
 assert.equal(after.balances.supplies,first.balances.supplies+2);
 assert.throws(()=>enter(after,'watch-forest','again'));
 for(const kind of ['retreat','defeat']){
  const lost=finish(enter(after,'watch-night'),kind);
  assert.deepEqual(choices(lost),choices(after));assert.equal(lost.attemptLedger['watch-night'].spent,kind==='retreat'?2:1);
  assert.equal(lost.balances.supplies,after.balances.supplies);
  assert.equal(enter(lost,'watch-night','retry').attemptLedger.retry.status,'reserved');
 }
});
test('second hunt, untouched patrol, active terms, stale owner, malformed selection',()=>{
 const active=enter(both,'hunt-river');
 const migrated=migrateSave(JSON.parse(JSON.stringify(active)),c,Q2_LEDGER).save;
 assert.equal(load(migrated).enemies.length,2);
 const done=finish(migrated);
 assert.deepEqual(choices(done,'q11-s3'),['hunt-woods','hunt-trail']);
 assert.deepEqual(choices(done),choices(both));
 const next=finish(enter(done,'hunt-trail'));
 assert.equal(next.balances.supplies,done.balances.supplies+3);
 for(const edit of [s=>delete s.session.attempt.rewardTable,s=>delete s.session.attempt.resume.edition,s=>s.attemptLedger['hunt-river'].cost=3,s=>s.offers={'q11-s3':['hunt-woods','hunt-trail']},s=>s.offers={'q11-s1':['watch-night','watch-night']}]){
   const bad=structuredClone(active);edit(bad);assert.throws(()=>validateSave(bad,c,Q2_LEDGER));
 }
 const resumed=execute(active,{type:'resume-encounter',sessionId:active.session.id,runId:'second'});
 assert.throws(()=>execute(resumed,{type:'checkpoint-battle',sessionId:active.session.id,runId:'owner',resume:captureBattle(load(active))}));
});
test('old entry and waves survive update, previous rates paid once, count drives initial hunt',()=>{
 const legacy=finish(enter(initialSave(old,Q2_LEDGER,1000),'q11-s1','old1',old));
 for(const id of ['watch','hunt-woods']){
  const base=id==='watch'?legacy:both;
  const before=enter({...base,contentVersion:old.configVersion},id,id,old);
  delete before.session.attempt.rewardTable;
  const recovered=migrateSave(before,c,Q2_LEDGER).save;
  assert.equal(load(recovered).enemies.length,1);
  const done=finish(recovered);
  assert.equal(done.balances.supplies,base.balances.supplies+(id==='watch'?1:2));
  assert.deepEqual(choices(done),['watch-night','watch-forest']);
  if(id==='hunt-woods')assert.deepEqual(choices(done,'q11-s3'),['hunt-river','hunt-trail']);
 }
});
import {practice,practiceOptions} from '../test-build/practice.js';
const team=s=>s.checkpoint.squadIds.map(hero=>({hero,item:s.equipment[hero]}));
const point=id=>c.encounters.find(e=>e.id===id);
test('S1 isolated pilot at zero, no training proof or durable claim, natural time advances separately',()=>{
 const s=structuredClone(first);s.balances.energy=0;
 const prior=structuredClone(s);
 assert.throws(()=>practice(c,fresh(),point('q11-s1'),'q11-s1',team(s)));
 const active=enter(first,'q11-s1','again');
 assert.throws(()=>practice(c,active,point('q11-s1'),'q11-s1',team(s)));
 assert.throws(()=>practice(c,s,point('q11-s1'),'q11-s1',[team(s)[0],team(s)[0]]));
 for(const kind of ['victory','defeat','retreat','victory']){
  const b=practice(c,s,point('q11-s1'),'q11-s1',kind==='defeat'?team(s).slice(0,1):team(s));
  assert.equal(b.tick,0);
  if(kind==='retreat')command(b,{type:'retreat'});
  for(let i=0;i<8000&&b.phase==='arena';i++){
    const e=b.enemies.find(a=>a.hp);
    step(b,kind==='defeat'?{x:0,y:0}:{x:e?e.x-b.player.x:0,y:e?e.y-b.player.y:0,ability1:true,ability2:true,ultimate:true});
  }
  assert.equal(b.result.kind,kind);assert.throws(()=>captureBattle(b),/not an ordinary proof/);
  assert.deepEqual(s,prior);
 }
 assert.equal(attemptQuote(s,Q2_LEDGER,301000).available,1);
 assert.deepEqual(s,prior);
});
const actor=(s,id)=>s.enemies.find(e=>e.definitionId===id);
function walk(s,x,y){
 for(let i=0;i<800;i++){
  const dx=x-s.player.x,dy=y-s.player.y;
  if(Math.hypot(dx,dy)<12)return;
  step(s,{x:dx,y:dy});
 }
 assert.fail('unreachable '+[x,y,s.player.x,s.player.y,s.phase]);
}
function travel(s,...ids){
 for(const path of ids){
  const points=pathPoints(ADVENTURE_MAP,ADVENTURE_MAP.paths.find(p=>p.id===path.replace('-back','')));
  if(path.endsWith('-back'))points.reverse();
  for(const p of points.slice(1))walk(s,p.x,p.y);
 }
}
function strike(s,id){
 const e=actor(s,id);
 for(let i=0;i<1300&&e.hp&&s.phase==='arena';i++)step(s,{x:0,y:0,ability1:true,ability2:true,ultimate:true});
 assert.equal(e.hp,0);
}
import {ADVENTURE_MAP,pathPoints} from '../test-build/graybox-layout.js';
import {SOURCE,CACHE} from '../test-build/thicket.js';
test('S4 practice clears a secret locally, ordinary repeat still pays the missed cache exactly once',()=>{
 const run=(s,secret)=>{
  travel(s,'entry-fork','middle-a');
  if(secret)travel(s,'secret-path','secret-path-back');
  travel(s,'middle-b','last-a');walk(s,4090,1520);strike(s,SOURCE);
  assert.equal(s.visitedPlaces.includes('secret'),secret);
  assert.equal(s.result.kind,'victory');return s;
 };
 const clear=(save,key,secret)=>{
  const active=enter(save,'q11-s4',key);
  return execute(active,{type:'finish-encounter',sessionId:key,runId:'owner',outcome:'victory',proof:captureBattle(run(load(active),secret))});
 };
 const save=clear(first,'miss',false),before=structuredClone(save);
 run(practice(c,save,point('q11-s4'),'q11-s4',team(save)),true);
 assert.deepEqual(save,before);assert.ok(!save.rewardedIds.includes(CACHE));
 const paid=clear(save,'find',true),again=clear(paid,'repeat',true);
 assert.equal(paid.balances.supplies-save.balances.supplies,2);assert.equal(paid.balances.supplies,again.balances.supplies);
});
test('retired card remains trainable only by its own win, no offer, book or attempt effects',()=>{
 const save=finish(enter(first,'watch-forest')),before=structuredClone(save);
 assert.deepEqual(practiceOptions(c,save,'q11-s1').map(e=>e.id),['q11-s1','watch-forest']);
 assert.ok(!choices(save).includes('watch-forest'));
 const s=practice(c,save,point('q11-s1'),'watch-forest',team(save).reverse());
 command(s,{type:'retreat'});assert.deepEqual(save,before);
 assert.throws(()=>practice(c,save,point('q11-s1'),'watch-night',team(save)));
});
