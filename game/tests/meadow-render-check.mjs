import assert from 'node:assert/strict';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { GRASS_FRAMES, GRASS_TEXTURE } from '../test-build/grass-assets.js';
import { worldMeadowPlan, arenaMeadowPlan } from '../test-build/meadow-layout.js';

const frames = new Map(GRASS_FRAMES.map(frame => [frame.id, frame]));
const limits = new Map([
  ...DEFAULT_CONTENT.regions.map(region => [region.id, worldMeadowPlan(DEFAULT_CONTENT, region.id).limit]),
  ...DEFAULT_CONTENT.encounters.map(encounter => [encounter.arenaId, arenaMeadowPlan(DEFAULT_CONTENT, encounter.id).limit]),
]);

/** Counts, histogram and bounded samples are read from actual Phaser grass images. */
export function assertMeadowArt(value) {
  const meadow = value.renderer?.art?.meadow;
  assert.ok(meadow, 'Actual meadow rendering diagnostics missing');
  assert.equal(meadow.ready, true); assert.equal(meadow.texture, GRASS_TEXTURE);
  assert.equal(meadow.zoneId, value.renderer.art.arena ?? value.progress.checkpoint.regionId, 'Grass belongs to a different world/arena');
  assert.ok(limits.has(meadow.zoneId), 'Unknown meadow zone: ' + meadow.zoneId);
  assert.ok(Number.isInteger(meadow.count) && meadow.count > 0 && meadow.count <= limits.get(meadow.zoneId), 'Rendered grass count exceeds its placement budget or is empty');
  assert.ok(meadow.byFrame && !Array.isArray(meadow.byFrame));
  const used = Object.keys(meadow.byFrame);
  assert.ok(used.length >= 3, 'Rendered meadow lacks authored grass variation');
  let total = 0;
  for (const id of used) {
    assert.ok(frames.has(id), 'Grass uses an unregistered authored frame: ' + id);
    assert.ok(Number.isInteger(meadow.byFrame[id]) && meadow.byFrame[id] > 0);
    total += meadow.byFrame[id];
  }
  assert.equal(total, meadow.count, 'Actual frame histogram disagrees with image count');
  assert.ok(Array.isArray(meadow.samples) && meadow.samples.length <= 6, 'Grass samples must stay bounded');
  assert.deepEqual(meadow.samples.map(sample => sample.frame).sort(), [...used].sort(), 'Expected one actual image sample per used grass frame');
  for (const sample of meadow.samples) {
    const frame = frames.get(sample.frame);
    assert.equal(sample.texture, GRASS_TEXTURE); assert.equal(sample.active, true); assert.equal(sample.visible, true);
    for (const key of ['x', 'y', 'depth', 'originX', 'originY', 'displayWidth', 'displayHeight']) assert.ok(Number.isFinite(sample[key]), 'Invalid actual grass image ' + key);
    assert.ok(Math.abs(sample.originX - frame.anchorX) < 1e-8 && Math.abs(sample.originY - frame.anchorY) < 1e-8, 'Registered grass frame lost its authored ground pivot');
    assert.ok(sample.displayWidth > 0 && sample.displayHeight > 0, 'Actual grass image has no visible size');
    assert.ok(Math.abs(sample.displayWidth / sample.displayHeight - frame.rect.width / frame.rect.height) < 1e-5, 'Grass image stretches the authored frame');
  }
  assert.ok(Number.isFinite(meadow.wind.time)&&meadow.wind.time>=0,'Invalid wind clock');
  for(const sample of meadow.wind.samples)assert.ok(Math.abs(sample.rotation)<=.020001,'Wind over-rotates a rooted tuft');
  return meadow;
}
