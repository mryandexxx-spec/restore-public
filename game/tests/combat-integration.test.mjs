import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as core from '../test-build/core.js';
import * as progression from '../test-build/progression.js';
import * as factory from '../test-build/factory-content.js';
import {FixedClock} from '../test-build/clock.js';
import {FeedbackTimeline} from '../test-build/feedback.js';
import {CombatCues,CameraImpulse} from '../test-build/combat-cues.js';
import {drawFeedback} from '../test-build/combat-feedback.js';
import {fixture} from './projectile-cases.mjs';
import {meleeFixture} from './feedback-cases.mjs';
const api={...core,...progression,...factory},idle={x:0,y:0};

// Presentation sees one final state per real host frame, after 1/2/up to5 core
// ticks. Compare every authoritative tick, not wall time lost to the catch-up cap.
function replay(weapon,frameDeltas,enabled,reduced=false){
 const setup=weapon==='blade'?{s:meleeFixture(api),input:{...idle,ability1:true,aim:{x:1,y:0}}}:fixture(api,{weapon,distance:'mid',direction:{x:1,y:0},pattern:weapon==='composite-bow'?'burst':'parallel'});
 const {s,input}=setup,clock=new FixedClock(),feedback=new FeedbackTimeline(!enabled),cues=new CombatCues(),camera=new CameraImpulse(),hash=createHash('sha256');
 let timestamp=0,ticks=0,frames=0,seenContact=false;const sounds=[];clock.reset(0);
 while(ticks<180){
  const delta=frameDeltas[frames++%frameDeltas.length];timestamp+=delta;
  clock.advance(timestamp,()=>{
   if(ticks>=180)return;
   core.step(s,ticks===0?input:idle);ticks++;
   for(const h of Object.values(s.heroCombat))h.cooldowns.auto=999;
   hash.update(JSON.stringify(s));
  });
  const frozen=JSON.stringify(s);
  feedback.update(s,delta);sounds.push(...cues.read(s,enabled));camera.update(s,delta,reduced,enabled);
  seenContact ||= feedback.samples.some(v=>v.effect.feedback?.targetId!=='player'&&v.effect.feedback);
  assert.equal(JSON.stringify(s),frozen,'Presentation mutated the authoritative state');
  assert.deepEqual(cues.read(s,enabled),[],'Duplicate sound on a second render');
  assert.ok(Math.hypot(...Object.values(camera.diagnostics().offset))<=3);
  if(reduced||!enabled)assert.deepEqual(camera.diagnostics().offset,{x:0,y:0});
 }
 assert.equal(new Set(sounds.map(c=>c.kind+'/'+c.id)).size,sounds.length,'A consumed sound was replayed');
 core.command(s,{type:'retreat'});feedback.update(s,1000/30);assert.equal(feedback.samples.length,0);assert.deepEqual(cues.read(s,true),[]);assert.deepEqual(camera.update(s,1000/30,false),{x:0,y:0});
 core.command(s,{type:'return'});feedback.update(s,1000/30);assert.equal(feedback.diagnostics().tracked,0);
 return{digest:hash.digest('hex'),seenContact,droppedMs:clock.totalDroppedMs};
}
test('integrated melee/bow/composite/ice/fire consumers preserve every core tick at60/30, jitter, dropped frames and effects off',()=>{
 for(const weapon of ['blade','bow','composite-bow','staff','fire-staff']){
  const baseline=replay(weapon,[1000/60],false);
  for(const [schedule,reduced] of [[[1000/60],false],[[1000/30],false],[[1000/30],true],[[17,49,11,67,23],false],[[17,1000,33,17],false]]){
   const actual=replay(weapon,schedule,true,reduced);assert.equal(actual.digest,baseline.digest,weapon+' core trace');
   if(schedule.length===1)assert.ok(actual.seenContact,weapon+' was never represented at a regular render');
   if(schedule.includes(1000))assert.ok(actual.droppedMs>0,'The dropped-frame case did not exercise the host cap');
  }
 }
});
test('128 overlapping contacts retain critical marks while decorative fragments obey96/48/24 budgets without gameplay writes',()=>{
 for(const [fps,reduced,limit]of [[60,false,96],[30,false,48],[30,true,24]]){
  const s=meleeFixture(api);s.effects=Array.from({length:128},(_,i)=>({id:i+1,kind:'hit',x:700,y:380,radius:20,ttl:.4,maxTtl:.4,color:0,feedback:{sourceId:'player',targetId:'enemy',damage:1,fatal:false,tier:'auto',direction:{x:1,y:0}}}));s.effectSerial=128;
  const timeline=new FeedbackTimeline();timeline.update(s,16);assert.equal(timeline.samples.length,128);
  let fragments=0,centres=0;const ink=new Proxy({}, {get:(_,key)=>(...args)=>{if(key==='fillTriangle')fragments++;if(key==='fillCircle')centres++;return ink;}});
  const frozen=JSON.stringify(s);drawFeedback(ink,timeline,reduced,fps);
  assert.equal(fragments,limit);assert.equal(centres,128*3,'Decorative exhaustion hid a critical contact');assert.equal(JSON.stringify(s),frozen);
  timeline.reset(s);timeline.update(s,33);assert.equal(timeline.samples.length,0,'Pause/reset replayed overlapping old contacts');
 }
});
