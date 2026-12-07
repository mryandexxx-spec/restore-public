import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { directAssets, directClips } from '../test-build/direct-art.js';
import { pwaOptions } from '../pwa.config.mjs';
import { matchesGlob } from 'node:path';
test('all direct clip bytes, atlas frames and offline coverage match the published provenance', () => {
  const p = JSON.parse(readFileSync(new URL('../public/actors/direct-provenance.json', import.meta.url)));
  assert.deepEqual(p.assets, directAssets); assert.equal(p.sourceResolution, 256);
  assert.ok(p.downloadBytes < 1_500_000); assert.ok(p.decodedRGBABytes < 20_000_000);
  for (const asset of directAssets) {
    const bytes = readFileSync(new URL('../public/' + asset.file, import.meta.url));
    assert.equal(bytes.length, asset.bytes); assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF'); assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length); assert.ok(bytes.length <= pwaOptions.workbox.maximumFileSizeToCacheInBytes);
    assert.ok(pwaOptions.workbox.globPatterns.some(pattern => matchesGlob(asset.file, pattern)));
  }
  for (const [id, clip] of Object.entries(directClips)) {
    const asset = directAssets.find(a => a.key === clip.texture); assert.ok(asset);
    assert.ok(clip.bodyHeight >= 255 && clip.bodyHeight <= 257); assert.equal(clip.frames.length, id.endsWith('base') ? 9 : 8);
    for (const f of clip.frames) { const [x,y,w,h] = f.rect; assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= asset.width && y+h <= asset.height); assert.ok(f.foot[0] >= 0 && f.foot[0] <= w && f.foot[1] >= 0 && f.foot[1] <= h); }
  }
});
