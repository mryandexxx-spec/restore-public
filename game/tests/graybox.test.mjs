import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_CONTENT,validateContent,getWorldZone,canStand} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {WORLD_MAP,ADVENTURE_MAP,mapZone,sessionGates,pathPoints,visibleSections,SECTION_CAP} from '../test-build/graybox-layout.js';
import {navigationPath,worldDestination} from '../test-build/map-navigation.js';
import {createState,command,step,getZone,applyProgress,getView} from '../test-build/core.js';
import {initialSave,toProgressView,applyAction,DEMO_LEDGER,validateSave} from '../test-build/progression.js';
const content=grayboxContent(DEFAULT_CONTENT);
const node=(map,id)=>{const p=map.places.find(p=>p.id===id);return{x:p.x,y:p.y};};
function route(map,a,b,restored=[],visited=[]){const zone=map===WORLD_MAP?getWorldZone(content,map.id,restored):{...mapZone(map),walls:[...mapZone(map).walls,...sessionGates(map,visited)]};return navigationPath(map,zone.walls,node(map,a),node(map,b));}
function act(save,action){return applyAction(save,action,content,DEMO_LEDGER).save;}
test('additive map content preserves legacy checkpoint, collection and ledger',()=>{
 validateContent(content);const save=initialSave(DEFAULT_CONTENT);validateSave(save,content);const s=createState(content,toProgressView(save));assert.equal(s.regionId,DEFAULT_CONTENT.startRegionId);assert.deepEqual(content.regions[0],DEFAULT_CONTENT.regions[0]);
});
test('both actual floors are substantially larger, with 10 and 12 real places',()=>{
 assert.equal(WORLD_MAP.places.length,10);assert.equal(ADVENTURE_MAP.places.length,12);
 for(const map of[WORLD_MAP,ADVENTURE_MAP]){assert.ok(map.bounds.width*map.bounds.height>1040*680*10);const zone=mapZone(map);assert.ok(zone.walls.length<200);for(const place of map.places)assert.ok(canStand(place,18,zone.walls,zone.bounds),place.id);}
});
test('all initially open map edges and both optional pockets have actual collision-safe paths',()=>{
 for(const map of[WORLD_MAP,ADVENTURE_MAP])for(const path of map.paths.filter(p=>!p.requires&&!p.openAt)){
  const points=pathPoints(map,path);for(let i=1;i<points.length;i++){const walls=map===WORLD_MAP?getWorldZone(content,map.id,[]).walls:[...mapZone(map).walls,...sessionGates(map,[])];assert.ok(navigationPath(map,walls,points[i-1],points[i]).length,path.id);}
 }
 assert.ok(route(ADVENTURE_MAP,'hut','secret').length);assert.ok(route(ADVENTURE_MAP,'glade','ruins').length);
});
test('final is physically closed until BOTH S3 and S4, in either order; optional stages are not needed',()=>{
 for(const restored of[[],['q11-r3'],['q11-r4']])assert.equal(route(WORLD_MAP,'hill','lair',restored).length,0);
 for(const restored of[['q11-r1','q11-r3','q11-r4'],['q11-r1','q11-r4','q11-r3']])assert.ok(route(WORLD_MAP,'village','lair',restored).length);
 assert.ok(route(WORLD_MAP,'outskirts','barricade',[]).length);assert.ok(route(WORLD_MAP,'outskirts','thicket',[]).length);
});
test('restoration shortens actual return/travel and arena latches are attempt-local',()=>{
 const length=points=>points.reduce((sum,p,i)=>i?sum+Math.hypot(p.x-points[i-1].x,p.y-points[i-1].y):0,0);
 assert.ok(length(route(WORLD_MAP,'village','bath',['q11-r2']))<length(route(WORLD_MAP,'village','bath')));
 assert.ok(length(route(WORLD_MAP,'barricade','hill',['q11-r3']))<length(route(WORLD_MAP,'barricade','hill')));
 assert.equal(sessionGates(ADVENTURE_MAP,[]).length,2);assert.equal(sessionGates(ADVENTURE_MAP,['hut','glade']).length,0);
});
test('prerequisite is enforced at both domain entry and durable transaction, before session commit',()=>{
 let save=initialSave(content);save=act(save,{type:'checkpoint',checkpoint:{...save.checkpoint,regionId:WORLD_MAP.id,point:node(WORLD_MAP,'thicket')}});
 const s=createState(content,toProgressView(save));assert.equal(command(s,{type:'scout',id:'q11-s4'}),false);
 assert.throws(()=>act(save,{type:'begin-encounter',sessionId:'locked',encounterId:'q11-s4',checkpoint:save.checkpoint}),/prerequisites/);assert.equal(save.session,null);
});
test('S4 victory depends on source guardian, surviving optional enemies do not block and do not produce extra results',()=>{
 let save=initialSave(content);save.restoredIds=['q11-r1'];save.rewardedIds=['q11-first-s1'];save.checkpoint={...save.checkpoint,regionId:WORLD_MAP.id,point:node(WORLD_MAP,'thicket')};validateSave(save,content);
 const s=createState(content,toProgressView(save));assert.ok(command(s,{type:'scout',id:'q11-s4'}));assert.ok(command(s,{type:'enter'}));
 assert.ok(s.enemies.length===5);s.enemies.find(e=>e.id.endsWith(':source')).hp=0;step(s,{x:0,y:0});assert.equal(s.result.kind,'victory');assert.equal(s.enemies.filter(e=>e.hp>0).length,4);
 const serial=s.eventSerial;step(s,{x:0,y:0});assert.equal(s.eventSerial,serial);
});
test('section selection stays bounded at phone orientations and positions; fail closed on unqualified huge view',()=>{
 for(const viewport of[{width:956/.65,height:540/.65},{width:430/.65,height:932/.65}])for(let x=-600;x<700;x+=79)for(let y=-600;y<700;y+=83)assert.ok(visibleSections({x,y,...viewport}).length<=SECTION_CAP);
 assert.throws(()=>visibleSections({x:0,y:0,width:9000,height:9000}),/residency/);
});
test('malformed objective and prerequisite references are rejected before use',()=>{
 for(const patch of[{objectiveSpawnIds:['missing']},{requiredRestoredIds:['missing']},{activationRange:-1}]){const bad=structuredClone(content);Object.assign(bad.encounters.at(-1),patch);assert.throws(()=>validateContent(bad));}
});

test('exported maps contain the exact authored path coordinates',async()=>{
 const {readFileSync}=await import('node:fs');
 for(const [map,file]of[[WORLD_MAP,'world'],[ADVENTURE_MAP,'adventure']]){const svg=readFileSync('public/maps/'+file+'.svg','utf8');for(const path of map.paths)assert.ok(svg.includes('data-path="'+path.id+'" points="'+pathPoints(map,path).map(p=>p.x+','+p.y).join(' ')+'"'));}
});

test('world guide advances both main orders without mandatory optional work or repeated goals',()=>{
 for(const [restored,id]of[[[],'outskirts'],[['q11-r1'],'barricade'],[['q11-r1','q11-r3'],'thicket'],[['q11-r1','q11-r4'],'barricade'],[['q11-r1','q11-r3','q11-r4'],'lair'],[['q11-r1','q11-r4','q11-r3'],'lair']])assert.equal(worldDestination(content,restored).id,id);
});

test('S1: one attempt, two ordered waves, no early victory or combat reset',()=>{
 let save=initialSave(content);save=act(save,{type:'checkpoint',checkpoint:{...save.checkpoint,regionId:WORLD_MAP.id,point:node(WORLD_MAP,'outskirts')}});
 const s=createState(content,toProgressView(save));
 assert.ok(command(s,{type:'scout',id:'q11-s1'}));assert.ok(command(s,{type:'enter'}));
 assert.deepEqual(getView(s).wave,{current:1,total:2});assert.equal(s.enemies.length,1);
 const id=s.activeHeroId,other=s.progress.squad.find(x=>x!==id);
 s.player.hp=50;s.heroHp[id]=50;s.heroHp[other]=0;s.heroCombat[id].ultimate=40;s.heroCombat[id].cooldowns.ability1=4;
 s.dodgeCharges=0;s.dodgeRechargeRemaining=2;
 s.enemies[0].hp=0;
 step(s,{x:0,y:0});
 assert.equal(s.phase,'arena');assert.equal(s.result,null);assert.deepEqual(getView(s).wave,{current:2,total:2});
 assert.deepEqual(s.enemies.filter(e=>e.hp>0).map(e=>e.id),['enemy:q11-s1:guardian-next']);
 assert.equal(s.player.hp,50);assert.equal(s.heroHp[other],0);assert.equal(s.heroCombat[id].ultimate,40);
 assert.ok(s.heroCombat[id].cooldowns.ability1>3.9);assert.equal(s.dodgeCharges,0);assert.ok(s.dodgeRechargeRemaining>1.9);
 assert.equal(s.events.filter(e=>e.type==='result').length,0);
 step(s,{x:0,y:0});assert.equal(s.enemies.length,2);
 s.enemies.find(e=>e.id.endsWith(':guardian-next')).hp=0;step(s,{x:0,y:0});
 assert.equal(s.result.kind,'victory');assert.equal(s.result.committed,false);
 assert.equal(s.events.filter(e=>e.type==='result').length,1);step(s,{x:0,y:0});
 assert.equal(s.events.filter(e=>e.type==='result').length,1);
});

test('missing objective cannot produce victory even if another named target is defeated',()=>{
 const c=structuredClone(content),e=c.encounters.find(e=>e.id==='q11-s4');e.objectiveSpawnIds=['source','upper'];validateContent(c);
 let save=initialSave(c);save.restoredIds=['q11-r1'];save.rewardedIds=['q11-first-s1'];save.checkpoint={...save.checkpoint,regionId:WORLD_MAP.id,point:node(WORLD_MAP,'thicket')};
 const s=createState(c,toProgressView(save));assert.ok(command(s,{type:'scout',id:'q11-s4'}));assert.ok(command(s,{type:'enter'}));
 s.enemies=s.enemies.filter(e=>!e.id.endsWith(':upper'));s.enemies.find(e=>e.id.endsWith(':source')).hp=0;step(s,{x:0,y:0});
 assert.equal(s.result,null);assert.equal(s.phase,'arena');
});

test('wave content rejects omissions, duplicates, unknown IDs, empty groups and early objectives',()=>{
 for(const patch of [
  {waveSpawnIds:[['guardian']]},
  {waveSpawnIds:[['guardian'],['guardian','guardian-next']]},
  {waveSpawnIds:[['guardian'],['missing']]},
  {waveSpawnIds:[[],['guardian','guardian-next']]},
  {waveSpawnIds:[]},
  {objectiveSpawnIds:['guardian']}
 ]){const c=structuredClone(content);Object.assign(c.encounters.find(e=>e.id==='q11-s1'),patch);assert.throws(()=>validateContent(c));}
});

test('retreat during wave two produces a single retreat, and retry starts wave one',()=>{
 let save=initialSave(content);save=act(save,{type:'checkpoint',checkpoint:{...save.checkpoint,regionId:WORLD_MAP.id,point:node(WORLD_MAP,'outskirts')}});
 const s=createState(content,toProgressView(save));assert.ok(command(s,{type:'scout',id:'q11-s1'}));assert.ok(command(s,{type:'enter'}));
 s.enemies[0].hp=0;step(s,{x:0,y:0});assert.equal(getView(s).wave.current,2);
 assert.ok(command(s,{type:'retreat'}));assert.equal(s.result.kind,'retreat');assert.equal(command(s,{type:'retreat'}),false);
 applyProgress(s,toProgressView(save));assert.ok(command(s,{type:'return'}));assert.equal(s.waveIndex,undefined);
 assert.ok(command(s,{type:'scout',id:'q11-s1'}));assert.ok(command(s,{type:'enter'}));assert.deepEqual(getView(s).wave,{current:1,total:2});assert.equal(s.enemies.length,1);
});

test('S2 target object is stationary and only its destruction satisfies the announced objective',()=>{
 let save=initialSave(content);save.restoredIds=['q11-r1'];save.rewardedIds=['q11-first-s1'];save.checkpoint={...save.checkpoint,regionId:WORLD_MAP.id,point:node(WORLD_MAP,'bath')};validateSave(save,content);
 const s=createState(content,toProgressView(save));assert.ok(command(s,{type:'scout',id:'q11-s2'}));assert.ok(command(s,{type:'enter'}));
 const source=s.enemies.find(e=>e.kind==='object'),p={x:source.x,y:source.y};
 const guard=s.enemies.find(e=>e.kind!=='object');guard.hp=0;for(let i=0;i<120;i++)step(s,{x:0,y:0});
 assert.deepEqual({x:source.x,y:source.y},p);assert.equal(source.telegraph,null);assert.equal(s.result,null);
 source.hp=0;step(s,{x:0,y:0});assert.equal(s.result.kind,'victory');
});
