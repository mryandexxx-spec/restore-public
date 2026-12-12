import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {heroLab,unifiedContent} from '../test-build/factory-content.js';
import {bestiaryTrial,bestiaryFrame,bestiaryDefs,BEAST_SCALE,moves,drainAmount} from '../test-build/bestiary.js';
import {bestiaryData} from '../test-build/bestiary-data.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {WORLD_MAP} from '../test-build/graybox-layout.js';
import {initialSave,toProgressView} from '../test-build/progression.js';
import {createState,command,step,getZone} from '../test-build/core.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';

const ordinary=grayboxContent(unifiedContent(DEFAULT_CONTENT));
const tick=(s,n=1)=>{while(n-->0)step(s,{x:0,y:0})};
function fixture(group='upyr'){
 const c=bestiaryTrial(heroLab(ordinary),group);
 const p=toProgressView(initialSave(c)),at=WORLD_MAP.places.find(p=>p.id==='outskirts');
 p.regionId=WORLD_MAP.id;p.point={x:at.x,y:at.y};
 const s=createState(c,p);
 assert.ok(command(s,{type:'scout',id:'q11-s1'}));assert.ok(command(s,{type:'enter'}));
 for(const hero of Object.values(s.heroCombat))hero.cooldowns.auto=999;
 s.player.x=556;
 return s;
}
function drain(){
 const s=fixture(),e=s.enemies[0];e.hp=150;e.attackCooldown=0;e.cycle.next='drain';tick(s);
 assert.equal(e.telegraph.move,'drain');return s;
}
test('distinct optional pack identities, decoded caps, original campaigns unchanged',()=>{
 for(const def of bestiaryDefs){
  const {asset,masks}=bestiaryData[def.id],bytes=readFileSync('public/'+asset.file);
  assert.equal(bytes.length,asset.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
  assert.ok(asset.bytes<=750000&&asset.width*asset.height*4<=8*1024**2);
  assert.equal(masks.length,20);assert.ok(masks.every(m=>m.length===32&&m.some(n=>n>0)));
  assert.ok(!ordinary.enemies.some(e=>e.id===def.id));
 }
 assert.deepEqual(ordinary.encounters.find(e=>e.id==='q11-s1').enemySpawns.map(e=>e.enemyId),['sentinel','volkolak']);
});
test('upyr alternates two distinct committed moves with bounded recovery and resumes exactly',()=>{
 const s=fixture(),e=s.enemies[0];e.attackCooldown=0;e.hp=150;tick(s);
 assert.equal(e.telegraph.move,'claw');tick(s,36);assert.equal(s.player.hp,109);assert.equal(e.hp,150);
 assert.equal(bestiaryFrame(e),7);tick(s,70);assert.equal(e.telegraph.move,'drain');
 const copy=restoreBattle(s.content,s.progress,captureBattle(s));tick(s,56);tick(copy,56);
 assert.deepEqual(captureBattle(s),captureBattle(copy));assert.equal(s.player.hp,85);assert.equal(e.hp,155);assert.equal(bestiaryFrame(e),10);
 assert.equal(s.effects.filter(c=>c.healed).length,1);
});
test('parry before ward before drain, overkill cannot inflate healing, fatal counter never revives source',()=>{
 for(const [hp,shield,parry,gain] of [[125,24,false,0],[125,12,false,3],[125,0,true,2],[125,8,true,0],[5,0,false,1]]){
  const s=drain(),e=s.enemies[0];s.player.hp=s.heroHp.dobrynya=hp;
  if(shield)s.heroCombat.dobrynya.shield={hp:shield,source:'vasilisa',chargeLeft:0,until:100};
  tick(s,56);if(parry)s.heroCombat.dobrynya.parryUntil=100;tick(s);
  assert.equal(e.hp,150+gain-(parry?24:0));assert.equal(s.effects.some(c=>c.healed),gain>0);
 }
 const s=drain();s.enemies[0].hp=3;tick(s,56);step(s,{x:0,y:0,ability1:true});assert.equal(s.enemies[0].hp,0);
});
test('fixed tell: distance, invulnerability, cover, escape and death prevent drain',()=>{
 for(const alter of [s=>s.player.x-=150,s=>s.invulnerableFor=1,s=>getZone(s).walls.push({x:591,y:240,width:10,height:230}),s=>s.enemies[0].x+=210]){
  const s=drain();alter(s);tick(s,57);assert.equal(s.player.hp,125);assert.equal(s.enemies[0].hp,150);
 }
 const s=drain();s.enemies[0].hp=1;step(s,{x:0,y:0,ability2:true});tick(s,60);
 assert.equal(s.phase,'result');assert.equal(s.enemies[0].telegraph,null);assert.equal(s.player.hp,125);
});
test('healing caps are source-local, persistent and reject forged budgets',()=>{
 const s=drain(),e=s.enemies[0];e.hp=e.maxHp-1;assert.equal(drainAmount(e,100),1);
 e.hp=50;for(let i=0;i<10;i++)drainAmount(e,100);assert.equal(e.hp,64);assert.equal(e.cycle.healingLeft,0);
 const b=captureBattle(s);b.enemies[0].cycle.healingLeft=16;assert.throws(()=>restoreBattle(s.content,s.progress,b));
});
function bath(){
 const s=fixture('bath');s.player.x=362;
 for(const e of s.enemies)e.attackCooldown=999;
 return s;
}
test('stone is swept and non-parryable, frozen ray, cover and side exit, no duplicates after resume',()=>{
 for(const escape of ['wall','sidestep','none']){
  const s=bath(),e=s.enemies[0];e.attackCooldown=0;tick(s);
  assert.equal(e.telegraph.move,'stone');tick(s,48);assert.equal(s.tactics.incoming.length,1);
  const a=restoreBattle(s.content,s.progress,captureBattle(s));
  if(escape==='wall')getZone(a).walls.push({x:455,y:320,width:3,height:140});
  if(escape==='sidestep')a.player.y+=100;
  a.heroCombat.dobrynya.parryUntil=a.tick+70;
  tick(a,82);assert.equal(a.player.hp,escape==='none'?107:125);assert.equal(a.heroCombat.dobrynya.ultimate,0);
  assert.equal(a.tactics.incoming.length,0);
 }
});
test('four finite pulses do not consume curse, fixed field clears on death',()=>{
 for(const mode of ['stay','exit','kill']){
  const s=bath(),e=s.enemies[0];e.cycle.next='steam';e.attackCooldown=0;tick(s,58);
  const a=restoreBattle(s.content,s.progress,captureBattle(s));assert.equal(a.tactics.fields.length,1);
  a.heroCombat.dobrynya.curse={owner:a.enemies[1].id,until:a.tick+240};
  if(mode==='exit')a.player.y+=150;
  if(mode==='kill'){a.enemies[0].x=a.player.x+85;a.enemies[0].hp=1;step(a,{x:0,y:0,ability2:true})}
  tick(a,121);assert.equal(a.player.hp,mode==='stay'?105:125);
  assert.ok(a.heroCombat.dobrynya.curse);assert.equal(a.tactics.fields.length,0);
 }
});
test('curse follows its recipient, never amplifies its own caster, consumes on direct hit even under ward',()=>{
 for(const mode of ['stone','own','ward','swap','kill']){
  const s=bath(),[b,z]=s.enemies;z.attackCooldown=0;tick(s,110);assert.equal(s.heroCombat.dobrynya.curse.owner,z.id);
  if(mode==='own'||mode==='kill'){z.x=s.player.x+90;z.y=s.player.y;z.attackCooldown=0;}
  if(mode==='kill'){z.hp=1;step(s,{x:0,y:0,ability2:true});tick(s,14);assert.equal(s.heroCombat.dobrynya.curse,undefined);continue}
  if(mode==='swap')assert.ok(command(s,{type:'swap',id:'vasilisa'}));
  if(mode==='ward')s.heroCombat.dobrynya.shield={source:'vasilisa',hp:24,chargeLeft:0,until:300};
  if(mode!=='own'){b.attackCooldown=0;z.attackCooldown=999}
  tick(s,105);
  assert.equal(s.player.hp,({own:116,stone:102,ward:125,swap:82})[mode]);
  assert.equal(!!s.heroCombat.dobrynya.curse,['own','swap'].includes(mode));
  if(mode==='ward')assert.equal(s.heroCombat.dobrynya.shield.hp,1);
 }
});
test('one committed danger, valid handoffs, forged shot geometry rejected',()=>{
 const s=bath();for(const e of s.enemies)e.attackCooldown=0;tick(s,50);
 const b=captureBattle(s);b.tactics.incoming[0].end.x=2000;
 assert.throws(()=>restoreBattle(s.content,s.progress,b));
 for(let i=0;i<355;i++){
  assert.ok(s.enemies.filter(e=>e.telegraph).length+(s.tactics.incoming?.length??0)+(s.tactics.fields?.length??0)<=1);tick(s);
 }
});
function river(move='bind',group='river'){
 const s=fixture(group);s.player.x=362;
 for(const e of s.enemies)e.attackCooldown=999;
 const e=s.enemies[move==='dance'||move==='song'?1:0];
 e.cycle.next=move;e.attackCooldown=0;tick(s);
 assert.equal(e.telegraph.move,move);
 return s;
}
test('thread band resolves once at frozen line, respects cover, walking exit and dodge',()=>{
 for(const mode of ['stand','cover','walk','dodge']){
  const s=river();const a=restoreBattle(s.content,s.progress,captureBattle(s));
  if(mode==='cover')getZone(a).walls.push({x:455,y:320,width:3,height:140});
  for(let i=0;i<60;i++)step(a,{x:0,y:mode==='walk'?1:0,dodge:mode==='dodge'&&i===57});
  assert.equal(!!a.heroCombat.dobrynya.snared,mode==='stand');assert.equal(a.player.hp,125);
 }
});
test('snared speed 75%, dodge and skill stay available, active and reserve timers cannot refresh',()=>{
 const s=river('bind','hut'),d=s.heroCombat.dobrynya;
 d.curse={owner:s.enemies[1].id,until:220};tick(s,60);
 assert.deepEqual(d.snared,{until:166,lockUntil:286});assert.ok(d.curse);
 const free=restoreBattle(s.content,s.progress,captureBattle(s));delete free.heroCombat.dobrynya.snared;
 const x=s.player.x;for(const a of [s,free])step(a,{x:-1,y:0});
 assert.ok(Math.abs((x-s.player.x)/(x-free.player.x)-.75)<.00001);
 for(const a of [s,free])step(a,{x:0,y:1,dodge:true});
 assert.equal(s.player.y,free.player.y);assert.ok(s.dodgeRemaining>0);
 tick(s,12);step(s,{x:0,y:0,ability1:true});assert.ok(d.parryUntil>s.tick);
 const e=s.enemies[0];
 for(let i=0;i<2;i++){
  e.cycle.next='bind';e.attackCooldown=0;tick(s,61);
  assert.deepEqual(d.snared,{until:166,lockUntil:286});
 }
 const a=river();tick(a,60);command(a,{type:'swap',id:'vasilisa'});
 assert.equal(a.activeHeroId,'vasilisa');assert.ok(a.heroCombat.dobrynya.snared);assert.ok(!a.heroCombat.vasilisa.snared);
 const b=captureBattle(a);b.heroCombat.dobrynya.snared.lockUntil+=300;assert.throws(()=>restoreBattle(a.content,a.progress,b));
 tick(a,225);assert.ok(!a.heroCombat.dobrynya.snared);
});
test('song and thread do direct damage, projectile survives caster death, never tracks or roots',()=>{
 for(const move of ['thread','song']){
  const s=river(move),e=s.enemies[move==='thread'?0:1];
  tick(s,Math.round(e.telegraph.duration*60));assert.equal(s.tactics.incoming[0].move,move);
  e.hp=1;e.x=s.player.x+81;e.y=s.player.y;step(s,{x:0,y:0,ability2:true});tick(s,16);
  assert.equal(e.hp,0);assert.equal(s.tactics.incoming.length,1);tick(s,75);
  assert.equal(s.player.hp,move==='thread'?113:110);assert.equal(s.heroCombat.dobrynya.snared,undefined);
 }
});
test('dance after resume has four discrete pulses, time between pulses to cross, no slow or forced movement',()=>{
 for(const mode of ['stay','cross','walk']){
  const s=river('dance');tick(s,66);assert.equal(s.tactics.fields[0].move,'dance');
  const a=restoreBattle(s.content,s.progress,captureBattle(s));
  for(let i=1;i<=120;i++){
    if(mode==='cross')a.player.y=i%30===0?550:380;
    step(a,{x:0,y:mode==='walk'?1:0});
    assert.equal(a.player.hp,125-6*(mode==='stay'?Math.floor(i/30):mode==='walk'&&i>=30?1:0));
    if(mode==='stay')assert.equal(a.player.y,380);
  }
  assert.equal(a.tactics.fields.length,0);assert.ok(!a.heroCombat.dobrynya.snared);
 }
});
test('E1 combinations share one danger slot, both actors commit, unchanged wolf definition',()=>{
 for(const group of ['river','ford','pursuit','hut','steamhouse','bath']){
  const s=fixture(group),seen=new Set();
  for(const e of s.enemies)e.attackCooldown=0;
  if(group==='pursuit'||group==='ford')
    assert.deepEqual(s.content.enemies.find(d=>d.id==='volkolak'),ordinary.enemies.find(d=>d.id==='volkolak'));
  for(let i=0;i<450;i++){
    s.invulnerableFor=.1;tick(s);
    const tells=s.enemies.filter(e=>e.telegraph);
    for(const e of tells)seen.add(e.definitionId);
    assert.ok(tells.length+(s.tactics.incoming?.length??0)+(s.tactics.fields?.length??0)<=1,group);
  }
  assert.equal(seen.size,2,group);
 }
});

import {encounterArtContact} from '../test-build/encounter-art-model.js';
import {project,ISO_X,ISO_Y} from '../test-build/projection.js';

test('100 frames × both mirrors share projectile contacts including transparent gaps',()=>{
 for(const def of bestiaryDefs){
  const e={definitionId:def.id,x:640,y:320,art:def.art};
  const sampled=new Set(),foot=project(e.x,e.y);
  for(const move of moves[def.id])for(const pose of ['idle','walk','attack','hit','dead','skill']){
   for(let i=0;i<60;i++){
    Object.assign(e,{pose,hp:pose==='dead'?0:1,poseTime:i/60,cycle:{recovery:move},
      telegraph:pose==='skill'?{duration:1,remaining:1-i/60,move}:null});
    const frame=bestiaryFrame(e);
    if(sampled.has(frame))continue;
    sampled.add(frame);
    const mask=bestiaryData[def.id].masks[frame];
    for(const mirror of [-1,1]){
     e.facing={x:mirror,y:0};
     for(let row=0;row<32;row++)for(let col=0;col<32;col++){
      const px=foot.x+(col*8+4-128)*BEAST_SCALE*mirror,py=foot.y+(row*8+4-220)*BEAST_SCALE;
      const shot={x:(px/ISO_X+(py+72)/ISO_Y)/2,y:((py+72)/ISO_Y-px/ISO_X)/2,
       direction:{x:1,y:0},travelled:1,maximum:1,emitter:{x:0,y:-72},spec:{visual:'arrow',speed:600,radius:3}};
      assert.equal(encounterArtContact(shot,0,e)!==null,!!((mask[row]>>>col)&1),[def.id,frame,mirror,col,row].join('/'));
     }
    }
   }
  }
  assert.equal(sampled.size,20);
 }
});
