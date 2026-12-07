import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../test-build/core.js';
import * as progression from '../test-build/progression.js';
import { FeedbackTimeline } from '../test-build/feedback.js';
import { meleeCases, meleeRun, meleeFixture } from './feedback-cases.mjs';
const api = {...core,...progression};
const idle={x:0,y:0};

test('64 melee per-tick golden traces preserve HP, cadence, charge, AI, dodge, swap and result',()=>{
  const golden=JSON.parse(readFileSync(new URL('./fixtures/feedback-parity.json',import.meta.url)));
  assert.equal(golden.baseline,'be5b6a7503a80b540975f5aaf910a75b5943c235');
  assert.deepEqual(meleeCases().map(c=>({case:c,digest:meleeRun(api,c)})),golden.cases);
});
test('only actual damage creates identified reactions, with three tiers and fatal outcome',()=>{
  const tiers=new Set();let fatalities=0,incoming=0;
  for(const c of meleeCases()) {
    const seen=new Set();
    meleeRun(api,c,s=>{
      for(const effect of s.effects) if(effect.feedback&&!seen.has(effect.id)) {
        seen.add(effect.id); const cue=effect.feedback;
        assert.ok(cue.damage>0);assert.ok(cue.sourceId&&cue.targetId);
        tiers.add(cue.tier);if(cue.fatal)fatalities++;
        if(cue.targetId==='player'){incoming++;assert.ok(s.progress.squad.includes(cue.heroId));}
        if(c.outcome==='wall'||c.outcome==='miss'&&c.action!=='ability2') assert.fail('No hit cue on blocked/missed strike');
      }
    });
  }
  assert.deepEqual([...tiers].sort(),['auto','skill','ultimate']);assert.ok(fatalities>0&&incoming>0);
});
test('repeated renders, result freeze, pause, dropped frames and retreat cannot replay old cues',()=>{
  const s=meleeFixture(api,{outcome:'fatal'});core.step(s,{...idle,ability1:true,aim:{x:1,y:0}});
  while(s.phase==='arena')core.step(s,idle);
  const t=new FeedbackTimeline(); const before=structuredClone(s);
  t.update(s,16);assert.ok(t.samples.some(sample=>sample.effect.feedback?.fatal));
  for(let i=0;i<55;i++)t.update(s,16);
  assert.equal(t.samples.length,0);assert.ok(t.diagnostics().tracked<=128);assert.deepEqual(s,before);
  t.reset(s);t.update(s,0);assert.equal(t.samples.length,0);
  const slow=new FeedbackTimeline();slow.update(s,0);slow.update(s,900);assert.equal(slow.samples.length,0);
  core.command(s,{type:'return'});t.update(s,16);assert.equal(t.diagnostics().tracked,0);
});
test('reduced motion and active input suppress lean while keeping red damage feedback; swap discards stale cues',()=>{
  const s=meleeFixture(api);s.enemies[0].telegraph={x:s.player.x,y:s.player.y,radius:82,remaining:.02,duration:.85};
  core.step(s,idle);core.step(s,idle);
  const t=new FeedbackTimeline();t.update(s,0);t.update(s,40);
  assert.ok(Math.abs(t.accent(s.player,false).x)>0);
  assert.equal(t.accent(s.player,true).x,0);assert.ok(t.accent(s.player,true).warmth>.5);
  s.player.pose='dodge';assert.equal(t.accent(s.player,false).x,0);assert.ok(t.accent(s.player,false).warmth>.5);
  core.command(s,{type:'swap',id:'warden'});t.update(s,0);assert.ok(t.samples.every(v=>v.effect.sourceId),'Only independent enemy slash can remain after hero swap');
});
test('dodge dust is one snapshot at departure, not a trailing timer; no ghosts on retreat',()=>{
  const s=meleeFixture(api),t=new FeedbackTimeline();core.step(s,{x:1,y:0,dodge:true});
  t.update(s,16);assert.equal(t.samples.filter(v=>v.effect.kind==='dodge-dust').length,1);
  const at=structuredClone(s.effects.find(e=>e.kind==='dodge-dust'));core.step(s,idle);t.update(s,16);
  assert.equal(s.effects.find(e=>e.kind==='dodge-dust').x,at.x);assert.equal(s.effects.find(e=>e.kind==='dodge-dust').y,at.y);
  core.command(s,{type:'retreat'});t.update(s,16);assert.equal(t.samples.length,0);
});

test('enemy blade strike emits a shared slash even on dodge/miss, never after cancelled warning',()=>{
  for(const missed of [false,true]) {
    const s=meleeFixture(api),e=s.enemies[0];
    e.telegraph={x:s.player.x,y:s.player.y,radius:82,remaining:.01,duration:.85};
    const hp=s.player.hp;if(missed){s.player.y+=200;}
    core.step(s,idle);
    const cue=s.effects.find(v=>v.sourceId===e.id&&v.kind==='slash');
    assert.ok(cue&&cue.melee);assert.ok(!cue.heroId);
    assert.equal(s.player.hp<hp,!missed);
    const timeline=new FeedbackTimeline();timeline.update(s,0);
    assert.ok(timeline.samples.some(v=>v.effect.id===cue.id));
  }
  const s=meleeFixture(api);s.enemies[0].telegraph=null;core.step(s,idle);
  assert.ok(!s.effects.some(v=>v.sourceId));
});
