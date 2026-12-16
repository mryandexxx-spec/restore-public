import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(packageRoot, '..');
const expected = {
  node: '24.23.0',
  phaser: '4.2.1',
  typescript: '7.0.2',
  vite: '8.4.1',
  playwright: '1.65.2',
  idb: '8.0.4',
  'fake-indexeddb': '6.2.9',
  'vite-plugin-pwa': '2.0.0',
  'workbox-build': '7.4.1',
};
const git = (...args) => execFileSync('git', args, {
  cwd: repositoryRoot, encoding: 'utf8',
}).trim();
const hash = value => createHash('sha256').update(value).digest('hex');
const readJSON = path => JSON.parse(readFileSync(path, 'utf8'));
const packageBytes = readFileSync(join(packageRoot, 'package.json'));
const lockBytes = readFileSync(join(packageRoot, 'package-lock.json'));
const pkg = JSON.parse(packageBytes);
const lock = JSON.parse(lockBytes);

assert.equal(process.versions.node, expected.node, 'qualification Node version changed');
assert.equal(pkg.private, true);
assert.equal(process.env.QUALIFY_BUILD_MODE || 'qualification', 'qualification', 'mock commerce fixture is not a commercial build');
assert.deepEqual(pkg.dependencies, { phaser: expected.phaser, idb: expected.idb });
assert.deepEqual(pkg.devDependencies, {
  typescript: expected.typescript, vite: expected.vite, playwright: expected.playwright,
  'fake-indexeddb': expected['fake-indexeddb'], 'vite-plugin-pwa': expected['vite-plugin-pwa'], 'workbox-build': expected['workbox-build'],
});
assert.deepEqual(pkg.overrides, { 'workbox-build': '7.4.1', 'workbox-window': '7.4.1' });
assert.equal(lock.lockfileVersion, 3);
assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);

const versions = {
  node: process.versions.node,
  npm: execFileSync('npm', ['--version'], { cwd: packageRoot, encoding: 'utf8' }).trim(),
};
for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
  const installed = readJSON(join(packageRoot, 'node_modules', name, 'package.json'));
  assert.equal(installed.version, version, 'installed package version differs: ' + name);
  assert.equal(lock.packages['node_modules/' + name]?.version, version, 'locked package version differs: ' + name);
  versions[name] = installed.version;
}

const sourceSha = git('rev-parse', 'HEAD');
const sourceTree = git('rev-parse', 'HEAD^{tree}');
assert.match(sourceSha, /^[a-f0-9]{40}$/);
assert.match(sourceTree, /^[a-f0-9]{40}$/);
if (process.env.QUALIFY_SOURCE_SHA) {
  assert.equal(sourceSha, process.env.QUALIFY_SOURCE_SHA, 'build is not on the requested source commit');
}
const baseSha = process.env.QUALIFY_BASE_SHA || null;
let baseTree = null;
if (baseSha) {
  assert.match(baseSha, /^[a-f0-9]{40}$/);
  baseTree = git('rev-parse', baseSha + '^{tree}');
  if (process.env.QUALIFY_BASE_TREE) assert.equal(baseTree, process.env.QUALIFY_BASE_TREE);
}
const testTargetSha = process.env.QUALIFY_TEST_TARGET_SHA || null;
if (testTargetSha) assert.equal(testTargetSha, sourceSha, 'this fixture qualifies the checked-out head only');
if (process.env.GITHUB_ACTIONS === 'true') {
  assert.equal(process.env.GITHUB_REPOSITORY, 'mryandexxx-spec/restore-public', 'runtime builds belong in the public repository');
}

const result = {
  schema: 1,
  fixtureVersion: pkg.version,
  buildMode: 'qualification',
  context: process.env.QUALIFY_BUILD_CONTEXT || 'local-build',
  codexSessionId: process.env.QUALIFY_BUILD_CONTEXT === 'codex-check' ? process.env.CODEX_CHECK_SESSION || null : null,
  reportsTestResults: false,
  repository: process.env.GITHUB_REPOSITORY || 'mryandexxx-spec/restore-public',
  sourceSha,
  pwaBuildId: sourceSha,
  pwaTestRevision: null,
  sourceTree,
  sourceCommitTime: git('show', '-s', '--format=%cI', 'HEAD'),
  baseSha,
  baseTree,
  testTargetSha,
  testTargetTree: testTargetSha ? sourceTree : null,
  packageSha256: hash(packageBytes),
  packageLockSha256: hash(lockBytes),
  versions,
  pullRequest: process.env.QUALIFY_PR_NUMBER || null,
  event: process.env.GITHUB_EVENT_NAME || null,
  runId: process.env.GITHUB_RUN_ID || null,
  runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
  headRef: process.env.GITHUB_HEAD_REF || null,
  baseRef: process.env.GITHUB_BASE_REF || null,
  fixturePath: '/restore-public/qualify/',
};
const serialized = JSON.stringify(result, null, 2) + '\n';
for (const [directory, name] of [['public', 'build-info.json'], ['evidence', 'provenance.json']]) {
  const destination = join(packageRoot, directory);
  mkdirSync(destination, { recursive: true });
  writeFileSync(join(destination, name), serialized);
}
console.log('Build provenance: ' + sourceSha + ' / tree ' + sourceTree);
