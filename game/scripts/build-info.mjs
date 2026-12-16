import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expected, assertDemoBuild, validatePackageLock } from './build-contract.mjs';
import { assertCodexTestContext } from './codex-test-context.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(packageRoot, '..');
const git = (...args) => execFileSync('git', args, { cwd: repositoryRoot, encoding: 'utf8' }).trim();
const hash = value => createHash('sha256').update(value).digest('hex');
const packageBytes = readFileSync(join(packageRoot, 'package.json'));
const lockBytes = readFileSync(join(packageRoot, 'package-lock.json'));
const pkg = JSON.parse(packageBytes);
const lock = JSON.parse(lockBytes);
assertDemoBuild(process.env.GAME_BUILD_MODE);
validatePackageLock(pkg, lock);
assert.equal(process.versions.node, expected.node);
const versions = {
  node: process.versions.node,
  npm: execFileSync('npm', ['--version'], { cwd: packageRoot, encoding: 'utf8' }).trim(),
};
assert.equal(versions.npm, expected.npm);
for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
  const installed = JSON.parse(readFileSync(join(packageRoot, 'node_modules', name, 'package.json')));
  assert.equal(installed.version, version, 'installed package version differs: ' + name);
  versions[name] = installed.version;
}
const sourceSha = git('rev-parse', 'HEAD');
const sourceTree = git('rev-parse', 'HEAD^{tree}');
assert.match(sourceSha, /^[a-f0-9]{40}$/);
assert.match(sourceTree, /^[a-f0-9]{40}$/);
if (process.env.GAME_SOURCE_SHA) assert.equal(sourceSha, process.env.GAME_SOURCE_SHA);
const baseSha = process.env.GAME_BASE_SHA || null;
const baseTree = baseSha ? git('rev-parse', baseSha + '^{tree}') : null;
if (process.env.GAME_BASE_TREE) assert.equal(baseTree, process.env.GAME_BASE_TREE);
const testTargetSha = process.env.GAME_TEST_TARGET_SHA || null;
if (testTargetSha) assert.equal(testTargetSha, sourceSha, 'tests must use the exact checked-out head');
if (process.env.GITHUB_ACTIONS === 'true') assert.equal(process.env.GITHUB_REPOSITORY, 'mryandexxx-spec/restore-public');
const pwaTestRevision = process.env.GAME_SW_TEST_REVISION || null;
if (pwaTestRevision) {
  assertCodexTestContext(process.env, { sourceSha, sourceTree, baseSha, baseTree });
}
const pwaBuildId = sourceSha + (pwaTestRevision ? ':' + pwaTestRevision : '');
const result = {
  schema: 1, appVersion: pkg.version, buildMode: 'demo',
  context: process.env.GAME_BUILD_CONTEXT || 'local-build', reportsTestResults: false,
  codexSessionId: process.env.GAME_BUILD_CONTEXT === 'codex-check' ? process.env.CODEX_CHECK_SESSION || null : null,
  repository: process.env.GITHUB_REPOSITORY || 'mryandexxx-spec/restore-public',
  sourceSha, sourceTree, sourceCommitTime: git('show', '-s', '--format=%cI', 'HEAD'),
  pwaBuildId, pwaTestRevision, baseSha, baseTree,
  testTargetSha, testTargetTree: testTargetSha ? sourceTree : null,
  packageSha256: hash(packageBytes), packageLockSha256: hash(lockBytes), versions,
  pullRequest: process.env.GAME_PR_NUMBER || null, event: process.env.GITHUB_EVENT_NAME || null,
  runId: process.env.GITHUB_RUN_ID || null, runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
  headRef: process.env.GITHUB_HEAD_REF || null, baseRef: process.env.GITHUB_BASE_REF || null,
  appPath: '/restore-public/game/',
};
const serialized = JSON.stringify(result, null, 2) + '\n';
for (const [directory, name] of [['public', 'build-info.json'], ['evidence', 'provenance.json']]) {
  mkdirSync(join(packageRoot, directory), { recursive: true });
  writeFileSync(join(packageRoot, directory, name), serialized);
}
console.log('Game build provenance: ' + sourceSha + ' / tree ' + sourceTree);
