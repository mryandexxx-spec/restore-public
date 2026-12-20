import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_CONTENT,canStand} from '../test-build/content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {WORLD_MAP} from '../test-build/graybox-layout.js';
import {initialSave,toProgressView} from '../test-build/progression.js';
import {createState,command,step,getZone,getView,charmPlacement} from '../test-build/core.js';
const idle={x:0,y:0};
function fixture(active='ivan',mob=false){
 // Each fixture owns its definitions; changing an ordinary enemy must not
 // mutate the shared sentinel used by the later boss immunity case.
 const c=structuredClone(grayboxContent(unifiedContent(DEFAULT_CONTENT)));
 const encounter=c.encounters.find(e=>e.id==='q11-s1');
 delete encounter.waveSpawnIds;encounter.enemySpawns=[{id:'one',enemyId:'sentinel',x:700,y:380}];
 c.enemies.find(e=>e.id==='sentinel').maxHp=5000;
 c.enemies.find(e=>e.id==='sentinel').kind=mob?'mob':'boss';
 const save=initialSave(c),p=toProgressView(save),at=WORLD_MAP.places.find(p=>p.id==='outskirts');
 p.regionId=WORLD_MAP.id;p.point={x:at.x,y:at.y};p.squad=['vanguard','ivan','yaga'];p.activeHeroId=active;
 const s=createState(c,p);assert.ok(command(s,{type:'scout',id:encounter.id}));assert.ok(command(s,{type:'enter'}));
 s.player.x=600;s.player.y=380;s.player.facing={x:1,y:0};s.enemies[0].attackCooldown=999;
 for(const h of Object.values(s.heroCombat))h.cooldowns.auto=999;
 return s;
}
function ticks(s,n,input=idle){for(let i=0;i<n;i++)step(s,input);}
function use(s,key,input={}){step(s,{...idle,[key]:true,...input});}
const near=s=>{s.player.x=s.enemies[0].x-80;s.player.y=s.enemies[0].y;};
test('two actual arrows mark without consuming; precision consumes once and has real skill-tier feedback',()=>{
 const s=fixture(),e=s.enemies[0];use(s,'ability1');ticks(s,100);
 assert.ok(e.status.markUntil>s.tick);const before=e.hp;
 assert.ok(s.heroCombat.ivan.ultimate>0&&s.heroCombat.ivan.ultimate<=10.00001);
 use(s,'ability2');ticks(s,75);assert.equal(e.status.markUntil,0);assert.ok(before-e.hp>=49);
 const control=fixture();const initial=control.enemies[0].hp;use(control,'ability2');ticks(control,75);
 assert.ok(initial-control.enemies[0].hp>0);assert.ok(before-e.hp>initial-control.enemies[0].hp);
 assert.ok(s.heroCombat.ivan.ultimate<=20.00001);
});
test('snare belongs to actual magic contact; heavy consumes once and creates bounded exposure',()=>{
 const s=fixture('yaga'),e=s.enemies[0];use(s,'ability1');ticks(s,85);
 assert.ok(e.status.slowUntil>s.tick);assert.ok(command(s,{type:'swap',id:'vanguard'}));near(s);
 use(s,'ability1');ticks(s,10);assert.equal(e.status.slowUntil,0);assert.ok(e.status.exposeUntil>s.tick);
 assert.equal(s.heroCombat.yaga.ultimate<=10.00001,true);assert.ok(s.heroCombat.vanguard.ultimate>0);
});
test('shield is personal, absorbs damage not healing, earns only real protection and expires in reserve',()=>{
 const s=fixture('vanguard'),e=s.enemies[0],hp=s.player.hp;use(s,'ability2');ticks(s,8);
 assert.equal(s.heroCombat.vanguard.shield.hp,30);assert.equal(s.heroCombat.vanguard.ultimate,0);assert.equal(s.player.hp,hp);
 e.telegraph={x:s.player.x,y:s.player.y,radius:90,remaining:1/60,duration:1,issuedTick:s.tick};
 ticks(s,1);assert.equal(s.player.hp,hp);assert.ok(s.heroCombat.vanguard.shield.hp<30);assert.ok(s.heroCombat.vanguard.ultimate>0);
 assert.ok(command(s,{type:'swap',id:'ivan'}));const ivan=s.player.hp;
 e.telegraph={x:s.player.x,y:s.player.y,radius:90,remaining:1/60,duration:1,issuedTick:s.tick};
 ticks(s,1);assert.ok(s.player.hp<ivan);assert.equal(getView(s).tactical.shield,0);
 ticks(s,190);assert.equal(s.heroCombat.vanguard.shield,undefined);
});
test('placed circle persists after swap, awards only Yaga on actual periodic contact, clears on retreat',()=>{
 const s=fixture('yaga'),e=s.enemies[0],hp=e.hp;
 use(s,'ability2',{aim:{x:1,y:0},aimSkill:'ability2',aimFraction:.4});ticks(s,8);
 assert.equal(s.tactics.zones.length,1);assert.equal(s.tactics.zones[0].owner,'yaga');assert.ok(s.tactics.zones[0].x>600);
 assert.ok(command(s,{type:'swap',id:'vanguard'}));ticks(s,121);
 assert.ok(e.hp<hp);assert.ok(s.heroCombat.yaga.ultimate>0&&s.heroCombat.yaga.ultimate<=10.00001);assert.equal(s.heroCombat.vanguard.ultimate,0);
 assert.equal(s.tactics.zones.length,0);assert.ok(command(s,{type:'retreat'}));assert.equal(s.tactics.zones.length,0);
});
test('unreleased cast cancelled by swap or dodge, aim cancellation spends nothing; released arrows stay owned',()=>{
 const s=fixture();assert.ok(command(s,{type:'aim',skill:'ability2',direction:{x:1,y:0}}));assert.ok(command(s,{type:'cancel-aim'}));
 assert.equal(s.heroCombat.ivan.cooldowns.ability2,0);use(s,'ability1');assert.ok(s.pendingHits.length);assert.ok(command(s,{type:'swap',id:'yaga'}));ticks(s,100);
 assert.equal(s.heroCombat.ivan.ultimate,0);assert.equal(s.enemies[0].status,undefined);
 const a=fixture();a.enemies[0].x=970;use(a,'ability1');ticks(a,37);assert.ok(a.projectiles.length);assert.ok(command(a,{type:'swap',id:'yaga'}));ticks(a,100);
 assert.ok(a.heroCombat.ivan.ultimate>0);assert.equal(a.heroCombat.yaga.ultimate,0);
 const b=fixture('yaga');use(b,'ability2');use(b,'dodge');ticks(b,150);assert.equal(b.tactics.zones.length,0);assert.equal(b.heroCombat.yaga.ultimate,0);
});
test('Ivan focus only follows resolution of a real warning, not empty dodge; next released basic consumes it',()=>{
 const s=fixture();use(s,'dodge',{x:-1});ticks(s,30);assert.equal(s.heroCombat.ivan.focusUntil,undefined);
 const a=fixture(),e=a.enemies[0];e.telegraph={x:a.player.x,y:a.player.y,radius:70,remaining:.1,duration:.1,issuedTick:a.tick};
 use(a,'dodge',{x:-1});ticks(a,30);assert.ok(a.heroCombat.ivan.focusUntil>a.tick);assert.equal(a.heroCombat.ivan.ultimate,0);
 a.heroCombat.ivan.cooldowns.auto=0;ticks(a,45);assert.equal(a.heroCombat.ivan.focusUntil,undefined);
});
test('ultimate controls ordinary enemies but not bosses and never generates charge',()=>{
 const mob=fixture('yaga',true);mob.heroCombat.yaga.ultimate=100;use(mob,'ultimate');ticks(mob,8);
 assert.ok(mob.enemies[0].status.stunUntil>mob.tick);assert.equal(mob.heroCombat.yaga.ultimate,0);
 const boss=fixture('yaga');assert.equal(boss.enemies[0].kind,'boss');boss.heroCombat.yaga.ultimate=100;use(boss,'ultimate');ticks(boss,8);
 assert.equal(boss.enemies[0].status.stunUntil,0);
 const v=fixture('vanguard',true);near(v);v.heroCombat.vanguard.ultimate=100;const old=v.enemies[0].x;use(v,'ultimate');ticks(v,8);
 assert.ok(v.enemies[0].x>old);assert.equal(v.heroCombat.vanguard.ultimate,0);const zone=getZone(v);assert.ok(canStand(v.enemies[0],v.enemies[0].radius,zone.walls,zone.bounds));
});
test('manual circle placement is collision-safe and uses the same range as preview',()=>{
 const s=fixture('yaga');const arena=s.content.arenas.find(a=>a.id==='q11-clearing');arena.zone.walls.push({x:650,y:300,width:20,height:160});
 const point=charmPlacement(s,{x:1,y:0},1);assert.ok(point.x<650);assert.ok(canStand(point,6,arena.zone.walls,arena.zone.bounds));
 use(s,'ability2',{aim:{x:1,y:0},aimSkill:'ability2',aimFraction:1});ticks(s,8);
 assert.deepEqual({x:s.tactics.zones[0].x,y:s.tactics.zones[0].y},point);
});
test('legacy encounter is not silently rewritten',()=>{
 const c=unifiedContent(DEFAULT_CONTENT),p=toProgressView(initialSave(c));p.point={x:420,y:380};
 const s=createState(c,p);assert.ok(command(s,{type:'scout',id:'crossing'}));assert.ok(command(s,{type:'enter'}));assert.equal(s.tactics,undefined);
});

import {heroSigns,enemySigns,areas} from '../test-build/battle-status.js';
test('HUD follows actual mark, precision, circle owner, reserve shield and cleared arena',()=>{
 const s=fixture(),e=s.enemies[0];use(s,'ability1');ticks(s,100);
 const before=structuredClone(s);
 assert.deepEqual(enemySigns(s,e),[{id:'mark',ticks:e.status.markUntil-s.tick}]);
 assert.deepEqual(s,before);
 use(s,'ability2');ticks(s,75);assert.deepEqual(enemySigns(s,e),[]);
 assert.ok(command(s,{type:'swap',id:'vanguard'}));use(s,'ability2');ticks(s,100);
 assert.ok(command(s,{type:'swap',id:'yaga'}));
 assert.equal(heroSigns(s,'vanguard')[0].hp,30);assert.deepEqual(heroSigns(s,'yaga'),[]);
 use(s,'ability2');ticks(s,27);assert.equal(areas(s)[0].source,'yaga');
 command(s,{type:'retreat'});assert.deepEqual(areas(s),[]);assert.deepEqual(heroSigns(s,'vanguard'),[]);
});
test('simultaneous states exclude spent, dead and lockout fields',()=>{
 const s=fixture(),h=s.heroCombat.ivan,e=s.enemies[0];
 Object.assign(h,{focusUntil:9,boostUntil:8,feastUntil:7,snared:{until:3,lockUntil:80},curse:{owner:e.id,until:5}});
 e.status={markUntil:1,slowUntil:2,exposeUntil:3,stunUntil:4,slowLockUntil:11,controlLockUntil:20};
 assert.deepEqual(enemySigns(s,e).map(b=>b.id),['mark','slow','expose','stun']);
 assert.deepEqual(heroSigns(s,'ivan').map(b=>b.id),['curse','snared','focus','boost','feast']);
 s.tick=5;assert.deepEqual(enemySigns(s,e),[]);assert.equal(heroSigns(s,'ivan').length,3);
 s.heroHp.ivan=0;assert.deepEqual(heroSigns(s,'ivan'),[]);
});
test('a rejected tap preserves the entire tick including a pending gesture, charge and event history',()=>{
 for(const tactical of [true,false]){
  const s=fixture();
  if(!tactical){delete s.tactics;delete s.content.encounters.find(e=>e.id===s.encounterId).tacticalRules;}
  use(s,'ability1',{aim:{x:1,y:0}});assert.ok(s.pendingHits.length);
  s.enemies[0].x+=670;s.heroCombat.ivan.ultimate=s.content.combat.ultimateMax;
  const idleTick=structuredClone(s);
  use(s,'ultimate');ticks(idleTick,1);assert.deepEqual(s,idleTick);
  use(s,'ultimate',{aim:{x:-1,y:0}});assert.equal(s.heroCombat.ivan.ultimate,0);
 }
});
