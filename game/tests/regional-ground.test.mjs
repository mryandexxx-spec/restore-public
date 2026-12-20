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
 assert.deepEqual(plan.buildings.map(b=>b.id),['village','outskirts','yard']);
 for(const b of plan.buildings){
  assert.equal(isRegionalFloor(plan,b),false,'building ground root must be blocked');
  assert.equal(regionalBuildingReady(b,[]),false);
  assert.equal(regionalBuildingReady(b,[b.id==='yard'?'q11-r1':'q11-r5']),false);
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

import {siteFrames,visibleLandmarks,barriers} from '../test-build/regional-sites.js';
import {pathGate} from '../test-build/graybox-layout.js';
import {streamDistance} from '../test-build/regional-ground.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('measured regional frames fit the registered atlas and have independent source pixels',()=>{
 const provenance=JSON.parse(readFileSync('public/world/provenance.json')).assets.find(a=>a.id==='lesorechye');
 const master=readFileSync(provenance.encoding.originalFile);
 assert.equal(createHash('sha256').update(master).digest('hex'),provenance.encoding.originalSha256);
 const seen=[];
 for(const [x,y,w,h,ax,ay] of Object.values(siteFrames)){
  assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=provenance.width&&y+h<=provenance.height);
  assert.ok(ax>0&&ax<1&&ay>0&&ay<=1);
  for(const [a,b,c,d] of seen)assert.ok(a+c<=x||b+d<=y||x+w<=a||y+h<=b);
  seen.push([x,y,w,h]);
 }
});
test('all fixed roots are off routes and all six states are driven by their own committed ID',()=>{
 for(const site of plan.sites)assert.equal(isRegionalFloor(plan,site),false,site.place+' '+site.frame);
 const initial=visibleLandmarks(plan.sites,[]);
 assert.ok(initial.every(s=>!s.ready&&!s.returning));
 for(const [i,place,frame] of [[1,'village','home'],[2,'bath','bath'],[3,'barricade','oak'],[4,'thicket','arch'],[5,'yard','forge-ready'],[6,'lair','farmer']]){
  const id='q11-r'+i,sites=visibleLandmarks(plan.sites,[id]);
  assert.ok(sites.some(s=>s.place===place&&s.ready&&s.frame===frame));
  assert.deepEqual(sites.filter(s=>s.restorationId!==id),initial.filter(s=>s.restorationId!==id));
  assert.equal(sites.filter(s=>s.place==='village'&&s.returning).length,i===1?3:0);
 }
 const ford=WORLD_MAP.places.find(p=>p.id==='ford');
 assert.ok(isRegionalFloor(plan,ford)&&streamDistance(ford)<67);
});
test('four barriers follow collision midlines, including every independent combination of the two seals',()=>{
 for(let bits=0;bits<8;bits++){
  const restored=[2,3,4].filter(i=>bits&(1<<(i-2))).map(i=>'q11-r'+i);
  const gates=barriers(WORLD_MAP,restored);
  const paths=WORLD_MAP.paths.filter(p=>p.requires&&!restored.includes(p.requires));
  assert.deepEqual(gates.map(g=>g.id),paths.map(p=>p.id));
  for(const [index,path] of paths.entries()){
   const rect=pathGate(WORLD_MAP,path),g=gates[index];
   assert.equal(g.x,rect.x+rect.width/2);assert.equal(g.y,rect.y+rect.height/2);
   assert.equal(g.flip,rect.height>rect.width);assert.equal(g.curse,path.requires==='q11-r4');
  }
 }
});

test('no released captive inherits a building scale, even when only the pass is open',()=>{
 for(let subset=0;subset<64;subset++){
  const restored=Array.from({length:6},(_,n)=>'q11-r'+(n+1)).filter((_,n)=>subset&(1<<n));
  const sites=visibleLandmarks(plan.sites,restored);
  const people=sites.filter(p=>['farmer','weaver'].includes(p.frame));
  for(const actor of people){
    const [,,width,height]=siteFrames[actor.frame];
    assert.ok(actor.width*height/width>=90 && actor.width*height/width<=100);
    if(!actor.restorationId)assert.ok(['ford','outskirts'].includes(actor.place));
    else assert.ok(actor.ready);
  }
  assert.equal(people.filter(p=>p.place==='lair').length,subset&32?2:0);
  assert.equal(sites.some(p=>p.place==='lair'&&p.frame==='arch'),!!(subset&32));
 }
});
