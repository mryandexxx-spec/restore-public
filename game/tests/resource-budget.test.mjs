import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { resourceInventory } from '../scripts/resource-budget.mjs';
import { factoryAssetPlan, factoryImageIndex } from '../test-build/factory-plan.js';
import { factoryCatalog } from '../test-build/factory-catalog.js';
import { initialSave, toProgressView, applyAction } from '../test-build/progression.js';
import { factoryContent } from '../test-build/factory-content.js';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { pwaOptions } from '../pwa.config.mjs';
import { imageInfo } from './image-info.mjs';

test('lossless delivery matches the pixel-equivalence receipt, original provenance and measured savings', () => {
  const receipt = JSON.parse(readFileSync('art-masters/image-encoding.json'));
  assert.equal(receipt.allDecodedRgbaIdentical, true);
  let encoded = 0, original = 0;
  for (const item of receipt.assets) {
    const bytes = readFileSync((item.masterOnly ? 'art-masters/' : 'public/') + item.file), info = imageInfo(bytes, item.file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    assert.deepEqual([info.width, info.height], [item.width, item.height]);
    assert.match(item.rgbaSha256, /^[a-f0-9]{64}$/); assert.equal(item.exactRgba, true);
    encoded += bytes.length; original += item.sourceBytes;
  }
  assert.equal(encoded, receipt.encodedBytes); assert.equal(original, receipt.originalBytes);
  assert.ok(encoded < original);
});

test('factory plans depend on squad, outfit and equipment, not catalogue size or ownership', () => {
  const content = factoryContent(structuredClone(DEFAULT_CONTENT));
  let save = initialSave(content);
  const initial = factoryAssetPlan(toProgressView(save));
  assert.deepEqual(initial, ['factory-ivan-hunter', 'factory-ivan-prince', 'factory-yaga-forest', 'factory-yaga-staff']);
  save = applyAction(save, { type: 'costume', heroId: 'ivan', costume: 'scarlet' }, content).save;
  save = applyAction(save, { type: 'equip', heroId: 'ivan', itemId: 'spare-composite-bow' }, content).save;
  assert.deepEqual(factoryAssetPlan(toProgressView(save)), ['factory-ivan-birch', 'factory-ivan-travel', 'factory-yaga-forest', 'factory-yaga-staff']);
  save = applyAction(save, { type: 'squad', squadIds: ['yaga'], activeHeroId: 'yaga' }, content).save;
  const expected = ['factory-yaga-forest', 'factory-yaga-staff'];
  assert.deepEqual(factoryAssetPlan(toProgressView(save)), expected);
  // A larger catalogue cannot add downloads or decoded textures to this plan.
  const extra = Array.from({ length: 1000 }, (_, i) => 'future-catalogue-' + i);
  try {
    for (const key of extra) factoryImageIndex.set(key, factoryCatalog[0]);
    assert.deepEqual(factoryAssetPlan(toProgressView(save)), expected);
  } finally { for (const key of extra) factoryImageIndex.delete(key); }
});

test('optional pack identities, cache scope and image budgets reject mutable or oversized resources', () => {
  const route = pwaOptions.workbox.runtimeCaching[0];
  assert.equal(route.handler, 'CacheFirst'); assert.equal(route.options.expiration.maxEntries, 64);
  for (const asset of factoryCatalog) {
    const bytes = readFileSync('public/' + asset.file), hash = createHash('sha256').update(bytes).digest('hex');
    assert.equal(bytes.length, asset.bytes); assert.equal(hash, asset.sha256);
    assert.ok(asset.file.endsWith('-' + hash.slice(0, 16) + '.webp'));
    assert.ok(asset.bytes <= 750000 && asset.width * asset.height * 4 <= 8 * 1024 * 1024);
    const url = new URL('/restore-public/game/' + asset.file, 'https://example.test');
    assert.equal(route.urlPattern({url,sameOrigin:true}), true);
    assert.equal(route.urlPattern({url,sameOrigin:false}), false);
    url.search = '?mutable=1'; assert.equal(route.urlPattern({url,sameOrigin:true}), false);
  }
  const root = mkdtempSync(join(tmpdir(), 'restore-budget-'));
  try {
    mkdirSync(join(root, 'actors'));
    writeFileSync(join(root, 'index.html'), 'shell');
    const bytes = Buffer.from('small'), hash = createHash('sha256').update(bytes).digest('hex').slice(0,16);
    const file = join(root, 'actors/factory-test-' + hash + '.webp'); writeFileSync(file, bytes);
    assert.equal(resourceInventory(root).precacheBytes, 5);
    writeFileSync(file, Buffer.alloc(750001)); assert.throws(() => resourceInventory(root), /exceeds budget/);
    writeFileSync(file, 'changed'); assert.throws(() => resourceInventory(root), /identity mismatch/);
    rmSync(file); writeFileSync(join(root,'index.html'), Buffer.alloc(16000001)); assert.throws(() => resourceInventory(root), /shell exceeds/);
  } finally { rmSync(root, {recursive:true,force:true}); }
});
