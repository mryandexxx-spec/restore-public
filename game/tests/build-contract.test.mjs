import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assertDemoBuild, validatePackageLock } from '../scripts/build-contract.mjs';
import { GAME_SCOPE, pwaOptions } from '../pwa.config.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url)));

test('demo entry rejects commercial mode independently of commerce adapter', () => {
  assertDemoBuild(undefined);
  assertDemoBuild('demo');
  for (const mode of ['commercial', 'production', 'native']) assert.throws(() => assertDemoBuild(mode));
});

test('qualified lock remains unchanged except isolated package identity', () => {
  validatePackageLock(pkg, lock);
  const baseline = JSON.parse(readFileSync(new URL('../../qualify/package-lock.json', import.meta.url)));
  const actual = structuredClone(lock);
  for (const value of [baseline, actual]) {
    delete value.name; delete value.version;
    delete value.packages[''].name; delete value.packages[''].version;
  }
  assert.deepEqual(actual, baseline, 'foundation reuses the already qualified resolution without package upgrades');
});

test('dependency and registry changes fail the preinstall contract', () => {
  const changedPackage = structuredClone(pkg);
  changedPackage.dependencies.phaser = '^4.2.1';
  assert.throws(() => validatePackageLock(changedPackage, lock));
  const changedLock = structuredClone(lock);
  changedLock.packages['node_modules/phaser'].resolved = 'https://other.invalid/phaser.tgz';
  assert.throws(() => validatePackageLock(pkg, changedLock));
  changedLock.packages['node_modules/phaser'].resolved = lock.packages['node_modules/phaser'].resolved;
  delete changedLock.packages['node_modules/phaser'].integrity;
  assert.throws(() => validatePackageLock(pkg, changedLock));
});

test('game offline shell is bounded to its own route and natural worker activation', () => {
  assert.equal(GAME_SCOPE, '/restore-public/game/');
  assert.equal(pwaOptions.scope, GAME_SCOPE);
  assert.equal(pwaOptions.workbox.skipWaiting, false);
  assert.equal(pwaOptions.workbox.clientsClaim, false);
  assert.equal(pwaOptions.workbox.runtimeCaching.length, 1);
  const optional = pwaOptions.workbox.runtimeCaching[0];
  assert.equal(optional.options.cacheName, 'restore-game-v1-factory-packs');
  for (const path of ['/restore-public/qualify/actors/factory-test-0123456789abcdef.webp', '/restore-public/game/actors/factory-test.webp', '/api/', '/restore-public/game/index.html']) {
    assert.equal(optional.urlPattern({url:new URL(path,'https://example.test'),sameOrigin:true}), false);
  }
  assert.ok(pwaOptions.workbox.navigateFallbackAllowlist.some(rule => rule.test(GAME_SCOPE)));
  for (const path of ['/restore-public/qualify/', '/restore-public/lab/', '/restore-public/game/unknown', '/api/']) {
    assert.ok(pwaOptions.workbox.navigateFallbackAllowlist.every(rule => !rule.test(path)), path);
  }
});

test('shared publisher delivers checked Codex artifacts without building or testing in Actions', () => {
  const source = readFileSync(new URL('../../.github/workflows/lab-pages.yml', import.meta.url), 'utf8');
  for (const expected of [
    "paths: ['.github/pages-release.json']", 'codex-pages.mjs release',
    'codex-pages.mjs verify', 'steps.release.outputs.artifact_commit',
    'steps.release.outputs.manifest_sha256', 'path: pages-package/site',
    'persist-credentials: false', 'name: github-pages',
  ]) assert.ok(source.includes(expected), 'publisher lost ' + expected);
  assert.doesNotMatch(source, /(?:npm|npx|setup-node|playwright|vite build|workflow_dispatch|pull_request)/);
  const packager = readFileSync(new URL('../scripts/codex-pages.mjs', import.meta.url), 'utf8');
  for (const route of ['game', 'qualify', 'lab']) {
    assert.ok(packager.includes('href="' + route + '/"'), 'shared root lost historical route ' + route);
  }
  for (const expected of ['verifyResult(root, reportPath)', 'pwaTestRevision', 'build-sha.txt', 'sourceTree', 'distDigest']) {
    assert.ok(packager.includes(expected), 'packager lost exact build provenance: ' + expected);
  }
});
