import { imageInfo } from './image-info.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {DEFAULT_CONTENT,canStand} from '../test-build/content.js';
import {worldMeadowPlan} from '../test-build/meadow-layout.js';
import {terrainMaterial,riverOutline,riverSection} from '../test-build/terrain-layout.js';
import {LANDSCAPE_FRAMES} from '../test-build/landscape-assets.js';

test('landscape atlas partitions independent native sprites without missing or shared pixels',()=>{
  const png=readFileSync(new URL('../public/world/landscape-kit.webp',import.meta.url));
  const {width:w,height:h}=imageInfo(png);
  for(const [index,f] of LANDSCAPE_FRAMES.entries()) {
    assert.ok(f.x>=0&&f.y>=0&&f.x+f.width<=w&&f.y+f.height<=h);
    assert.ok(f.anchorX>=0&&f.anchorX<=1&&f.anchorY>=0&&f.anchorY<=1);
    for(const other of LANDSCAPE_FRAMES.slice(0,index))assert.ok(f.x>=other.x+other.width||other.x>=f.x+f.width||f.y>=other.y+other.height||other.y>=f.y+f.height,'Atlas frames overlap');
  }
});

test('visual river stays inside real blocked water and leaves both existing bypasses dry and walkable',()=>{
  const before=JSON.stringify(DEFAULT_CONTENT),region=DEFAULT_CONTENT.regions[0],plan=worldMeadowPlan(DEFAULT_CONTENT,region.id),r=plan.water[0];
  const blockers=[...region.zone.walls,...region.gates.map(g=>g.wall)];
  for(const point of riverOutline(r)) {
    assert.ok(point.x>=r.x&&point.x<=r.x+r.width&&point.y>=r.y&&point.y<=r.y+r.height);
    assert.equal(canStand(point,.01,blockers,region.zone.bounds),false,'Painted water left the collision barrier');
  }
  for(const trail of plan.trails.filter(t=>t.id.startsWith('bypass-')))for(const point of trail.points) {
    assert.equal(terrainMaterial(plan,point).water,false,'Water covers a working bypass');
    assert.equal(canStand(point,16,blockers,region.zone.bounds),true,'Bypass contract changed');
  }
  // The new shore is not simply another parallel straight rectangle.
  assert.ok(new Set([120,220,500,630].map(y=>riverSection(r,y).left.toFixed(2))).size>2);
  assert.equal(JSON.stringify(DEFAULT_CONTENT),before,'Presentation mutated content');
});

test('terrain preserves coherent routes, safe endpoints and finite materials for shifted geography',()=>{
  const source=worldMeadowPlan(DEFAULT_CONTENT,DEFAULT_CONTENT.startRegionId);
  for(const offset of [0,3700]) {
    const shift=p=>({...p,x:p.x+offset,y:p.y-offset,...(p.knots?{knots:p.knots.map(k=>({...k,centre:k.centre+offset,y:k.y-offset}))}:{})});
    const plan={...source,bounds:shift(source.bounds),water:source.water.map(shift),trails:source.trails.map(t=>({...t,points:t.points.map(shift)}))};
    for(const trail of plan.trails)for(const p of [trail.points[0],trail.points.at(-1),trail.points[Math.floor(trail.points.length/2)]]) {
      const m=terrainMaterial(plan,p);assert.ok(m.earth>.95,'A route has a broken surface');
    }
    for(let y=plan.bounds.y-100;y<=plan.bounds.y+plan.bounds.height+100;y+=31)for(let x=plan.bounds.x-100;x<=plan.bounds.x+plan.bounds.width+100;x+=37) {
      const m=terrainMaterial(plan,{x,y});
      for(const value of [m.earth,m.litter,m.moss,m.fade])assert.ok(Number.isFinite(value)&&value>=0&&value<=1);
      assert.ok(Math.abs(m.earth+m.litter+m.moss-1)<1e-8);
    }
  }
});
