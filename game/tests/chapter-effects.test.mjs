import {test} from 'node:test';
import assert from 'node:assert/strict';
import {c,direct} from './chapter-fixture.mjs';
import {toProgressView} from '../test-build/progression.js';
import {combatNote,command,step,createState,getWeapon,getAbility,getSkillRange} from '../test-build/core.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {resolutions} from '../test-build/resolution.js';
import {factoryAssetPlan} from '../test-build/factory-plan.js';
import {protection} from '../test-build/stats.js';
const source=direct();
function fixture(id,rank=3,gear,style=0,star=2,second=0){
 const content=structuredClone(c);
 const stage=content.encounters.find(e=>e.id==='q11-s1');
 delete stage.waveSpawnIds;delete stage.waveWarningTicks;
 stage.enemySpawns=[{id:'one',enemyId:'sentinel',x:580,y:336}];
 if(second)stage.enemySpawns.push({id:'two',enemyId:'sentinel',x:580+(second>60?second:0),y:336+(second>60?0:second)});
 const def=content.enemies.find(e=>e.id==='sentinel');
 Object.assign(def,{maxHp:5000,speed:.001,kind:'mob',attackVisual:'blade'});
 if(second)delete def.projectileHurtProfile; // isolate known circular bodies for the two-contact bound
 const p=toProgressView(source);
 Object.assign(p,{regionId:stage.regionId,point:{x:stage.x,y:stage.y},activeHeroId:id,squad:[...new Set([id,'vanguard','ivan','ranger'])].slice(0,3)});
 Object.assign(p.growth.book[id],{ranks:{ability1:rank,ability2:rank,ultimate:rank},star,style,xp:400});
 p.heroes[id].level=6;
 if(gear)p.items[p.equipment[id]]={definitionId:gear,level:5};
 const s=createState(content,p);
 assert.ok(command(s,{type:'scout',id:stage.id})&&command(s,{type:'enter'}));
 Object.assign(s.player,{x:490,y:336,facing:{x:1,y:0}});
 for(const e of s.enemies)e.attackCooldown=999;
 for(const h of Object.values(s.heroCombat))h.cooldowns.auto=999;
 return s;
}
const idle={x:0,y:0};
const tick=(s,n)=>{for(let i=0;i<n;i++)step(s,idle)};
const cast=(s,key)=>step(s,{...idle,[key]:true});
function strike(s){
 s.enemies[0].telegraph={x:s.player.x,y:s.player.y,radius:90,remaining:1/60,duration:1,issuedTick:s.tick};
 step(s,idle);
}
const resume=s=>restoreBattle(s.content,s.progress,captureBattle(s));
test('defensive mastery requires contact and survives save boundaries',()=>{
 let s=fixture('vanguard');
 cast(s,'ability2');tick(s,8);
 assert.equal(s.heroCombat.vanguard.shield.hp,36);
 assert.equal(s.heroCombat.vanguard.wideUntil,undefined);
 strike(s);s=resume(s);
 assert.ok(s.heroCombat.vanguard.wideUntil>s.tick);
 cast(s,'ability1');assert.equal(s.heroCombat.vanguard.wideUntil,undefined);
 assert.ok(s.pendingHits[0].coneCos<.2);
 for(const near of [true,false]){
  s=fixture('dobrynya',3,'heavy-blade',1);
  assert.ok(factoryAssetPlan(s.progress).includes('factory-dobrynya-sun'));
  if(!near)s.player.x=280;
  cast(s,'ability1');tick(s,38);s=resume(s);
  s.heroCombat.dobrynya.cooldowns.ability2=3;
  strike(s);
  assert.equal(s.heroCombat.dobrynya.cooldowns.ability2<2,near);
  assert.equal(s.heroCombat.dobrynya.boostUntil-s.tick,360);
  assert.equal(!!resolutions(s).counts.counter,near);
  assert.ok(resolutions(s).counts.parry);
  assert.equal(!!resolutions(s).counts.hasten,near);
 }
 s=fixture('vasilisa',3,'ward-mirror',1);
 cast(s,'ability1');tick(s,25);s=resume(s);
 assert.ok(command(s,{type:'swap',id:'vanguard'}));
 const ward=s.heroCombat.vanguard.shield;
 assert.ok(ward.hp>36&&ward.until-s.tick>360);
 strike(s);const ready=s.heroCombat.vanguard.feastUntil;
 assert.ok(ready>s.tick);strike(s);assert.equal(s.heroCombat.vanguard.feastUntil,ready);
 assert.equal(resolutions(s).counts.wardBoost,1);
 assert.ok(s.heroCombat.vasilisa.boostUntil>s.tick);
 assert.equal(resume(s).heroCombat.vanguard.feastUntil,ready);
});
test('heal threshold, cleanse without lock reset, and zone snare once',()=>{
 const s=fixture('warden');
 s.heroCombat.warden.cooldowns.ability1=3;
 s.player.hp=s.heroHp.warden=20;cast(s,'ability2');
 assert.equal(resolutions(s).counts.heal,19);
 assert.match(combatNote(s).text,/I −1,2 с/);
 const idleSkill=fixture('warden');
 idleSkill.player.hp=idleSkill.heroHp.warden=20;cast(idleSkill,'ability2');
 assert.equal(resolutions(idleSkill).counts.hasten,undefined);
 assert.ok(s.heroCombat.warden.cooldowns.ability1<2);
 const r=fixture('ranger');
 r.heroCombat.ranger.snared={until:105,lockUntil:225};
 cast(r,'ability2');
 assert.deepEqual(r.heroCombat.ranger.snared,{until:r.tick,lockUntil:225});
 assert.equal(resolutions(r).counts.heal,undefined);
 let y=fixture('yaga',3,undefined,1);
 cast(y,'ability2');tick(y,40);
 assert.equal(resolutions(y).counts.slow,1);
 const until=y.enemies[0].status.slowUntil;
 y=resume(y);tick(y,60);
 assert.equal(y.enemies[0].status.slowUntil,until);
});
test('precision consumes a real mark, dodge needs an actual warning',()=>{
 const s=fixture('ivan');
 cast(s,'dodge');tick(s,45);assert.equal(resolutions(s).counts.dodge,undefined);
 Object.assign(s.player,{x:490,y:336});
 cast(s,'ability1');tick(s,60);
 assert.equal(resolutions(s).counts.mark,1);
 const left=s.heroCombat.ivan.cooldowns.ability1;
 cast(s,'ability2');tick(s,60);
 assert.equal(resolutions(s).counts.consume,1);
 assert.ok(resolutions(s).counts.hasten>1);
 assert.ok(s.heroCombat.ivan.cooldowns.ability1<left-1.5);
});
test('ordinary V projectile continues once or splashes once without double charge',()=>{
 for(const [weapon,kind,gap] of [['composite-bow','pierce',110],['fire-staff','splash',54]]){
  let s=fixture('ranger',3,weapon,0,2,gap);
  s.heroCombat.ranger.cooldowns.auto=0;
  step(s,idle);s.heroCombat.ranger.cooldowns.auto=999;
  for(let i=0;i<100;i++){
   tick(s,1);
   if(s.projectiles[0]?.pierced){s=resume(s);break}
  }
  tick(s,40);
  assert.ok(resolutions(s).counts[kind]>0,kind);
  assert.ok(s.enemies[1].hp>s.enemies[0].hp&&s.enemies[1].hp<5000);
  assert.equal(s.heroCombat.ranger.ultimate,c.combat.ultimateGainPerHit);
 }
});
test('three slots, authored gates, specs and offensive ranks share the actual projection',()=>{
 const s=fixture('ranger',1),p=s.progress;
 p.items.armor={definitionId:'rune-cloak',level:4};
 p.growth.armor.ranger='armor';
 assert.equal(protection(p,'ranger','melee'),0);
 assert.equal(protection(p,'ranger','field'),0);
 assert.equal(protection(p,'ranger','wave'),.16);
 const fast=fixture('ranger',3,'bow',2);
 assert.ok(getWeapon(fast).range<getWeapon(fixture('ranger',3,'bow',1)).range);
 assert.ok(getAbility(fast,'ability1').cooldown<getAbility(s,'ability1').cooldown);
 assert.ok(getSkillRange(fast,'ultimate')>getSkillRange(fixture('ranger',1,'bow'),'ultimate'));
 const a=fixture('vanguard',1),b=fixture('vanguard',3);
 for(const s of [a,b]){cast(s,'ability1');tick(s,10)}
 assert.ok(resolutions(b).counts.hit>resolutions(a).counts.hit);
});

import {skillText} from '../test-build/hero-values.js';
import {readiness} from '../test-build/stats.js';
test('chainmail protects wolf contact independently of art but not the thicket pulse',()=>{
 for(const object of [false,true]){
  const damage=[];
  for(const armor of [false,true]){
   const s=fixture('ranger'),e=s.enemies[0];
   Object.assign(e,object?{definitionId:'thicket-heart',kind:'object',art:'source'}:{definitionId:'volkolak',art:'wolf',damage:24});
   if(armor){
    s.progress.items.coat={definitionId:'chainmail',level:5};
    s.progress.growth.armor.ranger='coat';
   }
   const before=s.player.hp;strike(s);
   assert.ok(before>s.player.hp);
   damage.push(before-s.player.hp);
  }
  if(object)assert.equal(damage[1],damage[0]);
  else assert.deepEqual(damage,[24,20]);
 }
});
test('skill card angle and progress dial agree with the committed cast',()=>{
 const s=fixture('warden');
 cast(s,'ability1');
 const angle=Math.round(Math.acos(s.pendingHits[0].coneCos)*360/Math.PI);
 assert.equal(angle,174);
 assert.ok(skillText(c,{...source,...s.progress},'warden','ability1').includes('сектор '+angle+'°'));
 const ranger=fixture('ranger'),a=getAbility(ranger,'ability1');
 assert.ok(a.cooldown<c.heroes.find(h=>h.id==='ranger').skills.ability1.cooldown);
 assert.equal(readiness(a.cooldown/2,a),.5);
});
