import { imageInfo as pngInfo } from './image-info.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { WORLD_ASSETS } from '../test-build/world-assets.js';
import { GRASS_FRAMES, GRASS_TEXTURE } from '../test-build/grass-assets.js';
import { pwaOptions } from '../pwa.config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicRoot = join(root, 'public');
const provenance = JSON.parse(readFileSync(join(publicRoot, 'world/provenance.json'), 'utf8'));

/** Inspect encoded PNG structure only; this does not alter image pixels. */

test('shipped world modules match lossless WebP bytes, pivots, provenance and offline coverage', () => {
  assert.ok(Array.isArray(WORLD_ASSETS) && WORLD_ASSETS.length > 0);
  assert.equal(provenance.schema, 1); assert.ok(Array.isArray(provenance.assets));
  const ids = new Set(), files = new Set(), textureKeys = new Set();
  for (const asset of WORLD_ASSETS) {
    assert.match(asset.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(typeof asset.key === 'string' && asset.key.length > 0);
    assert.match(asset.file, /^world\/[a-z][a-z0-9-]*\.webp$/);
    assert.equal(ids.has(asset.id), false, 'Duplicate asset ID: ' + asset.id); ids.add(asset.id);
    assert.equal(files.has(asset.file), false, 'Duplicate module file: ' + asset.file); files.add(asset.file);
    assert.equal(textureKeys.has(asset.key), false, 'Duplicate Phaser texture key: ' + asset.key); textureKeys.add(asset.key);
    for (const coordinate of ['anchorX', 'anchorY']) assert.ok(Number.isFinite(asset[coordinate]) && asset[coordinate] >= 0 && asset[coordinate] <= 1, 'Invalid normalized ground anchor: ' + asset.id + '/' + coordinate);
    assert.ok(Number.isFinite(asset.width) && asset.width > 0, 'Invalid runtime width: ' + asset.id);
    const bytes = readFileSync(join(publicRoot, asset.file));
    const png = pngInfo(bytes, asset.id);
    assert.ok(bytes.length <= pwaOptions.workbox.maximumFileSizeToCacheInBytes, 'Module exceeds actual precache file limit: ' + asset.id);
    assert.ok(pwaOptions.workbox.globPatterns.some(pattern => matchesGlob(asset.file, pattern)), 'Module excluded from offline allowlist: ' + asset.id);
    const records = provenance.assets.filter(record => record.id === asset.id);
    assert.equal(records.length, 1, 'Missing or duplicate provenance: ' + asset.id);
    const record = records[0];
    assert.equal(record.file, asset.file); assert.equal(record.bytes, bytes.length);
    assert.equal(record.width, png.width); assert.equal(record.height, png.height);
    assert.match(record.sha256, /^[a-f0-9]{64}$/);
    assert.equal(record.sha256, createHash('sha256').update(bytes).digest('hex'), 'Provenance hash differs from shipped bytes: ' + asset.id);
    assert.equal(record.source?.type, 'generated'); assert.equal(record.source?.tool, 'native-imagegen');
  }
  assert.deepEqual(provenance.assets.map(record => record.id).sort(), [...ids].sort(), 'Provenance must cover exactly the shipped world modules');
  const pngFiles = readdirSync(join(publicRoot, 'world')).filter(file => file.endsWith('.webp')).map(file => 'world/' + file).sort();
  assert.deepEqual(pngFiles, [...files].sort(), 'Unused or untracked world PNG would enter the release/precache');
});

test('grass atlas frames use distinct authored regions and valid grounded pivots', () => {
  const atlas = WORLD_ASSETS.find(asset => asset.key === GRASS_TEXTURE);
  assert.ok(atlas, 'Grass atlas is absent from the shipped/preloaded world modules');
  const png = pngInfo(readFileSync(join(publicRoot, atlas.file)), atlas.id);
  assert.ok(Array.isArray(GRASS_FRAMES));
  assert.deepEqual(GRASS_FRAMES.map(frame => frame.id).sort(), ['bank-grass', 'tuft-dry', 'tuft-low', 'tuft-tall', 'tuft-wide', 'tuft-wild']);
  for (const [index, frame] of GRASS_FRAMES.entries()) {
    const rect = frame.rect;
    for (const coordinate of ['x', 'y', 'width', 'height']) assert.ok(Number.isInteger(rect[coordinate]), 'Non-integer grass crop: ' + frame.id + '/' + coordinate);
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0, 'Invalid grass crop: ' + frame.id);
    assert.ok(rect.x + rect.width <= png.width && rect.y + rect.height <= png.height, 'Grass crop extends beyond actual atlas bytes: ' + frame.id);
    for (const coordinate of ['anchorX', 'anchorY']) assert.ok(Number.isFinite(frame[coordinate]) && frame[coordinate] >= 0 && frame[coordinate] <= 1, 'Invalid frame ground anchor: ' + frame.id + '/' + coordinate);
    assert.ok(Number.isFinite(frame.width) && frame.width > 0, 'Invalid projected grass width: ' + frame.id);
    for (const earlier of GRASS_FRAMES.slice(0, index)) {
      const other = earlier.rect;
      const overlaps = rect.x < other.x + other.width && rect.x + rect.width > other.x && rect.y < other.y + other.height && rect.y + rect.height > other.y;
      assert.equal(overlaps, false, 'Grass frames share authored pixels: ' + earlier.id + '/' + frame.id);
    }
  }
});
