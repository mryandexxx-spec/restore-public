import {test} from 'node:test';
import assert from 'node:assert/strict';
import {act,c,fresh,clear,direct} from './chapter-fixture.mjs';
import {kits,inventory} from '../test-build/hero-symbols.js';
import {fitting,profile,progress,skillText,property,passive} from '../test-build/hero-values.js';
import {craftQuote,recipes,forgeOpen} from '../test-build/equipment.js';
import {skills} from '../test-build/growth.js';
import {resolveAbility,shieldStats} from '../test-build/stats.js';
test('All owned kits, tactical active ranks and 43 distinct line drawings',()=>{
 const s=direct(),before=structuredClone(s);
 assert.deepEqual(Object.keys(kits).sort(),Object.keys(s.heroes).sort());
 assert.deepEqual(Object.keys(inventory).sort(),recipes.map(r=>r.id).sort());
 const paths=[...Object.values(inventory),...Object.values(kits).flat()];
 assert.equal(paths.length,43);assert.equal(new Set(paths).size,43);
 for(const id of Object.keys(s.heroes)){
  assert.doesNotMatch(passive(c,s,id),/undefined|NaN/);
  const h=c.heroes.find(h=>h.id===id);
  for(const key of skills)for(const rank of [1,2,3]){
   const m=structuredClone(s);m.growth.book[id].ranks[key]=rank;
   const text=skillText(c,m,id,key),a=resolveAbility(h,m,key,true);
   assert.ok(text.includes(a.name));assert.doesNotMatch(text,/undefined|NaN/);
   assert.equal(text.includes('полный заряд'),key==='ultimate');
   assert.equal(text.includes('база '),a.damage>0);
  }
 }
 assert.deepEqual(s,before);
});
test('Level-local XP and pre-contact totals. A fitting uses the recipient grip without taking ownership',()=>{
 const s=clear(act(fresh(),{type:'squad',squadIds:['ivan','yaga','warden'],activeHeroId:'yaga'}),'crossing');
 const before=structuredClone(s);
 assert.deepEqual(progress(s,'ivan'),{level:2,total:40,local:0,span:60,remaining:60});
 assert.match(skillText(c,s,'ivan','ability1'),/база 28.*Метка 5 с/);
 const bow=(key,n)=>profile(c,fitting(s,'ivan',key,n),'ivan','weapon');
 assert.match(bow('bow',1),/106.*13 .*1,41.*420.*430/);
 assert.match(bow('bow',2),/Автоатака 14/);
 assert.match(bow('composite-bow',1),/106.*13 .*1,46.*460.*465/);
 assert.deepEqual(s,before);
});
test('Five ranks, ward rather than auto scaling, forge service independent from recipe',()=>{
 const s=direct();
 for(const r of recipes)for(let rank=1;rank<=5;rank++){
  assert.doesNotMatch(property(r.id,rank),/undefined|NaN|\+0%/);
  const id=Object.keys(s.heroes).find(id=>r.slot!=='weapon'||c.heroes.find(h=>h.id===id).weaponKinds.includes(c.weapons.find(w=>w.id===r.id).kind));
  assert.ok(id);
  const after=fitting(s,id,r.id,rank),result=profile(c,after,id,r.slot);
  assert.doesNotMatch(result,/undefined|NaN/);
  if(r.id==='ward-mirror')assert.ok(result.includes('Оберег '+shieldStats(after,id,true).hp));
 }
 for(const site of ['old-forge','q11-r1','q11-r5'])assert.equal(forgeOpen([site]),true);
 assert.equal(forgeOpen(['q11-r3']),false);
 assert.equal(craftQuote('composite-bow',['q11-r3']).available,false);
 assert.equal(craftQuote('composite-bow',['q11-r3','q11-r5']).available,true);
});

import {links} from '../test-build/battle-status.js';
test('Contact descriptions follow grip, control immunity and both directions of known links',()=>{
 const s=direct();
 const ultimate=(id,key)=>skillText(c,fitting(s,id,key,1),id,'ultimate');
 for(const id of ['ivan','ranger']){
  assert.match(ultimate(id,'composite-bow'),/одиночные стрелы подряд/);
  assert.match(ultimate(id,'bow'),/веер/);
 }
 assert.match(skillText(c,s,'dobrynya','ability1'),/ответ до .* без преграды .*урон до защиты .*Метка 5 с/);
 for(const id of ['vanguard','yaga'])assert.match(skillText(c,s,id,'ultimate'),/обычных врагов вне защиты от контроля/);
 for(const id of ['dobrynya','ivan']){
  const link=links(s.heroes,id,'mark');
  assert.ok(link.own&&link.receives.includes('vasilisa'));
  assert.ok(!link.passes.includes('vasilisa'));
 }
 assert.deepEqual(links(fresh().heroes,'ivan','mark').receives,[]);
 assert.deepEqual(links(s.heroes,'yaga','slow').passes.sort(),['dobrynya','vanguard']);
});
