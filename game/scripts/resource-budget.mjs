import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, matchesGlob, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { pwaOptions } from '../pwa.config.mjs';

export function resourceInventory(root, onInventory = () => {}) {
  const files = [];
  function visit(path = '') {
    for (const name of readdirSync(join(root, path)).sort()) {
      const file = join(path, name), stat = statSync(join(root, file));
      if (stat.isDirectory()) visit(file);
      else files.push({ file, bytes: stat.size });
    }
  }
  visit();
  const optional = file => /^(?:actors\/factory-[a-z-]+|creatures\/creature-[a-z-]+)-[a-f0-9]{16}\.webp$/.test(file);
  const precached = file => (pwaOptions.workbox.globPatterns.some(pattern => matchesGlob(file, pattern)) &&
    !pwaOptions.workbox.globIgnores.some(pattern => matchesGlob(file, pattern))) || file === 'build-info-sw.js';
  const sum = group => group.reduce((n, file) => n + file.bytes, 0);
  const scenery = files.find(item => item.file === 'world/provenance.json');
  const worldImages = scenery ? JSON.parse(readFileSync(join(root, scenery.file))).assets : [];
  const worldRgbaBytes = worldImages.reduce((sum, item) => sum + item.width * item.height * 4, 0);
  const packs = files.filter(asset => optional(asset.file));
  const shellBytes = sum(files.filter(asset => precached(asset.file)));
  const report = { schema: 1, totalDistBytes: sum(files), precacheBytes: shellBytes, optionalPackBytes: sum(packs), optionalPackCount: packs.length, worldRgbaBytes,
    budgets: { precacheBytes: 16000000, optionalImageBytes: 750000, selectedSquadEstimatedRgbaBytes: 48 * 1024 * 1024, runtimeCacheEntries: 64 },
    largest: [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 20) };
  // Diagnostics precede assertions, even when a budget is exceeded.
  onInventory(report);
  assert.ok(!files.some(item => item.file.startsWith('art-masters/')), 'Authoring master entered the runtime');
  for (const image of worldImages) {
    assert.ok(image.width * image.height * 4 <= 8 * 1024 * 1024, 'World image exceeds decoded budget: ' + image.file);
  }
  for (const pack of packs) {
    assert.ok(pack.bytes <= report.budgets.optionalImageBytes, 'Optional image exceeds budget: ' + pack.file);
    const hash = createHash('sha256').update(readFileSync(join(root, pack.file))).digest('hex');
    assert.ok(pack.file.endsWith('-' + hash.slice(0, 16) + '.webp'), 'Optional image identity mismatch: ' + pack.file);
    assert.equal(precached(pack.file), false, 'Optional catalogue must not enter install precache');
  }
  assert.ok(shellBytes <= report.budgets.precacheBytes, 'Initial offline shell exceeds 16 MB: ' + shellBytes);
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  resourceInventory('dist', report => {
    mkdirSync('evidence', { recursive: true });
    writeFileSync('evidence/resource-budget.json', JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report));
  });
}
