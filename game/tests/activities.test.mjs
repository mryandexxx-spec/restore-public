import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT,validateContent} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {chapterAdventure} from '../test-build/thicket.js';
import {withActivities,activityAt} from '../test-build/activities.js';
import {Q2_LEDGER,applyAction,initialSave,toProgressView,migrateSave,validateSave} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {command,step} from '../test-build/core.js';
const old=chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT)))),c=withActivities(old);
const fresh=()=>initialSave(c,Q2_LEDGER);
function enter(save,id,key=id,content=c){
 const e=content.encounters.find(e=>e.id===id);
 return applyAction(save,{type:'begin-encounter',checkpoint:{...save.checkpoint,point:{x:e.x,y:e.y},regionId:e.regionId},encounterId:id,sessionId:key,runId:'owner'},content,Q2_LEDGER).save;
}
const load=save=>restoreBattle(c,toProgressView(save),save.session.attempt.resume);
function win(save){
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
 assert.equal(again.balances.supplies,4);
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
 for(const id of ['hunt-woods','hunt-river','hunt-trail']){
  assert.equal(activityAt(c,save,'q11-s3').id,id);
  const next=win(enter(save,id));
  assert.equal(next.balances.supplies,save.balances.supplies+2);
  assert.deepEqual(next.items,items);assert.deepEqual(next.rewardedIds,save.rewardedIds);
  save=next;
 }
 assert.equal(save.guide.likho,2);
 assert.equal(activityAt(c,save,'q11-s3').id,'hunt-woods');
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
