import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT,getWorldZone,canStand} from '../test-build/content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {WORLD_MAP} from '../test-build/graybox-layout.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {chapterAdventure} from '../test-build/thicket.js';
import {withActivities} from '../test-build/activities.js';
import {approaches,scenes} from '../test-build/story.js';
import {valley,itinerary} from '../test-build/cartography.js';
import {initialSave,toProgressView,Q2_LEDGER,applyAction} from '../test-build/progression.js';
import {createState,command,getView,step,getCheckpoint} from '../test-build/core.js';
import {restoreBattle,initialBattle} from '../test-build/battle-resume.js';

const base=withActivities(chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT)))));
const c=approaches(base);
for(const id in scenes)test('on foot to '+id+' and back, never auto-engage',()=>{
 const e=c.encounters.find(a=>a.id===id),v=initialSave(c,Q2_LEDGER);
 v.restoredIds=e.requiredRestoredIds??[];
 const map=e.regionId===WORLD_MAP.id?WORLD_MAP:valley(c);
 const zone=getWorldZone(c,e.regionId,v.restoredIds);
 const s=createState(c,{...toProgressView(v),regionId:e.regionId,point:map.spawn});
 const path=itinerary(map,zone.walls,s.player,e);
 assert.ok(path.length);
 for(const p of path){
  for(let i=0;i<1900;i++){
   const x=p.x-s.player.x,y=p.y-s.player.y;if(Math.hypot(x,y)<5)break;
   const d=Math.hypot(x,y);step(s,{x:x/d,y:y/d});
   assert.equal(s.phase,'world');assert.ok(i<1899,'blocked '+JSON.stringify(p));
  }
 }
 assert.equal(getView(s).encounter?.id,id);
 const at=getCheckpoint(s);
 assert.ok(command(s,{type:'scout',id}));assert.ok(command(s,{type:'decline'}));
 assert.ok(command(s,{type:'scout',id}));assert.ok(command(s,{type:'enter'}));
 assert.ok(command(s,{type:'retreat'}));
 assert.deepEqual(s.returnPoint,at.point);assert.ok(canStand(at.point,18,zone.walls,map.bounds));
 if(e.oldEntry){
  const progress={...s.progress,point:{x:e.oldEntry.x,y:e.oldEntry.y}};
  const old=initialBattle(base,progress,id);
  assert.deepEqual(restoreBattle(c,progress,old).returnPoint,progress.point);
  assert.throws(()=>initialBattle(c,progress,id));
 }
});
import {observations,nearPoint,testimony,roadReport} from '../test-build/story.js';
for(const [key,o] of Object.entries(observations))test('optional inspect: '+key,()=>{
 const save=initialSave(c,Q2_LEDGER),checkpoint={...save.checkpoint,point:{x:o.x,y:o.y},regionId:o.region};
 const zone=getWorldZone(c,o.region,[]);
 assert.ok(canStand(o,18,zone.walls,zone.bounds));
 assert.equal(nearPoint(o,o.region),key);
 const read={type:'discover',key,checkpoint},a=applyAction(save,read,c,Q2_LEDGER).save;
 assert.deepEqual(a.discoveries,[key]);assert.deepEqual(a.balances,save.balances);
 assert.deepEqual(a.restoredIds,[]);assert.deepEqual(a.rewardedIds,[]);
 assert.deepEqual(applyAction(a,read,c,Q2_LEDGER).save,a);
 assert.throws(()=>applyAction(save,{...read,checkpoint:{...checkpoint,point:zone.spawn}},c,Q2_LEDGER));
 assert.ok(testimony(key,[]).length);
});
test('both roads, both orders, no optional gate',()=>{
 assert.match(roadReport(['q11-r3']),/ещё действуют/);
 assert.match(roadReport(['q11-r4']),/Соловей держит/);
 assert.match(roadReport(['q11-r4','q11-r3']),/свободна/);
});
