import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT,canStand} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent,heroLab} from '../test-build/factory-content.js';
import {bestiaryRegion} from '../test-build/bestiary-region.js';
import {chapterArenas,layouts} from '../test-build/chapter-arenas.js';
import {initialSave,toProgressView,Q2_LEDGER,applyAction,migrateSave} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {step,command,getZone} from '../test-build/core.js';
const old=grayboxContent(unifiedContent(DEFAULT_CONTENT)),chapter=chapterArenas(old);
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
test('distinct floors with connected melee approaches to every spawn and room to circle',()=>{
 assert.equal(new Set(Object.values(layouts).map(l=>JSON.stringify(l.zone))).size,4);
 for(const l of Object.values(layouts)){
  const {spawn,walls,bounds}=l.zone,queue=[spawn],seen=new Set();
  for(let i=0;i<queue.length;i++){
   const p=queue[i];
   for(const [x,y] of [[20,0],[-20,0],[0,20],[0,-20]]){
    const q={x:p.x+x,y:p.y+y},key=q.x+','+q.y;
    if(!seen.has(key)&&canStand(q,20,walls,bounds)){queue.push(q);seen.add(key)}
   }
  }
  for(const p of l.enemySpawns)assert.ok(queue.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<22));
 }
});
test('both previous profiles resume the exact old floor and enemies, then leave it',()=>{
 for(const prior of [old,bestiaryRegion(heroLab(old))])for(const n of prior===old?[1,2]:[1,2,3,5]){
  const c=chapterArenas(prior),save=begin(n,prior);
  delete save.session.attempt.resume.arenaId;
  const s=load(save,c);
  assert.deepEqual(getZone(s),getZone(load(save,prior)));
  command(s,{type:'retreat'});const done=finish(save,s,c);
  assert.equal(done.attemptLedger.session.outcome,'retreat');
  s.result.committed=true;command(s,{type:'return'});assert.equal(s.content,c);
 }
});
test('wave warning is playable, survives serialization, preserves HP and never grants early victory',()=>{
 const save=begin(1),s=load(save);
 for(let i=0;i<1800&&!s.waveArrival;i++)step(s,{x:0,y:0,ability1:true});
 assert.ok(s.waveArrival);assert.equal(s.waveIndex,0);assert.equal(s.result,null);
 const next=restoreBattle(chapter,s.progress,captureBattle(s)),hp=s.player.hp;
 for(let i=0;i<90;i++)for(const battle of [s,next])step(battle,{x:0,y:1});
 assert.deepEqual(captureBattle(s),captureBattle(next));assert.equal(s.player.hp,hp);
 assert.equal(s.enemies[1].maxHp,300);assert.equal(s.waveIndex,1);
 command(s,{type:'retreat'});assert.deepEqual(finish(save,s).rewardedIds,[]);
});
test('first S3 victory grants an equipped recruit in the settlement, not on entry, loss or retry',()=>{
 let save=begin(3);
 assert.ok(!save.heroes.dobrynya);
 const fight=()=>{
  const s=load(save);
  for(let i=0;i<3000&&s.phase==='arena';i++){
   const e=s.enemies[0],x=e.x-s.player.x,y=e.y-s.player.y,far=Math.hypot(x,y)>68;
   step(s,{x:far?x:0,y:far?y:0,ability1:true,ability2:true,ultimate:true});
  }
  assert.equal(s.result?.kind,'victory');return s;
 };
 const victory=fight();
 assert.throws(()=>finish({...save,items:{...save.items,'recruit-dobrynya':{definitionId:'blade',level:5}}},victory));
 assert.ok(!save.heroes.dobrynya);
 save=finish(save,victory);assert.equal(save.items[save.equipment.dobrynya].definitionId,'blade');
 assert.throws(()=>finish(save,victory));
 const inventory=structuredClone(save.items);save=begin(3,chapter,save,'again');save=finish(save,fight());
 assert.deepEqual(save.items,inventory);assert.equal(save.rewardedIds.length,2);
});
test('previous clear in main profile upgrades once, with no second claim or squad rewrite',()=>{
 const save=initialSave(old,Q2_LEDGER);
 save.restoredIds.push('q11-r1','q11-r3');save.rewardedIds.push('q11-first-s1','q11-first-s3');
 const next=migrateSave(save,chapter,Q2_LEDGER);
 assert.ok(next.migrated&&next.save.heroes.dobrynya);assert.deepEqual(next.save.checkpoint,save.checkpoint);
 assert.deepEqual(next.save.rewardedIds,save.rewardedIds);assert.deepEqual(next.save.balances,save.balances);
 assert.equal(migrateSave(next.save,chapter,Q2_LEDGER).migrated,false);
});
