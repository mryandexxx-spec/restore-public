import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { GRASS_FRAMES } from '../test-build/grass-assets.js';
import { worldMeadowPlan, arenaMeadowPlan, placeMeadow, meadowPlacementAllowed, sampleTrail } from '../test-build/meadow-layout.js';

const frameIds = new Set(GRASS_FRAMES.map(frame => frame.id));
function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
const content = freeze(structuredClone(DEFAULT_CONTENT));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Independent geometric oracle: perpendicular distance plus endpoint cases.
function segmentDistance(point, a, b) {
  const length = distance(a, b);
  if (!length) return distance(point, a);
  const along = ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length;
  if (along <= 0) return distance(point, a);
  if (along >= length) return distance(point, b);
  return Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / length;
}
function outsideRect(point, radius, rect) {
  const closest = { x: Math.min(rect.x + rect.width, Math.max(rect.x, point.x)), y: Math.min(rect.y + rect.height, Math.max(rect.y, point.y)) };
  assert.ok(distance(point, closest) >= radius - 1e-6, 'Grass footprint overlaps a wall, water, or protected prop');
}
function inspectPlacements(plan, placements, physicalWalls = [], interactions = []) {
  assert.ok(placements.length <= plan.limit, 'Grass exceeds the requested image budget');
  const patches = new Map(plan.patches.map(patch => [patch.id, patch]));
  for (const plant of placements) {
    for (const key of ['x', 'y', 'scale', 'alpha', 'radius']) assert.ok(Number.isFinite(plant[key]), 'Non-finite grass ' + key);
    assert.ok(plant.scale > 0 && plant.radius > 0 && plant.alpha > 0 && plant.alpha <= 1);
    assert.ok(frameIds.has(plant.frame), 'Placement selects a frame absent from the shipped atlas');
    const b = plan.bounds;
    assert.ok(plant.x - plant.radius >= b.x && plant.x + plant.radius <= b.x + b.width && plant.y - plant.radius >= b.y && plant.y + plant.radius <= b.y + b.height, 'Grass ground footprint leaves playable bounds');
    for (const rect of [...plan.blocked, ...plan.water.filter(r=>!r.knots), ...physicalWalls]) outsideRect(plant, plant.radius, rect);
    for (const clearing of [...plan.clearings, ...interactions]) assert.ok(distance(plant, clearing) >= plant.radius + clearing.radius - 1e-6, 'Grass covers a protected spawn or interaction');
    for (const trail of plan.trails) for (let i = 1; i < trail.points.length; i++) {
      assert.ok(segmentDistance(plant, trail.points[i - 1], trail.points[i]) >= plant.radius + trail.width * 2 / 3 - 1e-6, 'Grass overlaps the complete painted trail shoulder');
    }
    if (plan.quiet) {
      const q = plan.quiet;
      assert.ok(((plant.x - q.x) / (q.radiusX + plant.radius)) ** 2 + ((plant.y - q.y) / (q.radiusY + plant.radius)) ** 2 >= 1 - 1e-8, 'Grass enters the clear combat floor');
    }
    const patch = patches.get(plant.patchId); assert.ok(patch, 'Grass was scattered outside an authored cluster');
    assert.ok(((plant.x - patch.x) / patch.radiusX) ** 2 + ((plant.y - patch.y) / patch.radiusY) ** 2 <= 1 + 1e-8, 'Grass leaves its declared cluster');
  }
}

test('real world and arenas use stable, diverse clusters outside gameplay and terrain exclusions', () => {
  const fixtures = [
    ...content.regions.map(region => ({
      plan: worldMeadowPlan(content, region.id), ceiling: 220, bounds: region.zone.bounds,
      walls: [...region.zone.walls, ...region.gates.map(gate => gate.wall)],
      interactions: [{ ...region.zone.spawn, radius: 0 }, ...content.encounters.filter(e => e.regionId === region.id).map(e => ({ x: e.x, y: e.y, radius: e.radius }))],
    })),
    ...content.encounters.map(encounter => {
      const arena = content.arenas.find(value => value.id === encounter.arenaId);
      return {
        plan: arenaMeadowPlan(content, encounter.id), ceiling: 120, bounds: arena.zone.bounds, walls: arena.zone.walls,
        interactions: [{ ...arena.zone.spawn, radius: 0 }, ...encounter.enemySpawns.map(e => ({ x: e.x, y: e.y, radius: content.enemies.find(def => def.id === e.enemyId).radius }))],
      };
    }),
  ];
  for (const fixture of fixtures) {
    const plan = freeze(fixture.plan), before = JSON.stringify(plan), placements = placeMeadow(plan);
    assert.deepEqual(plan.bounds, fixture.bounds);
    assert.ok(plan.limit <= fixture.ceiling, 'Published per-scene grass budget increased');
    assert.ok(placements.length >= GRASS_FRAMES.length * 2, 'Meadow is empty or only a frame showcase');
    assert.deepEqual(placeMeadow(plan), placements, 'Reloading the same seed rearranges the terrain');
    assert.equal(JSON.stringify(plan), before, 'Placement mutates its plan');
    inspectPlacements(plan, placements, fixture.walls, fixture.interactions);
    assert.ok(new Set(placements.map(plant => plant.frame)).size >= 3, 'A meadow repeats only one or two authored shapes');
    assert.ok(new Set(placements.map(plant => plant.patchId)).size >= 4, 'Vegetation collapsed into one cluster');
    assert.ok(new Set(placements.map(plant => plant.scale.toFixed(2))).size >= 3, 'Grass scale variation disappeared');
    assert.notDeepEqual(placeMeadow({ ...plan, seed: plan.seed + 1 }), placements, 'Placement ignores its deterministic seed');
  }
  assert.deepEqual(content, DEFAULT_CONTENT, 'Presentation planning changed gameplay content');
});

test('congested or disabled meadow plans stop below the budget without a uniform fallback', () => {
  const plan = worldMeadowPlan(content, content.startRegionId);
  assert.deepEqual(placeMeadow({ ...plan, limit: 0 }), []);
  assert.deepEqual(placeMeadow({ ...plan, patches: [] }), []);
  const congested = { ...plan, blocked: [...plan.blocked, { ...plan.bounds }] };
  assert.deepEqual(placeMeadow(congested), [], 'Fully protected ground received fallback grass');
  const limited = { ...plan, limit: 5 }, placements = placeMeadow(limited);
  assert.ok(placements.length > 0 && placements.length <= 5);
  inspectPlacements(limited, placements);
});

test('trail sampling and footprint exclusions retain clear edges, endpoints and combat space', () => {
  const control = freeze([{ x: 100, y: 100 }, { x: 200, y: 180 }, { x: 320, y: 80 }]);
  const sampled = sampleTrail(control);
  assert.deepEqual(sampled[0], control[0]); assert.deepEqual(sampled.at(-1), control.at(-1));
  assert.ok(sampled.length > control.length && sampled.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  assert.deepEqual(sampleTrail(control), sampled);
  const plan = {
    mode: 'arena', zoneId: 'fixture', seed: 1, limit: 5, bounds: { x: 0, y: 0, width: 600, height: 600 },
    trails: [{ id: 'walkway', points: sampleTrail([{ x: 100, y: 200 }, { x: 400, y: 200 }]), width: 30 }],
    blocked: [{ x: 300, y: 300, width: 60, height: 80 }], water: [],
    clearings: [{ x: 160, y: 400, radius: 30 }], quiet: { x: 450, y: 450, radiusX: 60, radiusY: 30 }, patches: [],
  };
  for (const point of [{ x: 5, y: 100 }, { x: 330, y: 340 }, { x: 160, y: 400 }, { x: 250, y: 225 }, { x: 90, y: 200 }, { x: 450, y: 450 }]) {
    assert.equal(meadowPlacementAllowed(plan, point, 10), false, 'Protected fixture point accepted: ' + JSON.stringify(point));
  }
  for (const point of [{ x: 280, y: 340 }, { x: 250, y: 240 }, { x: 60, y: 200 }, { x: 550, y: 450 }]) {
    assert.equal(meadowPlacementAllowed(plan, point, 10), true, 'Clear fixture point rejected: ' + JSON.stringify(point));
  }
});
