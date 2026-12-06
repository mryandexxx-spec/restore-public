import assert from 'node:assert/strict';

// Qualified pins. Updating these requires an explicit dependency qualification.
export const expected = Object.freeze({
  node: '24.23.0', npm: '11.21.3', phaser: '4.2.1', idb: '8.0.4',
  typescript: '7.0.2', vite: '8.4.1', playwright: '1.65.2',
  'fake-indexeddb': '6.2.9', 'vite-plugin-pwa': '2.0.0', 'workbox-build': '7.4.1',
});

export function assertDemoBuild(mode) {
  assert.equal(mode || 'demo', 'demo', 'This entry includes mock commerce and cannot produce a commercial build');
}

export function validatePackageLock(pkg, lock) {
  assert.equal(pkg.name, 'restore-game');
  assert.equal(pkg.private, true);
  assert.equal(pkg.engines.node, expected.node);
  assert.deepEqual(pkg.dependencies, { phaser: expected.phaser, idb: expected.idb });
  assert.deepEqual(pkg.devDependencies, {
    typescript: expected.typescript, vite: expected.vite, playwright: expected.playwright,
    'fake-indexeddb': expected['fake-indexeddb'], 'vite-plugin-pwa': expected['vite-plugin-pwa'],
    'workbox-build': expected['workbox-build'],
  });
  assert.deepEqual(pkg.overrides, { 'workbox-build': '7.4.1', 'workbox-window': '7.4.1' });
  for (const key of ['optionalDependencies', 'peerDependencies', 'bundledDependencies', 'bundleDependencies', 'resolutions', 'workspaces']) {
    assert.equal(pkg[key], undefined, 'unexpected dependency directive: ' + key);
  }
  assert.equal(lock.lockfileVersion, 3);
  assert.equal(lock.name, pkg.name);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].name, pkg.name);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
  assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    assert.equal(lock.packages['node_modules/' + name]?.version, version, 'direct version mismatch: ' + name);
  }
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path) continue;
    assert.ok(path.startsWith('node_modules/') && !path.includes('..') && !entry.link, 'invalid dependency path: ' + path);
    assert.ok(typeof entry.resolved === 'string' && entry.resolved.startsWith('https://registry.npmjs.org/'), 'unexpected registry: ' + path);
    assert.match(entry.integrity ?? '', /^sha(256|384|512)-/, 'missing strong integrity: ' + path);
  }
}
