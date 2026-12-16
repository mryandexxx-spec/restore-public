import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expected, assertDemoBuild, validatePackageLock } from './build-contract.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
assert.equal(process.versions.node, expected.node);
assert.equal(execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim(), expected.npm);
assertDemoBuild(process.env.GAME_BUILD_MODE);
validatePackageLock(JSON.parse(readFileSync('package.json')), JSON.parse(readFileSync('package-lock.json')));
const head = git('rev-parse', 'HEAD');
const tree = git('rev-parse', 'HEAD^{tree}');
assert.match(head, /^[a-f0-9]{40}$/);
assert.match(tree, /^[a-f0-9]{40}$/);
if (process.env.GAME_SOURCE_SHA) assert.equal(head, process.env.GAME_SOURCE_SHA);
assert.equal(git('status', '--porcelain', '--untracked-files=all'), '', 'input checkout must be clean');
const base = process.env.GAME_BASE_SHA || null;
let changes = [];
let baseTree = null;
if (base) {
  assert.match(base, /^[a-f0-9]{40}$/);
  baseTree = git('rev-parse', base + '^{tree}');
  changes = git('diff', '--name-only', base, head).split('\n').filter(Boolean);
}
if (process.env.GITHUB_ACTIONS === 'true') assert.equal(process.env.GITHUB_REPOSITORY, 'mryandexxx-spec/restore-public');
const legacyChanges = changes.filter(path => /^(?:lab\/|qualify\/|scripts\/|tests\/|package(?:-lock)?\.json$)/.test(path));
const publisherChanged = changes.includes('.github/workflows/lab-pages.yml');
const result = {
  schema: 1, sourceSha: head, sourceTree: tree, baseSha: base, baseTree,
  testTarget: 'pull-request-head', changes,
  scope: {
    game: 'all foundation source and affected domain, storage, build, browser contracts',
    historicalRuntimeFilesChanged: legacyChanges,
    sharedPublisherChanged: publisherChanged,
    historicalQualification: publisherChanged || legacyChanges.some(path => path.startsWith('qualify/'))
      ? 'owned by scoped qualification checks in Codex; inspect their actual results separately'
      : 'excluded: no qualification runtime or shared publisher dependency changed',
    historicalLab: legacyChanges.some(path => !path.startsWith('qualify/'))
      ? 'owned by scoped lab checks in Codex; inspect their actual results separately'
      : 'excluded: no historical lab source, tests, vendors or package changed',
  },
};
mkdirSync('evidence', { recursive: true });
writeFileSync('evidence/inputs.json', JSON.stringify(result, null, 2) + '\n');
console.log('Verified source ' + head + ' / tree ' + tree + ' against base ' + base);
