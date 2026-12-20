import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT,encounterUnlocked} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {chapterAdventure} from '../test-build/thicket.js';
import {initialSave,toProgressView,Q2_LEDGER,applyAction} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {step,command,getView,combatNote,skillPreview} from '../test-build/core.js';
import {roles,headPose} from '../test-build/gorynych.js';
import {project} from '../test-build/projection.js';
const c=chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT))));
const stage=c.encounters.find(e=>e.id==='q11-s6');
const apply=(save,action)=>applyAction(save,{sessionId:'run',runId:'owner',...action},c,Q2_LEDGER);
function fresh(keys=[1,3,4]){
 const save=initialSave(c,Q2_LEDGER);
 save.restoredIds=keys.map(i=>'q11-r'+i);save.rewardedIds=keys.map(i=>'q11-first-s'+i);
 return save;
}
function begin(save=fresh(),sessionId='run'){
 const checkpoint={...save.checkpoint,regionId:stage.regionId,point:{x:stage.x,y:stage.y}};
 return apply(save,{type:'begin-encounter',checkpoint,encounterId:stage.id,sessionId}).save;
}
const load=(save,b=save.session.attempt.resume)=>restoreBattle(c,toProgressView(save),b);
const finish=(save,s)=>apply(save,{type:'finish-encounter',sessionId:save.session.id,outcome:s.result.kind,proof:captureBattle(s)});
const wait=(s,n)=>{for(let i=0;i<n&&s.phase==='arena';i++)step(s,{x:0,y:0});};
test('S6 requires both keys in either order, never the two side quests',()=>{
 for(const keys of [[1],[1,3],[1,4],[1,2,4,5]]){
   const save=fresh(keys);
   assert.equal(encounterUnlocked(stage,save.restoredIds),false);
   assert.throws(()=>begin(save),/prerequisites/);
 }
 for(const keys of [[1,3,4],[1,4,3]]){
   const s=load(begin(fresh(keys)));
   assert.equal(getView(s).bossHp,1560);
   assert.equal(s.enemies.length,3);
   for(const e of s.enemies){
     const {point}=headPose(e),p=project(e.x,e.y);
     assert.ok(Math.hypot(point.x-p.x,point.y+72-p.y)<1);
   }
 }
});
test('committed tells, flight and serial combinations survive resume and reject foreign moves',()=>{
 const save=begin();let s=load(save);
 Object.assign(s.player,{x:510,y:437});
 const seen=new Set();
 for(let tick=0;tick<640;tick++){
   step(s,{x:0,y:0});
   const tells=s.enemies.filter(e=>e.telegraph),shots=s.tactics.incoming??[];
   assert.ok(tells.length+shots.length<=1);
   const name=tells[0]?.telegraph.move??(shots.length?'flight':null);
   if(name&&!seen.has(name)){
     seen.add(name);
     const proof=captureBattle(s);
     s=load(save,proof);
     assert.deepEqual(captureBattle(s),proof);
     if(name==='flight')proof.tactics.incoming[0].owner=s.enemies[2].id;
     else proof.enemies.find(e=>e.telegraph).telegraph.move='stone';
     assert.throws(()=>load(save,proof));
   }
 }
 assert.deepEqual([...seen],['fireball','flight','breath','lunge']);
});
test('a later write cannot revive a head or convert a partial clear into victory',()=>{
 let save=begin();const s=load(save);
 s.enemies[0].hp=0;
 save=apply(save,{type:'checkpoint-battle',resume:captureBattle(s)}).save;
 const b=captureBattle(s);b.tick++;b.enemies[0].hp=1;
 assert.throws(()=>apply(save,{type:'checkpoint-battle',resume:b}),/restored a guardian/);
 assert.throws(()=>apply(save,{type:'finish-encounter',outcome:'victory',proof:{...captureBattle(s),outcome:'victory'}}),/terminal objective/);
 assert.ok(command(s,{type:'retreat'}));
 assert.equal(finish(save,s).save.restoredIds.includes('q11-r6'),false);
});
function clear(save,order,hero){
 let s=load(save);
 if(s.activeHeroId!==hero)assert.ok(command(s,{type:'swap',id:hero}));
 let count=3;const phases=[count];
 for(let i=0;i<9000&&s.phase==='arena';i++){
   const target=order.map(j=>s.enemies[j]).find(e=>e.hp);
   if(s.targetId!==target.id)assert.ok(command(s,{type:'target',id:target.id}));
   const x=target.x-s.player.x,y=target.y-s.player.y,near=Math.hypot(x,y)<95;
   step(s,{x:near?0:x,y:near?0:y,ability1:true,ability2:true,ultimate:true});
   const living=s.enemies.filter(e=>e.hp>0);
   assert.ok(s.enemies.every(e=>e.hp||!e.telegraph));
   if(living.length!==count){
     count=living.length;phases.push(count);
     if(count)s=load(save,captureBattle(s));
   }
 }
 assert.equal(s.result?.kind,'victory',JSON.stringify({tick:s.tick,hp:s.heroHp,heads:s.enemies.map(e=>e.hp)}));
 assert.deepEqual(phases,[3,2,1,0]);
 assert.equal(s.events.filter(e=>e.type==='result').length,1);
 return finish(save,s);
}
test('real melee and ranged contacts settle one reward across different priorities and a repeat',()=>{
 const first=clear(begin(),[0,1,2],'vanguard');
 assert.equal(first.outcome,'first-clear');
 const repeat=clear(begin(first.save,'again'),[2,1,0],'ranger');
 assert.equal(repeat.outcome,'already-claimed');
 assert.deepEqual(repeat.save.rewardedIds,first.save.rewardedIds);
 assert.deepEqual(repeat.save.restoredIds,first.save.restoredIds);
 assert.equal(repeat.save.balances.energy,16);
});
test('Ivan gains focus only for dodging inside the announced breath sector',()=>{
 for(const inside of [true,false]){
   const team=apply(fresh(),{type:'squad',squadIds:['ivan','vanguard','yaga'],activeHeroId:'ivan'}).save;
   const s=load(begin(team)),center=s.enemies[1];
   s.heroCombat.ivan.cooldowns.auto=50;
   s.tactics.dragon.cursor=1;s.tactics.dragon.ready=s.tick;
   Object.assign(s.player,{x:center.x-175,y:center.y});
   wait(s,1);assert.equal(center.telegraph.move,'breath');
   wait(s,70);
   if(!inside)s.player.x=center.x+175;
   step(s,{x:0,y:1,dodge:true});wait(s,6);
   assert.equal(s.heroCombat.ivan.focusUntil>s.tick,inside);
 }
});
test('one area hit can skip a phase, with one charge budget and a single settlement',()=>{
 const save=begin(),s=load(save);
 Object.assign(s.player,{x:573,y:508});
 for(const e of s.enemies)e.hp=1;
 s.heroCombat.vanguard.cooldowns.auto=99;
 step(s,{x:0,y:0,ability1:true,aim:{x:1,y:0}});wait(s,30);
 assert.equal(s.result?.kind,'victory');
 assert.equal(s.events.filter(e=>e.type==='result').length,1);
 assert.ok(Math.abs(s.heroCombat.vanguard.ultimate-c.combat.ultimateGainPerHit)<.001);
 const done=finish(save,s);
 assert.equal(done.outcome,'first-clear');
 assert.equal(done.save.balances.energy,18);
 assert.throws(()=>finish(done.save,s));
});
test('each possible last head chains three fixed warnings with a longer recovery, never a dead attack',()=>{
 for(let last=0;last<3;last++){
   const save=begin(),s=load(save);
   const target=s.enemies[last];
   for(const e of s.enemies)if(e!==target)e.hp=0;
   Object.assign(s.player,{x:target.x-135,y:target.y});
   s.heroCombat.vanguard.cooldowns.auto=50;
   const breaks=[];
   for(let i=0;i<680&&breaks.length<3;i++){
     const was=target.telegraph;
     wait(s,1);
     if(was&&!target.telegraph){
       assert.equal(was.move,roles[last]);
       breaks.push(s.tactics.dragon.ready-s.tick);
     }
     assert.ok(s.enemies.every(e=>e.hp||!e.telegraph));
   }
   assert.deepEqual(breaks,[14,14,94]);
 }
});

test('last head beyond reach rejects a short tap, deliberate aim still costs a cooldown',()=>{
 for(const index of [0,1,2]){
   for(const aim of [undefined,{x:-1,y:0}]){
     const s=load(begin()),target=s.enemies[index];
     for(const e of s.enemies)if(e!==target)e.hp=0;
     s.player.x=target.x-430;s.player.y=target.y;
     assert.ok(command(s,{type:'target',id:target.id}));
     const hp=target.hp;
     step(s,{x:0,y:0,ability1:true,aim});
     if(aim)assert.ok(s.heroCombat.vanguard.cooldowns.ability1>0);
     else {
       assert.equal(s.heroCombat.vanguard.cooldowns.ability1,0);
       assert.match(combatNote(s).text,/Подойдите/);
       assert.ok(!s.events.some(e=>e.type==='skill'));
     }
     for(let i=0;i<16;i++)step(s,{x:0,y:0});
     assert.equal(target.hp,hp);
     assert.match(combatNote(s).text,aim?/Промах/:/Подойдите/);
     assert.ok(!('note' in captureBattle(s)));
   }
 }
});
test('a pinned head keeps its own distance when another is in reach, and only foreground paint fades',async()=>{
 const {obscuresHero}=await import('../test-build/encounter-art-model.js');
 const s=load(begin()),target=s.enemies[0];
 Object.assign(s.player,{x:s.enemies[2].x,y:s.enemies[2].y});
 assert.ok(command(s,{type:'target',id:target.id}));
 const before=structuredClone(s);
 const preview=skillPreview(s,'ability1');
 assert.equal(preview.targetId,target.id);
 assert.equal(preview.status,'away');
 assert.equal(preview.short,'Далеко');
 for(const e of s.enemies){
   assert.ok(obscuresHero(e,{x:e.x-5,y:e.y-5}));
   assert.ok(!obscuresHero(e,{x:e.x+5,y:e.y+5}));
 }
 const likho={...target,art:'bestiary',definitionId:'likho'};
 assert.ok(obscuresHero(likho,{x:likho.x-20,y:likho.y-20}));
 assert.ok(!obscuresHero(likho,{x:likho.x+20,y:likho.y+20}));
 assert.deepEqual(s,before);
});

import {dragonHeroDepth} from '../test-build/encounter-art-model.js';
test('The hero crosses each neck at its own ground contact within the authored composite',()=>{
 const s=load(begin()),ordered=[...s.enemies].reverse();
 for(const [i,e] of ordered.entries()){
  assert.equal(dragonHeroDepth(s.enemies,{x:e.x,y:e.y-1}),3.5+i);
  assert.equal(dragonHeroDepth(s.enemies,{x:e.x,y:e.y+1}),4.5+i);
  e.hp=0;
  assert.equal(dragonHeroDepth(s.enemies,{x:e.x,y:e.y-1}),4.5+i);
 }
});
