import assert from 'node:assert/strict';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { worldMeadowPlan,arenaMeadowPlan } from '../test-build/meadow-layout.js';

/** Read actual texture ownership across restoration rebuilds, arenas and reopen. */
export function assertTerrainArt(value) {
  const art=value.renderer.art;
  assert.equal(art.landscapeSurfaceCount,art.arena?0:1,'World GPU surface lifetime');
  assert.equal(art.arenaSurfaceCount,art.arena?1:0,'Arena GPU surface lifetime');
  assert.equal(art.atmosphereTextureCount,1,'Atmosphere leaked or disappeared across a rebuild');
  assert.ok(art.atmosphere?.active);assert.equal(art.atmosphere.textureCount,1);
  assert.equal(art.atmosphere.mode,art.arena?'arena':'world');
  assert.equal(art.atmosphere.forgeActive,!art.arena&&art.workshop==='restored','Uncommitted forge emits light/smoke');
  assert.equal(art.atmosphere.time,art.meadow.wind.time,'Atmosphere and vegetation use different clocks');
  assert.ok(art.softShadowKeys.length>0&&art.softShadowKeys.length<=5,'Unbounded or missing scenery shadow textures');
  if(art.arena)assert.ok(art.softShadowKeys.every(key=>key.includes('world-pine/')||key.includes('world-rock/')),'World cast texture leaked into arena');
  const terrain=art.terrain;
  assert.ok(terrain?.active,'Actual world terrain image/texture is missing');
  assert.equal(terrain.textureCount,1);assert.equal(terrain.texture,art.arena?'arena-landscape-surface':'world-landscape-surface');
  assert.ok(terrain.width>0&&terrain.height>0&&terrain.width<=2048&&terrain.height<=2048,'Unbounded landscape allocation');
  assert.deepEqual([...terrain.materials].sort(),['earth','litter','moss']);
  // The committed victory clears the durable session before the result scene
  // leaves its arena. Validate the actually rendered arena in that interval too.
  const encounter=art.arena?DEFAULT_CONTENT.encounters.find(entry=>entry.arenaId===art.arena):null;
  if(art.arena)assert.ok(encounter,'Rendered arena has no fixture encounter');
  const plan=encounter?arenaMeadowPlan(DEFAULT_CONTENT,encounter.id):worldMeadowPlan(DEFAULT_CONTENT,value.progress.checkpoint.regionId);
  assert.equal(terrain.river.length,plan.water.length);
  terrain.river.forEach((points,index)=>{
    const r=plan.water[index];
    assert.ok(points.length>4);
    for(const p of points)assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height,'Rendered shore claims a walkable bypass');
  });
}
