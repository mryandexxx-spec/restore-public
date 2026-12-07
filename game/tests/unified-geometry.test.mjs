import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {unifiedContent,factoryContent} from '../test-build/factory-content.js';
import {initialSave,toProgressView,applyAction,validateSave} from '../test-build/progression.js';
import {createState,getWeapon,command,step} from '../test-build/core.js';
import {factoryAssetPlan} from '../test-build/factory-plan.js';
import {projectileBodyContact} from '../test-build/projectile-body.js';
import {project} from '../test-build/projection.js';
import {bodyHitProfiles} from '../test-build/body-hit-data.js';

const idle={x:0,y:0};
test('five owned heroes share ordinary progress and a mixed three-person squad',()=>{
 const c=unifiedContent(structuredClone(DEFAULT_CONTENT));let s=initialSave(c);
 assert.equal(Object.keys(s.heroes).length,5);assert.deepEqual(s.checkpoint.squadIds,['vanguard','ranger','warden']);
 s=applyAction(s,{type:'squad',squadIds:['warden','ivan','yaga'],activeHeroId:'ivan'},c).save;
 validateSave(s,c);const game=createState(c,toProgressView(s));
 assert.equal(getWeapon(game).windup,.6);assert.ok(getWeapon(game).emitter);
 assert.equal(factoryAssetPlan(toProgressView(s)).length,4);
 const legacy=factoryContent(structuredClone(DEFAULT_CONTENT));assert.notEqual(s.contentFamilyId,initialSave(legacy).contentFamilyId);
 assert.ok(command(game,{type:'swap',id:'warden'}));assert.equal(getWeapon(game).kind,'blade');assert.equal(getWeapon(game).range,105);
});
test('old ordinary saves gain missing starters once without changing progress, squad, upgrades or balances',()=>{
 const c=unifiedContent(structuredClone(DEFAULT_CONTENT)),old=initialSave();old.balances.supplies=31;old.items['starter-vanguard'].level=3;
 const granted=applyAction(old,{type:'receive-starter-heroes'},c).save;
 assert.equal(Object.keys(granted.heroes).length,5);assert.deepEqual(granted.checkpoint,old.checkpoint);assert.deepEqual(granted.balances,old.balances);assert.equal(granted.items['starter-vanguard'].level,3);
 const twice=applyAction(granted,{type:'receive-starter-heroes'},c);assert.equal(twice.outcome,'starter-heroes-already-owned');assert.deepEqual(twice.save,granted);
});
test('swept visible-body contact catches both body edges, retains a clear transparent miss and mirrors correctly',()=>{
 const actor={id:'enemy',x:700,y:380,radius:25,hp:100,maxHp:100,pose:'idle',poseTime:0,poseRemaining:0,facing:{x:1,y:0}};
 const foot=project(actor.x,actor.y),bands=bodyHitProfiles['shadow-guardian'].idle;
 for(const sign of [-1,1]){
  actor.facing={x:sign,y:0};
  const band=bands.find(([x,y,w])=>y<-50&&y>-100&&w>60);assert.ok(band);
  const x=sign>0?band[0]+band[2]-1:-band[0]-band[2]+1,y=band[1]+1;
  // The straight decorative ray is already past its release correction.
  const make=()=>({id:1,attackId:1,heroId:'ranger',x:actor.x,y:actor.y,direction:{x:1,y:0},spec:{visual:'arrow',speed:430,radius:3},damage:1,charge:1,maximum:1000,travelled:500,visualSpan:1,color:0,emitter:{x:0,y:0}});
  const shot=make();
  // Inverse projection places the start at a chosen body edge, torso-height ray.
  const px=foot.x+x,py=foot.y+y+72;
  shot.x=(px/.72+py/.36)/2;shot.y=(py/.36-px/.72)/2;
  // Start outside the body and sweep diagonally through the selected opaque edge.
  shot.x-=100;
  const t=projectileBodyContact(shot,120,actor,'shadow-guardian');
  assert.ok(t!==null&&t>0&&t<1, 'swept edge was missed');
  shot.x+=400;shot.y-=400;assert.equal(projectileBodyContact(shot,1,actor,'shadow-guardian'),null);
 }
});

test('a body protruding in front of a wall cannot receive projectile damage through that wall',()=>{
 const c=structuredClone(DEFAULT_CONTENT);c.enemies[0].speed=.00001;c.enemies[0].maxHp=10000;
 let save=initialSave(c);save=applyAction(save,{type:'receive-combat-kit'},c).save;save=applyAction(save,{type:'equip',heroId:'vanguard',itemId:'probe-bow'},c).save;
 const s=createState(c,toProgressView(save));s.player.x=420;s.player.y=380;command(s,{type:'scout',id:'crossing'});command(s,{type:'enter'});
 s.player.x=400;s.player.y=380;s.enemies[0].x=790;s.enemies[0].y=380;s.enemies[0].attackCooldown=999;
 s.content.arenas[0].zone.walls=[{x:750,y:300,width:2,height:160}];s.heroCombat.vanguard.cooldowns.auto=999;
 s.heroCombat.vanguard.ultimate=100;step(s,{...idle,ultimate:true,aim:{x:1,y:0}});let walls=0;
 for(let i=0;i<120;i++){step(s,idle);walls+=s.effects.filter(e=>e.projectile?.outcome==='wall').length;}
 assert.equal(s.enemies[0].hp,10000);assert.ok(walls>0);assert.equal(s.enemies[0].radius,25);
});
