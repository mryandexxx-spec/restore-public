import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as core from '../test-build/core.js';
import * as progression from '../test-build/progression.js';
import * as factory from '../test-build/factory-content.js';
import {CombatCues,CameraImpulse} from '../test-build/combat-cues.js';
import {SOUND_KINDS,soundSamples,duration} from '../test-build/sound-recipes.js';
import {SoundPort} from '../test-build/audio.js';
import {runCase} from './projectile-cases.mjs';
import {meleeFixture} from './feedback-cases.mjs';
const api={...core,...progression,...factory};

test('original foley recipes have bounded mix headroom, smooth endpoints and distinct reproducible variants',()=>{
 const hashes=new Set();let seconds=0,peak=0;
 for(const kind of SOUND_KINDS)for(let variant=0;variant<2;variant++){
  const a=soundSamples(kind,48000,variant),b=soundSamples(kind,48000,variant);
  assert.deepEqual(a,b);assert.equal(a.length,Math.floor(48000*duration(kind)));assert.ok(a[0]===0);
  const hash=createHash('sha256').update(new Uint8Array(a.buffer)).digest('hex');assert.ok(!hashes.has(hash));hashes.add(hash);
  const p=Math.max(...a.map(Math.abs));peak=Math.max(peak,p);assert.ok(p>.02&&p<.25,kind+' peak '+p);assert.ok(Math.abs(a.at(-1))<.001);
  assert.ok(a.every(Number.isFinite));seconds+=duration(kind);
 }
 assert.ok(peak*.55*1.1*6+.01<1,'six voices and the existing quiet bed retain headroom');
 assert.ok(seconds*48000*4<1100000,'cached SFX, two variants at 48 kHz, under 1.1 MB');
});
test('release/hit/wall/miss/cancel/swap/retreat use real facts once, without changing simulation',()=>{
 for(const weapon of ['bow','fire-staff','staff','composite-bow'])for(const outcome of ['hit','miss','wall','cancel','swap','retreat']){
  const c={weapon,distance:'mid',direction:{x:1,y:0},pattern:weapon==='composite-bow'?'burst':'parallel',outcome};
  const timeline=new CombatCues(),sounds=[];
  const traced=runCase(api,c,s=>{
   const before=structuredClone(s),batch=timeline.read(s,true);sounds.push(...batch);assert.deepEqual(s,before);assert.deepEqual(timeline.read(s,true),[]);
  });
  assert.deepEqual(traced,runCase(api,c));
  if(outcome==='cancel'||outcome==='swap')assert.ok(!sounds.some(c=>c.kind.endsWith('release')));
  else assert.ok(sounds.some(c=>c.kind=== (weapon.includes('bow')?'bow-release':weapon==='fire-staff'?'fire-release':'ice-release')));
  if(outcome==='wall')assert.ok(sounds.some(c=>c.kind==='wall'));
  if(outcome==='miss'||outcome==='wall')assert.ok(!sounds.some(c=>c.kind.endsWith('-hit')));
 }
});
test('mute/pause consumes existing cues; fatal contact is one kill; real incoming damage is hurt',()=>{
 const s=meleeFixture(api,{outcome:'fatal'}),c=new CombatCues();
 core.step(s,{x:0,y:0,ability1:true,aim:{x:1,y:0}});for(let i=0;i<10;i++)core.step(s,{x:0,y:0});
 const sounds=c.read(s,true);assert.equal(sounds.filter(c=>c.kind==='kill').length,1);assert.deepEqual(c.read(s,true),[]);
 const mute=new CombatCues();assert.deepEqual(mute.read(s,false),[]);assert.deepEqual(mute.read(s,true),[]);
 const incoming=meleeFixture(api);incoming.enemies[0].telegraph={x:incoming.player.x,y:incoming.player.y,radius:100,remaining:.001,duration:1};core.step(incoming,{x:0,y:0});
 assert.ok(new CombatCues().read(incoming,true).some(c=>c.kind==='hurt'));
 c.reset(s);assert.deepEqual(c.read(s,true),[]);
});
test('camera impulse is bounded, tiered, once per contact group; reduced motion, pause, retreat and 30/60 clocks settle',()=>{
 for(const dt of [1000/60,1000/30]){
  const s=meleeFixture(api),c=new CameraImpulse();
  s.effects=[{id:++s.effectSerial,kind:'hit',x:0,y:0,radius:20,ttl:.4,maxTtl:.4,color:0,feedback:{sourceId:'a',targetId:'b',damage:1,fatal:false,tier:'auto',direction:{x:1,y:0}}}];
  c.update(s,dt,false);assert.equal(c.diagnostics().triggered,0);
  const strong=structuredClone(s.effects[0]);strong.id=++s.effectSerial;strong.feedback.tier='ultimate';s.effects.push(strong);
  const copy=structuredClone(s);c.update(s,dt,false);
  let moved=false;for(let i=0;i<30;i++){const at=c.update(s,dt,false);assert.ok(Math.hypot(at.x,at.y)<=3);moved ||= Math.hypot(at.x,at.y)>0;}
  assert.ok(moved);assert.equal(c.diagnostics().triggered,1);assert.deepEqual(s,copy);assert.deepEqual(c.diagnostics().offset,{x:0,y:0});
  strong.id=++s.effectSerial;c.update(s,dt,true);assert.deepEqual(c.diagnostics().offset,{x:0,y:0});c.update(s,dt,false);assert.equal(c.diagnostics().triggered,1);
  strong.id=++s.effectSerial;c.update(s,dt,false,false);c.update(s,dt,false);assert.equal(c.diagnostics().triggered,1);
  core.command(s,{type:'retreat'});assert.deepEqual(c.update(s,dt,false),{x:0,y:0});
 }
});

// Browser API seam; tests external state transitions and late promise completion.
class Node {playbackRate={value:1};gain={value:1};connect(){}disconnect(){}start(){}stop(){} }
class Context {
 static instances=[];
 constructor(){Context.instances.push(this);this.state='suspended';this.currentTime=0;this.sampleRate=48000;this.destination={};}
 createGain(){return new Node();}createBufferSource(){return new Node();}
 createBuffer(channels,length,sampleRate){const data=new Float32Array(length);return{length,sampleRate,getChannelData:()=>data};}
 async resume(){this.state='running';this.onstatechange?.();}async suspend(){this.state='suspended';}async close(){this.state='closed';}
}
globalThis.window={AudioContext:Context};
test('SoundPort handles six voices, critical priority, deduplication, interruption, mute and destroy',async()=>{
 const port=new SoundPort();port.resume();assert.equal(Context.instances.length,0);await port.setEnabled(true);const ctx=Context.instances.at(-1);
 for(const k of ['bow-release','ice-release','fire-release','blade-swing','ward','wall'])port.play(k);
 assert.equal(port.diagnostics().activeEffects,6);port.play('hurt');port.play('hurt');port.play('kill');assert.equal(port.diagnostics().activeEffects,6);assert.equal(port.diagnostics().counts.hurt,1);assert.equal(port.diagnostics().counts.kill,1);
 ctx.state='interrupted';ctx.onstatechange();assert.equal(port.diagnostics().activeEffects,0);assert.equal(port.diagnostics().activeMusic,0);const n=port.diagnostics().played;port.play('hurt');assert.equal(port.diagnostics().played,n);
 port.resume();await Promise.resolve();assert.equal(port.diagnostics().activeMusic,1);port.resume();assert.equal(port.diagnostics().activeMusic,1);
 await port.setEnabled(false);assert.equal(port.diagnostics().activeMusic,0);assert.equal(port.diagnostics().activeEffects,0);port.play('hurt');assert.equal(port.diagnostics().played,n);
 port.destroy();await port.setEnabled(true);assert.equal(port.diagnostics().status,'off');assert.equal(ctx.state,'closed');
});
test('late AudioContext.resume cannot resurrect audio after pause or mute',async()=>{
 for(const mute of [false,true]){
  let finish;class SlowContext extends Context{resume(){return new Promise(resolve=>{finish=()=>{this.state='running';this.onstatechange?.();resolve();};});}}
  window.AudioContext=SlowContext;const port=new SoundPort();port.resume();const pending=port.setEnabled(true);
  if(mute)await port.setEnabled(false);else port.pause();finish();await pending;await Promise.resolve();
  assert.equal(port.diagnostics().activeMusic,0);assert.equal(port.diagnostics().activeEffects,0);assert.equal(port.diagnostics().contextState,'suspended');port.destroy();
 }
 window.AudioContext=Context;
});
test('the three head warnings take precedence over a busy mix, once each, without replay after mute',async()=>{
 const port=new SoundPort();port.resume();await port.setEnabled(true);
 const threats=['fireball','breath','lunge'];
 for(const cue of ['bow-release','ice-release','fire-release','blade-swing','ward','wall'])port.play(cue);
 for(const cue of threats){
  port.play(cue,'skill');port.play(cue,'skill');
  assert.equal(port.diagnostics().counts[cue],1,cue);
 }
 assert.equal(port.diagnostics().peakEffects,6);
 await port.setEnabled(false);
 for(const cue of threats)port.play(cue,'skill');
 await port.setEnabled(true);
 for(const cue of threats)assert.equal(port.diagnostics().counts[cue],1);
 port.destroy();
});
