import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {initialSave,toProgressView,Q2_LEDGER,applyAction,migrateSave} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {step,command,getZone,combatNote} from '../test-build/core.js';
import {chapterAdventure,THICKET,SEAL,SOURCE,CACHE} from '../test-build/thicket.js';
import {ADVENTURE_MAP,pathPoints} from '../test-build/graybox-layout.js';
const old=chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT))),chapter=chapterAdventure(old);
function begin(n,c=chapter,save=initialSave(c,Q2_LEDGER),id='session'){
 const e=c.encounters.find(e=>e.id==='q11-s'+n);
 if(n!==1&&!save.restoredIds.includes('q11-r1')){
  save.restoredIds.push('q11-r1');save.rewardedIds.push('q11-first-s1');
 }
 const checkpoint={...save.checkpoint,regionId:e.regionId,point:{x:e.x,y:e.y}};
 return applyAction(save,{type:'begin-encounter',checkpoint,encounterId:e.id,runId:'owner',sessionId:id},c,Q2_LEDGER).save;
}
const load=(save,c=chapter)=>restoreBattle(c,toProgressView(save),save.session.attempt.resume);
const finish=(save,s,c=chapter)=>applyAction(save,{type:'finish-encounter',sessionId:save.session.id,runId:'owner',outcome:s.result.kind,proof:captureBattle(s)},c,Q2_LEDGER).save;
const actor=(s,id)=>s.enemies.find(e=>e.definitionId===id);
const wait=(s,n)=>{for(let i=0;i<n&&s.phase==='arena';i++)step(s,{x:0,y:0})};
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
function resume(s,save){
 const snapshot=captureBattle(s);
 const back=restoreBattle(chapter,toProgressView(save),snapshot);
 assert.deepEqual(captureBattle(back),snapshot);return back;
}
test('upper direct route has two fixed warnings, real damage, counterplay and a single free recruit',()=>{
 const save=begin(4);let s=load(save);
 travel(s,'entry-fork','upper-a','upper-b','upper-c','last-a');
 walk(s,3770,1520);
 const heart=actor(s,SOURCE);
 assert.ok(heart.telegraph);
 const hp=s.player.hp;
 s=resume(s,save);for(let i=0;i<100&&(!actor(s,SOURCE).echoPending||!actor(s,SOURCE).telegraph);i++)wait(s,1);
 assert.ok(s.player.hp<hp);
 const wounded=s.player.hp;
 assert.ok(actor(s,SOURCE).echoPending&&actor(s,SOURCE).telegraph);
 walk(s,3960,1520);assert.equal(s.player.hp,wounded);
 walk(s,4090,1520);strike(s,SOURCE);
 assert.ok(s.enemies.filter(e=>e.kind==='mob').every(e=>e.hp>0));
 const won=finish(save,s);
 assert.ok(won.heroes.vasilisa&&!won.heroes.dobrynya);assert.equal(won.items[won.equipment.vasilisa].definitionId,'mirror');
 assert.equal(won.balances.supplies,0);assert.deepEqual(won.checkpoint.squadIds,save.checkpoint.squadIds);
});
test('seal persists across reload, removes the echo and never ends the fight or heals on travel',()=>{
 const save=begin(4);let s=load(save);
 travel(s,'entry-fork','lower-a','lower-b','ruins-path');
 strike(s,SEAL);assert.equal(s.phase,'arena');
 assert.equal(combatNote(s).text,'Печать разбита · эхо стихло');
 const hp=s.player.hp;
 s=resume(s,save);
 travel(s,'ruins-path-back','lower-c','last-a');
 assert.ok(s.player.hp<=hp);assert.equal(actor(s,SEAL).hp,0);
 walk(s,3770,1520);wait(s,62);
 assert.equal(actor(s,SOURCE).telegraph,null);assert.equal(actor(s,SOURCE).echoPending,false);
 walk(s,4080,1520);strike(s,SOURCE);
 assert.equal(finish(save,s).attemptLedger.session.outcome,'victory');
});
test('cache is pending until victory, retreat loses it, a later visit never pays it twice',()=>{
 let save=begin(4);
 for(const id of ['session','second','third']){
   if(id!=='session')save=begin(4,chapter,save,id);
   let s=load(save);
   travel(s,'entry-fork','middle-a','secret-path');
   assert.ok(s.visitedPlaces.includes('secret'));
   s=resume(s,save);
   if(id==='session'){
    command(s,{type:'retreat'});save=finish(save,s);
    assert.ok(!save.heroes.vasilisa&&!save.rewardedIds.includes(CACHE));assert.equal(save.balances.supplies,0);
   }else{
    travel(s,'secret-path-back','middle-b','last-a');walk(s,4090,1520);strike(s,SOURCE);
    save=finish(save,s);assert.equal(save.balances.supplies,2);
    assert.equal(save.rewardedIds.filter(x=>x===CACHE).length,1);
    assert.equal(Object.values(save.items).filter(i=>i.definitionId==='mirror').length,1);
   }
 }
});
test('a pre-update thicket reserve grants one cache supply and can never receive a top-up',()=>{
 let save=begin(4);
 delete save.session.attempt.rewardTable;
 let s=load(save);
 travel(s,'entry-fork','middle-a','secret-path');
 save=applyAction(save,{type:'checkpoint-battle',sessionId:'session',runId:'owner',resume:captureBattle(s)},chapter,Q2_LEDGER).save;
 const reopened=migrateSave(save,chapter,Q2_LEDGER);
 assert.deepEqual(reopened,{save,migrated:false});
 s=load(reopened.save);
 travel(s,'secret-path-back','middle-b','last-a');walk(s,4090,1520);strike(s,SOURCE);
 const done=finish(save,s);
 assert.equal(done.balances.supplies,1);
 assert.ok(done.rewardedIds.includes(CACHE));
 const later=migrateSave(done,chapter,Q2_LEDGER);
 assert.deepEqual(later,{save:done,migrated:false});
 const replay=begin(4,chapter,later.save,'repeat');
 assert.equal(replay.session.attempt.rewardTable,2);
 s=load(replay);
 travel(s,'entry-fork','middle-a','secret-path','secret-path-back','middle-b','last-a');
 walk(s,4090,1520);strike(s,SOURCE);
 const repeat=finish(replay,s);
 assert.equal(repeat.balances.supplies,1);
 assert.deepEqual(repeat.rewardedIds,done.rewardedIds);
});
test('switch at both latches, retain discovery and HP through a checkpoint, gates reset on new entry',()=>{
 const save=begin(4);let s=load(save);
 const closed=getZone(s).walls.length;
 travel(s,'entry-fork','lower-a','lower-b','glade-latch','hut-latch-back');
 assert.equal(getZone(s).walls.length,closed-2);
 s=resume(s,save);
 travel(s,'upper-b','upper-c','last-a');walk(s,4100,1520);strike(s,SOURCE);
 const again=load(begin(4,chapter,finish(save,s),'second'));
 assert.equal(getZone(again).walls.length,closed);assert.deepEqual(again.visitedPlaces,[]);
});
test('an idle group is not auto-pulled, a selected hit can engage it, then pursuit ends without a reset',()=>{
 const save=begin(4),s=load(save);
 command(s,{type:'swap',heroId:'ranger'});
 assert.equal(s.activeHeroId,'ranger');
 walk(s,1580,1520);wait(s,120);
 const target=actor(s,'kikimora');
 assert.equal(target.watch.mode,'guard');assert.equal(target.hp,target.maxHp);
 assert.ok(command(s,{type:'target',id:target.id}));
 wait(s,100);assert.ok(target.hp<target.maxHp);assert.equal(target.watch.mode,'chase');
 walk(s,1120,1520);walk(s,1120,560);
 const hurt=target.hp;
 wait(s,420);assert.equal(target.watch.mode,'guard');assert.equal(target.hp,hurt);
 assert.ok(Math.hypot(target.x-1920,target.y-1480)<15);resume(s,save);
});
test('previous attempt retains its arena and previous clear migrates only once',()=>{
 const held=begin(4,old),s=load(held);
 assert.equal(captureBattle(s).arenaId,'q11-adventure');
 assert.ok(actor(s,'sentinel'));assert.ok(!actor(s,SOURCE));
 const fresh=load(begin(4));command(fresh,{type:'retreat'});
 assert.throws(()=>finish(held,fresh),/Stale terminal/);
 const saved=initialSave(old,Q2_LEDGER);
 saved.rewardedIds.push('q11-first-s1','q11-first-s4');saved.restoredIds.push('q11-r1','q11-r4');
 const next=migrateSave(saved,chapter,Q2_LEDGER).save;
 assert.equal(next.items[next.equipment.vasilisa].definitionId,'mirror');
 assert.deepEqual(next.balances,saved.balances);
 assert.deepEqual(migrateSave(next,chapter,Q2_LEDGER).save,next);
});
test('reject phantom echoes, malformed search state and a forged optional-only settlement',()=>{
 const save=begin(4),s=load(save);
 const broken=captureBattle(s);
 actor(broken,SEAL).hp=0;actor(broken,SOURCE).echoPending=true;
 assert.throws(()=>restoreBattle(chapter,toProgressView(save),broken),/echo without seal/);
 actor(s,'volkolak').watch.mode='infinite';
 assert.throws(()=>resume(s,save),/territorial/);
 const v=load(save);actor(v,SEAL).hp=0;v.visitedPlaces=['secret'];v.phase='result';v.result={kind:'victory'};
 assert.throws(()=>finish(save,v));assert.equal(save.balances.supplies,0);
});
test('a late write cannot undo a discovery or repair the broken seal',()=>{
 const save=begin(4),s=load(save);
 travel(s,'entry-fork','lower-a','lower-b','ruins-path');strike(s,SEAL);
 const checkpoint=resume=>({type:'checkpoint-battle',sessionId:'session',runId:'owner',resume});
 const ack=applyAction(save,checkpoint(captureBattle(s)),chapter,Q2_LEDGER).save;
 const next=captureBattle(s);next.visitedPlaces.pop();
 assert.throws(()=>applyAction(ack,checkpoint(next),chapter,Q2_LEDGER),/lost a discovery/);
 actor(s,SEAL).hp=62;command(s,{type:'retreat'});
 assert.throws(()=>finish(ack,s),/restored a guardian/);
 assert.equal(ack.attemptLedger.session.status,'reserved');
});
test('a wounded hunter loses sight at the bend, returns home and can be engaged again',()=>{
 const s=load(begin(4));
 travel(s,'entry-fork','upper-a');walk(s,1470,560);wait(s,40);
 const wolf=actor(s,'volkolak');
 assert.equal(wolf.watch.mode,'chase');assert.ok(wolf.hp<wolf.maxHp);
 step(s,{x:-1,y:0,dodge:true});walk(s,1120,560);walk(s,1120,1520);walk(s,555,1520);const hp=wolf.hp;
 wait(s,600);
 assert.equal(wolf.watch.mode,'guard');assert.equal(wolf.hp,hp);
 assert.ok(Math.hypot(wolf.x-1680,wolf.y-560)<15);
 walk(s,1120,1520);walk(s,1120,560);walk(s,1320,560);
 assert.equal(wolf.watch.mode,'chase');
});
test('a ranged party can win after taking the other key and collect a missed cache on replay',()=>{
 const init=initialSave(chapter,Q2_LEDGER);
 init.rewardedIds.push('q11-first-s1','q11-first-s3','q11-first-s4');
 init.restoredIds.push('q11-r1','q11-r3','q11-r4');
 init.contentVersion=old.configVersion;
 const prior=migrateSave(init,chapter,Q2_LEDGER).save;
 const team=applyAction(prior,{type:'squad',squadIds:['vasilisa','ivan','yaga'],activeHeroId:'vasilisa'},chapter,Q2_LEDGER).save;
 const save=begin(4,chapter,team),s=load(save);
 travel(s,'entry-fork','middle-a','secret-path','secret-path-back','middle-b','last-a');
 walk(s,3880,1520);strike(s,SOURCE);
 assert.ok(Math.hypot(s.player.x-4160,s.player.y-1520)>250);
 const won=finish(save,s);
 assert.equal(won.balances.supplies,2);assert.deepEqual(won.items,prior.items);
 assert.deepEqual(won.restoredIds,prior.restoredIds);
});
