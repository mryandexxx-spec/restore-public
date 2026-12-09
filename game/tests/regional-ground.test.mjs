import assert from 'node:assert/strict';
import {test} from 'node:test';
import {WORLD_MAP,SECTION,CELL,walkableCell} from '../test-build/graybox-layout.js';
import {project} from '../test-build/projection.js';
import {prepareRegionalGround,isRegionalFloor,inverseRegionProjection,regionalMaterial,regionalProps,regionalBuildingReady} from '../test-build/regional-ground.js';
const plan=prepareRegionalGround(WORLD_MAP);
test('regional material uses the existing floor without changing physical geography',()=>{
 for(let y=0;y<WORLD_MAP.bounds.height;y+=CELL)for(let x=0;x<WORLD_MAP.bounds.width;x+=CELL){
  const p={x:x+40,y:y+40},floor=walkableCell(WORLD_MAP,x,y),m=regionalMaterial(plan,p,[]);
  assert.equal(isRegionalFloor(plan,p),floor);
  assert.equal(m.floor,floor);
  if(!floor)assert.equal(m.earth,0,'no road on blocked ground');
  assert.ok(m.earth>=0&&m.litter>=0&&m.moss>=0);
  assert.ok(Math.abs(m.earth+m.litter+m.moss-1)<1e-8);
  assert.deepEqual(m,regionalMaterial(plan,p,[]));
 }
 const p=WORLD_MAP.places[0],q=inverseRegionProjection(project(p.x,p.y).x,project(p.x,p.y).y);
 assert.ok(Math.abs(q.x-p.x)<1e-8&&Math.abs(q.y-p.y)<1e-8);
});
test('settlement and workshop presentation changes only with its own committed restoration',()=>{
 assert.deepEqual(plan.buildings.map(b=>b.id),['village','yard']);
 for(const b of plan.buildings){
  assert.equal(isRegionalFloor(plan,b),false,'building ground root must be blocked');
  assert.equal(regionalBuildingReady(b,[]),false);
  assert.equal(regionalBuildingReady(b,[b.id==='village'?'q11-r5':'q11-r1']),false);
  assert.equal(regionalBuildingReady(b,[b.restorationId]),true);
  assert.equal(regionalMaterial(plan,b,[]).light,0);
  assert.equal(regionalMaterial(plan,b,[b.restorationId]).light,1);
 }
});
test('adjacent projected sections own deterministic, unique and collision-safe scenery roots',()=>{
 const seen=new Set();
 const b=WORLD_MAP.bounds, corners=[project(0,0),project(b.width,0),project(0,b.height),project(b.width,b.height)];
 const minX=Math.floor(Math.min(...corners.map(p=>p.x))/SECTION)*SECTION,maxX=Math.floor(Math.max(...corners.map(p=>p.x))/SECTION)*SECTION;
 const minY=Math.floor(Math.min(...corners.map(p=>p.y))/SECTION)*SECTION,maxY=Math.floor(Math.max(...corners.map(p=>p.y))/SECTION)*SECTION;
 let count=0;const kinds=new Set();
 for(let top=minY;top<=maxY;top+=SECTION)for(let left=minX;left<=maxX;left+=SECTION){
  const props=regionalProps(plan,left,top);
  assert.deepEqual(props,regionalProps(plan,left,top));
  for(const p of props){
   const q=project(p.x,p.y);
   assert.ok(q.x>=left&&q.x<left+SECTION&&q.y>=top&&q.y<top+SECTION);
   assert.equal(isRegionalFloor(plan,p),false);
   assert.equal(seen.has(p.id),false,p.id);seen.add(p.id);
   assert.ok(plan.buildings.every(b=>Math.hypot(p.x-b.x,p.y-b.y)>=170));
   assert.ok(p.width>0&&p.width<180);
   kinds.add(p.kind);count++;
  }
 }
 assert.ok(count>0);assert.ok(kinds.size>=4);
});
