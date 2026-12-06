import assert from 'node:assert/strict';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { worldMeadowPlan } from '../test-build/meadow-layout.js';

/** Read actual texture ownership across restoration rebuilds, arenas and reopen. */
export function assertTerrainArt(value) {
  const art=value.renderer.art;
  if(art.arena) {
    assert.equal(art.terrain,null,'World surface retained by the arena');
    assert.equal(art.landscapeSurfaceCount,0,'World GPU surface leaked across scene shutdown');
    return;
  }
  const terrain=art.terrain;
  assert.ok(terrain?.active,'Actual world terrain image/texture is missing');
  assert.equal(terrain.textureCount,1);assert.equal(art.landscapeSurfaceCount,1,'Duplicate landscape textures after a world rebuild');
  assert.ok(terrain.width>0&&terrain.height>0&&terrain.width<=2048&&terrain.height<=2048,'Unbounded landscape allocation');
  assert.deepEqual([...terrain.materials].sort(),['earth','litter','moss']);
  const plan=worldMeadowPlan(DEFAULT_CONTENT,value.progress.checkpoint.regionId);
  assert.equal(terrain.river.length,plan.water.length);
  terrain.river.forEach((points,index)=>{
    const r=plan.water[index];
    assert.ok(points.length>4);
    for(const p of points)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height,'Rendered shore claims a walkable bypass');
  });
}
