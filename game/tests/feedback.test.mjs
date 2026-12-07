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
  for(let i=0;i<25;i++)t.update(s,16);
  assert.equal(t.samples.length,0);assert.ok(t.diagnostics().tracked<=128);assert.deepEqual(s,before);
  t.reset(s);t.update(s,0);assert.equal(t.samples.length,0);
  const slow=new FeedbackTimeline();slow.update(s,0);slow.update(s,400);assert.equal(slow.samples.length,0);
  core.command(s,{type:'return'});t.update(s,16);assert.equal(t.diagnostics().tracked,0);
});
test('reduced motion, active input and swapped hero suppress local figure accents',()=>{
  const s=meleeFixture(api);s.enemies[0].telegraph={x:s.player.x,y:s.player.y,radius:82,remaining:.02,duration:.85};
  core.step(s,idle);core.step(s,idle);
  const t=new FeedbackTimeline();t.update(s,0);t.update(s,40);
  assert.ok(Math.abs(t.accent(s.player,false).x)>0);
  assert.deepEqual(t.accent(s.player,true),{x:0,y:0,warmth:0});
  s.player.pose='dodge';assert.deepEqual(t.accent(s.player,false),{x:0,y:0,warmth:0});
  core.command(s,{type:'swap',id:'warden'});t.update(s,0);assert.equal(t.samples.length,0);
});
test('dodge dust is one snapshot at departure, not a trailing timer; no ghosts on retreat',()=>{
  const s=meleeFixture(api),t=new FeedbackTimeline();core.step(s,{x:1,y:0,dodge:true});
  t.update(s,16);assert.equal(t.samples.filter(v=>v.effect.kind==='dodge-dust').length,1);
  const at=structuredClone(s.effects.find(e=>e.kind==='dodge-dust'));core.step(s,idle);t.update(s,16);
  assert.equal(s.effects.find(e=>e.kind==='dodge-dust').x,at.x);assert.equal(s.effects.find(e=>e.kind==='dodge-dust').y,at.y);
  core.command(s,{type:'retreat'});t.update(s,16);assert.equal(t.samples.length,0);
});
