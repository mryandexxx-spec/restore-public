import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CONTENT,canStand,getWorldZone} from '../test-build/content.js';
import {WORLD_MAP as world,ADVENTURE_MAP as s4,sessionGates,mapZone} from '../test-build/graybox-layout.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {camera,extent,passages,valley,revealed,itinerary} from '../test-build/cartography.js';
import {project} from '../test-build/projection.js';

const content=grayboxContent(DEFAULT_CONTENT);
const target=(map,id)=>map.places.find(p=>p.id===id);
function verify(map,walls,start,end){
 const path=itinerary(map,walls,start,end);
 assert.deepEqual(path.at(-1),{x:end.x,y:end.y},end.id);
 let a=start;
 for(const b of path){
  const n=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y));
  for(let i=1;i<=n;i++)assert.ok(canStand({x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n},18,walls,map.bounds),end.id);
  a=b;
 }
 return path;
}
test('Both map cameras keep the actual isometric bearing and location at different scales',()=>{
 for(const map of [world,s4,valley(content)]){
  const e=extent(map.bounds),center={x:e.x+e.width/2,y:e.y+e.height/2};
  for(const [w,h,scale] of [[224,168,.118],[370,240,.06],[744,356,.12]]){
   const cam=camera(center,w,h,scale);
   for(const place of map.places){
    const p=project(place.x,place.y),q=cam.at(place);
    assert.ok(Math.abs((q.x-w/2)/scale+center.x-p.x)<1e-8);
    assert.ok(Math.abs((q.y-h/2)/scale+center.y-p.y)<1e-8);
   }
  }
 }
 const walls=getWorldZone(content,world.id,[]).walls;
 for(let x=480;x<1280;x+=17){
  const from={x,y:1440},[p]=verify(world,walls,from,target(world,'outskirts'));
  const d=project(p.x-x,p.y-1440);
  assert.equal(Math.atan2(d.y,d.x),Math.atan(.5));
 }
});
test('Valley bridge repair replaces the real river bypass with the direct crossing',()=>{
 const map=valley(content),end=target(map,'workshop');
 for(const restored of [[],['old-bridge']]){
  const walls=getWorldZone(content,map.id,restored).walls;
  assert.equal(passages(map,content,walls)[0].locked,!restored.length);
  const path=verify(map,walls,map.spawn,end);
  assert.equal(path.length===1,!!restored.length);
  verify(map,walls,end,map.spawn);
 }
});
test('Two final seals are independent. The player can trace every other road from home',()=>{
 for(const restored of [[],['q11-r3'],['q11-r4'],['q11-r2','q11-r3','q11-r4']]){
  const walls=getWorldZone(content,world.id,restored).walls;
  const gates=passages(world,content,walls);
  assert.equal(gates.length,4);
  for(const g of gates)assert.equal(g.locked,!restored.includes(world.paths.find(p=>p.id===g.id).requires));
  for(const p of world.places){
   if(p.id==='lair'&&gates.some(g=>g.id.startsWith('final')&&g.locked))assert.deepEqual(itinerary(world,walls,world.spawn,p),[]);
   else verify(world,walls,world.spawn,p);
  }
 }
});
test('All three forest routes, both latches, reveal only on discovery',()=>{
 for(const visited of [[],['hut'],['glade'],['hut','glade','secret']]){
  const map=revealed(s4,visited),walls=[...mapZone(s4).walls,...sessionGates(s4,visited)];
  assert.equal(map.paths.some(p=>p.to==='secret'),visited.includes('secret'));
  assert.equal(!!target(map,'secret'),visited.includes('secret'));
  assert.equal(passages(map,content,walls).filter(p=>p.locked).length,sessionGates(s4,visited).length);
  for(const middle of [['wolf','ridge'],['hut'],['marsh','glade']]){
   let a=map.spawn;
   for(const id of ['fork',...middle,'junction','threshold','source']){
    const b=target(map,id);verify(map,walls,a,b);a=b;
   }
  }
 }
});

import {landmarks} from '../test-build/regional-sites.js';
test('Hidden forest sites cannot break the illustrated map or leak a clearing',()=>{
 const sites=landmarks(revealed(s4,[]));
 assert.ok(sites.some(s=>s.place==='hut'));
 assert.ok(!sites.some(s=>s.place==='secret'));
 assert.ok(landmarks(revealed(s4,['secret'])).some(s=>s.place==='secret'));
});
test('Standing by a clipped grid corner still gives the hero a safe first segment',()=>{
 const walls=getWorldZone(content,world.id,[]).walls;
 verify(world,walls,{x:2456,y:795},target(world,'thicket'));
 verify(world,walls,{x:1449,y:2016},target(world,'village'));
 verify(s4,[...mapZone(s4).walls,...sessionGates(s4,[])],{x:1714,y:980},target(s4,'fork'));
});
