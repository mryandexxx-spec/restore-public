import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {heroLab,unifiedContent} from '../test-build/factory-content.js';
import {bestiaryTrial,bestiaryFrame,bestiaryDefs,drainAmount} from '../test-build/bestiary.js';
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
