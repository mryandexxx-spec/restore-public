import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {heroLab,unifiedContent,factoryItems} from '../test-build/factory-content.js';
import {factoryAssetPlan} from '../test-build/factory-plan.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {WORLD_MAP} from '../test-build/graybox-layout.js';
import {initialSave,toProgressView,applyAction,validateSave} from '../test-build/progression.js';
import {createState,command,combatNote,step,getZone,getWeapon,skillPreview,isWardAbsorption} from '../test-build/core.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';

const ordinary=grayboxContent(unifiedContent(DEFAULT_CONTENT));
const lab=heroLab(ordinary), D='dobrynya', V='vasilisa', G='vanguard';
const idle={x:0,y:0};
function fixture(active=D,third=G){
 const c=structuredClone(lab);
 const enemy=c.enemies.find(e=>e.id==='sentinel');
 enemy.maxHp=5000;enemy.speed=.001;
 const p=toProgressView(initialSave(c)),at=WORLD_MAP.places.find(p=>p.id==='outskirts');
 p.regionId=WORLD_MAP.id;p.point={x:at.x,y:at.y};p.squad=[D,V,third];p.activeHeroId=active;
 const s=createState(c,p);
 assert.ok(command(s,{type:'scout',id:'q11-s1'}));assert.ok(command(s,{type:'enter'}));
 s.player.x=600;s.player.y=380;s.player.facing={x:1,y:0};s.enemies[0].attackCooldown=999;
 for(const h of Object.values(s.heroCombat))h.cooldowns.auto=999;
 return s;
}
function ticks(s,n){for(let i=0;i<n;i++)step(s,idle)}
function use(s,key,input={}){step(s,{...idle,[key]:true,...input})}
function strike(s,input=idle){
 s.enemies[0].telegraph={x:s.player.x,y:s.player.y,radius:90,remaining:1/60,duration:1,issuedTick:s.tick};
 step(s,input);
}
function resume(s){return restoreBattle(s.content,s.progress,captureBattle(s))}
function swap(s,id){assert.ok(command(s,{type:'swap',id}))}
test('isolated family, legacy IDs and ownership, selected layers only',()=>{
 const old=initialSave(ordinary),save=initialSave(lab);
 assert.deepEqual(Object.keys(old.heroes),[G,'ranger','warden','ivan','yaga']);
 assert.equal(ordinary.weapons.some(w=>w.kind==='mirror'),false);
 validateSave(old,ordinary);assert.throws(()=>validateSave(save,ordinary));assert.throws(()=>validateSave(old,lab));
 for(const [heroId,itemId] of [[D,'starter-vasilisa'],[G,'starter-vasilisa'],[V,'spare-staff'],[D,'starter-vanguard']])
   assert.throws(()=>applyAction(save,{type:'equip',heroId,itemId},lab));
 const p=toProgressView(save);
 assert.deepEqual(factoryAssetPlan(p),['factory-dobrynya-mail','factory-dobrynya-sun','factory-vasilisa-jade','factory-vasilisa-mirror']);
 p.squad=['ivan','yaga',G];assert.equal(factoryAssetPlan(p).length,4);
});
test('parry once, real counter, one charge, mark consumed by precision only',()=>{
 const s=fixture(),e=s.enemies[0],h=s.heroCombat[D];
 use(s,'ability1');strike(s);
 assert.match(combatNote(s).text,/Парирование · контрудар/);
 assert.equal(s.player.hp,118);assert.equal(e.hp,4976);assert.ok(e.status.markUntil>s.tick);assert.equal(h.ultimate,10);
 strike(s);assert.equal(s.player.hp,97);assert.equal(e.hp,4976);
 use(s,'ability2');ticks(s,11);assert.equal(e.hp,4976-49);assert.equal(e.status.markUntil,0);
 assert.ok(h.boostUntil>s.tick);ticks(s,25);h.cooldowns.auto=0;ticks(s,13);
 assert.equal(e.hp,4976-49-18);assert.equal(h.boostUntil,undefined);
});
test('outside reach prevents counter, walls block hits, dodge and expired windows give no bonuses',()=>{
 const s=fixture(),e=s.enemies[0],h=s.heroCombat[D];e.x=855;
 use(s,'ability1');strike(s);assert.ok(h.boostUntil);assert.equal(e.hp,5000);assert.match(combatNote(s).text,/без ответа/);
 ticks(s,240);assert.equal(h.boostUntil,undefined);
 const a=fixture();use(a,'ability1');strike(a,{...idle,dodge:true});assert.equal(a.player.hp,125);assert.equal(a.heroCombat[D].boostUntil,undefined);
 const b=fixture();use(b,'ability1');ticks(b,35);strike(b);assert.equal(b.player.hp,104);
 const c=fixture();getZone(c).walls.push({x:645,y:250,width:10,height:260});
 use(c,'ability1');strike(c);use(c,'ability2');ticks(c,15);assert.equal(c.enemies[0].hp,5000);assert.equal(c.heroCombat[D].ultimate,0);
});
test('three timed contacts, only the last heavy, no ultimate recharge, resume mid-chain',()=>{
 let s=fixture(D,'yaga');s.heroCombat[D].ultimate=100;
 const e=s.enemies[0];e.status={slowUntil:160,markUntil:0,slowLockUntil:200,exposeUntil:0,stunUntil:0,controlLockUntil:0};
 use(s,'ultimate');ticks(s,11);assert.equal(e.hp,4971);assert.equal(e.status.exposeUntil,0);
 s=resume(s);ticks(s,33);assert.equal(s.enemies[0].hp,4942);assert.equal(s.enemies[0].status.slowUntil,160);
 ticks(s,33);assert.equal(s.enemies[0].hp,4913);assert.ok(s.enemies[0].status.exposeUntil>s.tick);assert.equal(s.heroCombat[D].ultimate,0);
});
test('swap, dodge, incoming hit and target escape prevent ghost strikes',()=>{
 for(const cancel of [s=>swap(s,V),s=>use(s,'dodge'),s=>strike(s),s=>{s.enemies[0].x=905}]){
  const s=fixture();s.heroCombat[D].ultimate=100;use(s,'ultimate');ticks(s,13);cancel(s);ticks(s,105);
  assert.equal(s.enemies[0].hp,4971);assert.equal(s.heroCombat[D].ultimate,0);
 }
});
test('ward is per living member, parry before absorption, reserve source and single shared budget',()=>{
 let s=fixture(V);use(s,'ability1');s=resume(s);ticks(s,19);swap(s,D);
 use(s,'ability1');strike(s);const v=s.heroCombat[V],d=s.heroCombat[D],timer=v.boostUntil;
 assert.equal(d.shield.hp,17);assert.equal(d.ultimate,10);assert.ok(timer>s.tick);
 assert.equal(v.shield.hp,24);assert.equal(s.player.hp,125);
 strike(s);ticks(s,32);swap(s,G);strike(s);
 assert.equal(v.boostUntil,timer);assert.equal(v.ultimate,10);assert.equal(s.heroCombat[G].ultimate,0);
 ticks(s,370);assert.equal(v.boostUntil,undefined);assert.equal(v.shield,undefined);
 const a=fixture(V);a.heroHp[D]=0;use(a,'ability1');ticks(a,20);assert.equal(a.heroCombat[D].shield,undefined);
});
test('stronger shield wins in both orders without refresh or ward credit on guard',()=>{
 for(const first of [V,G]){
  const s=fixture(first);use(s,first===V?'ability1':'ability2');ticks(s,20);const old=s.heroCombat[G].shield.until;
  swap(s,first===V?G:V);use(s,first===V?'ability2':'ability1');ticks(s,32);
  assert.equal(s.heroCombat[G].shield.hp,30);if(first===G){assert.equal(s.heroCombat[G].shield.until,old);swap(s,G)}
  strike(s);assert.equal(s.heroCombat[V].boostUntil,undefined);assert.ok(s.heroCombat[G].ultimate>0);
 }
});
test('real mirror release, wall miss and mark kept on swap, non-refresh, source-bound precision',()=>{
 const s=fixture(V,'ivan');s.enemies[0].x=845;use(s,'ability2');ticks(s,19);
 assert.equal(s.projectiles.length,1);const shot=s.projectiles[0];
 assert.equal(shot.heroId,V);assert.equal(shot.emitter.x,(factoryItems.mirror.socket[0]-273)*.45);
 assert.equal(getWeapon(s).kind,'mirror');assert.equal(s.enemies[0].hp,5000);swap(s,'ivan');
 const a=resume(s);ticks(a,40);const e=a.enemies[0];assert.ok(e.status.markUntil>a.tick);
 assert.equal(a.heroCombat[V].ultimate,10);assert.equal(a.heroCombat.ivan.ultimate,0);
 const timer=e.status.markUntil;use(a,'ability1');ticks(a,80);assert.equal(e.status.markUntil,timer);
 use(a,'ability2');ticks(a,80);assert.equal(e.status.markUntil,0);
 const b=fixture(V);getZone(b).walls.push({x:645,y:250,width:10,height:260});
 use(b,'ability2');ticks(b,60);assert.equal(b.enemies[0].hp,5000);assert.equal(b.heroCombat[V].ultimate,0);
});
test('feast plus wisdom adds once on actual auto contact after swap, skills and misses preserve boosts',()=>{
 let s=fixture(V);use(s,'ability1');ticks(s,22);strike(s);
 s.heroCombat[V].ultimate=100;use(s,'ultimate');ticks(s,22);
 assert.equal(s.heroCombat[V].ultimate,0);assert.ok(s.heroCombat[D].feastUntil);
 use(s,'ability2',{aim:{x:-1,y:0}});ticks(s,74);
 assert.ok(s.heroCombat[V].boostUntil);assert.ok(s.heroCombat[V].feastUntil);
 s.enemies[0].x=860;s.heroCombat[V].cooldowns.auto=0;ticks(s,21);assert.equal(s.projectiles.length,1);
 swap(s,D);s=resume(s);const before=s.enemies[0].hp;ticks(s,55);
 assert.equal(before-s.enemies[0].hp,22);assert.equal(s.heroCombat[V].boostUntil,undefined);assert.equal(s.heroCombat[V].feastUntil,undefined);
 ticks(s,400);assert.equal(s.heroCombat[D].feastUntil,undefined);
});
test('invalid support or ownership cannot be restored',()=>{
 const s=fixture(V);use(s,'ability1');const pending=captureBattle(s);pending.pendingHits[0].support='feast';
 assert.throws(()=>restoreBattle(s.content,s.progress,pending));ticks(s,25);
 for(const edit of [h=>h.dobrynya.shield.source=G,h=>h.vasilisa.wardBudget=11,h=>h.vanguard.boostUntil=10,h=>h.vasilisa.parryUntil=10]){
  const b=captureBattle(s);edit(b.heroCombat);assert.throws(()=>restoreBattle(s.content,s.progress,b));
 }
});
test('missed auto, interrupted ward, expired reserve boosts and dead members give no free benefit',()=>{
 const s=fixture(V);use(s,'ability1');swap(s,D);ticks(s,40);
 assert.equal(s.heroCombat[D].shield,undefined);assert.ok(s.heroCombat[V].cooldowns.ability1>0);
 const a=fixture(V);a.heroCombat[V].ultimate=100;a.heroHp[G]=0;
 use(a,'ultimate');ticks(a,62);assert.equal(a.heroCombat[G].feastUntil,undefined);
 a.heroCombat[V].cooldowns.auto=0;ticks(a,21);a.enemies[0].y=630;
 ticks(a,66);assert.equal(a.projectiles.length,0);assert.ok(a.heroCombat[V].feastUntil>a.tick);
 swap(a,D);ticks(a,380);assert.equal(a.heroCombat[V].feastUntil,undefined);
});
test('successful parry and mirror release are distinct audio events, consumed once',async()=>{
 const {CombatCues}=await import('../test-build/combat-cues.js');
 const s=fixture(),cues=new CombatCues();
 use(s,'ability1');assert.ok(!cues.read(s,true).some(c=>c.kind==='parry'));
 strike(s);assert.equal(cues.read(s,true).filter(c=>c.kind==='parry').length,1);assert.deepEqual(cues.read(s,true),[]);
 swap(s,V);use(s,'ability2');ticks(s,19);
 assert.equal(cues.read(s,true).filter(c=>c.kind==='mirror-release').length,1);
});
test('foreground wolf occlusion uses live mask, leaves simulation and contacts untouched',async()=>{
 const {obscuresHero}=await import('../test-build/encounter-art-model.js');
 const s=fixture(),e=s.enemies[0];assert.equal(obscuresHero(e,s.player),false);
 const wolf={...e,art:'wolf',x:s.player.x+56,y:s.player.y,pose:'idle',facing:{x:-1,y:0}};
 const before=structuredClone(wolf);assert.equal(obscuresHero(wolf,s.player),true);
 assert.equal(obscuresHero(wolf,{x:wolf.x+70,y:wolf.y+70}),false);
 assert.equal(obscuresHero(wolf,{x:wolf.x-500,y:wolf.y}),false);assert.deepEqual(wolf,before);
});
test('tap and drag read actual cones, projectile paths and support, without mutating state',()=>{
 for(const id of [D,V,G]){
   const s=fixture(id),key=id===G?'ability1':'ability2';
   const e=s.enemies[0];
   e.x=s.player.x+100;e.y=s.player.y;
   const before=structuredClone(s);
   assert.equal(skillPreview(s,key).status,'ready');
   assert.equal(skillPreview(s,id===G?'ability2':'ability1').status,'support');
   assert.deepEqual(s,before);
   assert.ok(command(s,{type:'aim',skill:key,direction:{x:-1,y:0}}));
   assert.equal(skillPreview(s,key).status,'miss');
   assert.ok(command(s,{type:'aim',skill:key,direction:{x:1,y:0}}));
   assert.equal(skillPreview(s,key).status,'ready');
   const walls=getZone(s).walls;
   walls.push({x:645,y:250,width:10,height:260});
   assert.equal(skillPreview(s,key).status,'blocked');
   assert.ok(command(s,{type:'cancel-aim'}));
   use(s,key);
   assert.equal(s.heroCombat[id].cooldowns[key],0);
   assert.match(combatNote(s).text,/преграду/);
   walls.pop();
   assert.equal(combatNote(s),undefined);
   use(s,key);
   assert.ok(s.heroCombat[id].cooldowns[key]>0);
   ticks(s,60);
   assert.ok(e.hp<5000);
   assert.doesNotMatch(combatNote(s)?.text??'',/преград|Промах|потрачен/i);
 }
});
test('ward source, absorbed value and actual counter survive concurrent reduction in one note',()=>{
 for(const parry of [false,true]){
   const s=fixture(V);
   use(s,'ability1');ticks(s,20);swap(s,D);
   if(parry)use(s,'ability1');
   strike(s);
   const absorbed=24-s.heroCombat[D].shield.hp;
   assert.equal(absorbed,parry?7:21);
   assert.ok(s.effects.some(isWardAbsorption));
   assert.equal(combatNote(s).text,parry?'Парирование · контрудар 24 · оберег 7':'Оберег · поглощено 21');
 }
});
