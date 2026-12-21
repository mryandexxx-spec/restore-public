import {test} from 'node:test';
import assert from 'node:assert/strict';
import {c,begin,play,direct,fresh,clear} from './chapter-fixture.mjs';
import {scoutReward,receiptText} from '../test-build/scout.js';
import {storyLine,scenes} from '../test-build/story.js';
import {toProgressView} from '../test-build/progression.js';
import {getWorldZone,canApproachEncounter} from '../test-build/content.js';
import {WORLD_MAP} from '../test-build/graybox-layout.js';
import {itinerary,valley} from '../test-build/cartography.js';
import {nearby,createState,command,step} from '../test-build/core.js';
import {availableActivities} from '../test-build/activities.js';

test('ordinary approaches share scout admission, closed gates, exact world returns and committed changes',()=>{
 assert.equal(Object.keys(scenes).length,8);
 for(const id of Object.keys(scenes)){
  const e=c.encounters.find(x=>x.id===id),s=fresh(),map=e.regionId===WORLD_MAP.id?WORLD_MAP:valley(c);
  const closed=createState(c,{...toProgressView(s),regionId:e.regionId,point:{x:e.x,y:e.y}});
  if(e.requiredRestoredIds?.length)assert.equal(command(closed,{type:'scout',id}),false);
  s.restoredIds=e.requiredRestoredIds??[];
  const state=createState(c,{...toProgressView(s),regionId:e.regionId,point:map.spawn});
  const path=itinerary(map,getWorldZone(c,e.regionId,s.restoredIds).walls,state.player,e);
  assert.ok(path.length,id);
  for(const p of path)for(let i=0;;i++){
   const x=p.x-state.player.x,y=p.y-state.player.y,d=Math.hypot(x,y);
   if(d<5)break;
   assert.ok(i<1900,id);step(state,{x:x/d,y:y/d});
   assert.equal(state.phase,'world');
   assert.equal(nearby(state)?.id===id,canApproachEncounter(state.player,e));
  }
  const {x,y}=state.player;
  assert.equal(nearby(state)?.id,id);
  assert.ok(command(state,{type:'scout',id})&&command(state,{type:'decline'}));
  assert.deepEqual({x,y},{x:state.player.x,y:state.player.y});
  const grant=scoutReward(c,s,e);
  assert.match(grant,/опыта/);
  assert.match(scoutReward(c,{...s,rewardedIds:[e.rewardId]},e),/без награды/);
 }
});
test('all six offers rotate after victory with D preview and locked personal recipient',()=>{
 const owned=direct(),names=[];
 for(const site of ['q11-s1','q11-s3']){
  let save=owned;
  for(let i=0;i<3;i++){
   const e=availableActivities(c,save,site)[0],hunt=site==='q11-s3';
   names.push(e.id);
   const preview=scoutReward(c,save,e);
   assert.doesNotMatch(preview,/ур\. 4 с оружием/);
   const entered=begin(save,e.id,'vasilisa');
   const after=play(entered),receipt=receiptText(c,entered,after);
   const gain=e.id==='hunt-trail'?6:hunt?5:4;
   assert.ok(preview.includes('+'+gain+' припас'));
   assert.ok(receipt.includes('Василиса +'+(hunt?3:2)+' фрагм.'));
   for(const [key,n] of Object.entries({supplies:gain,teaching:hunt?20:15,skill:hunt?1:2,craft:hunt?2:1,energy:-2}))assert.equal(after.balances[key]-save.balances[key],n);
   assert.equal(after.growth.book.vasilisa.xp,180);
   assert.equal(after.growth.book.ranger.xp-save.growth.book.ranger.xp,hunt?35:25);
   save=after;
  }
 }
 assert.equal(new Set(names).size,6);
});
test('chapter closure, first recruit and remaining secret are distinct from an ordinary repeat',()=>{
 const save=direct(true),e=c.encounters.find(x=>x.id==='q11-s4');
 assert.match(scoutReward(c,save,e),/без награды.*тайник/);
 const won=clear(save,4,{cache:true});
 assert.doesNotMatch(scoutReward(c,won,e),/тайник/);
 assert.equal(won.balances.supplies-save.balances.supplies,2);
 const end=clear(won,6);
 assert.match(storyLine('q11-s6',true,end.restoredIds),/Степан/);
 assert.doesNotMatch(storyLine('q11-s6',true,end.restoredIds),/Василиса/);
 assert.match(storyLine('q11-s6',true,end.restoredIds,['vasilisa']),/Василиса/);
})

test('specific guardian durability stays out of old attempts and outside these two sites',async()=>{
 const {Q2_LEDGER}=await import('../test-build/progression.js');
 const {restoreBattle}=await import('../test-build/battle-resume.js');
 const {practice}=await import('../test-build/practice.js');
 for(const config of [Q2_LEDGER,undefined]){
  const s=clear(fresh(config),1,{config});
  const started=begin(s,'q11-s3',undefined,config);
  const proof=started.session.attempt.resume,enemy=proof.enemies[0];
  const base=c.enemies.find(e=>e.id===enemy.definitionId).maxHp;
  assert.equal(enemy.maxHp,config?base:Math.round(base*1.35));
  assert.ok(restoreBattle(c,toProgressView(started),proof));
  const other=config?Math.round(base*1.35):base;
  assert.throws(()=>restoreBattle(c,toProgressView(started),{...proof,enemies:[{...enemy,hp:other,maxHp:other}]}));
  const done=play(started,{config});
  const t=practice(c,done,done.checkpoint.point,'q11-s3',[{hero:'vanguard',item:'starter-vanguard'}]);
  assert.equal(t.enemies[0].maxHp,enemy.maxHp);
 }
});
test('map and ledger use the same locked cache table',async()=>{
 const {cacheSupplies,RULE_VERSION}=await import('../test-build/rewards.js');
 assert.deepEqual([undefined,2,RULE_VERSION].map(t=>cacheSupplies(c,t)),[1,2,2]);
});
