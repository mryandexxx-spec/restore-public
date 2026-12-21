import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { makePlan, plannedCommands, runPlan, sourceIdentity, validatePlan, verifyResult } from '../scripts/codex-check.mjs';
import { assertCodexTestContext } from '../scripts/codex-test-context.mjs';
import { shardNames } from '../scripts/ci-shards.mjs';

const rationale = 'This targeted infrastructure fixture exercises the changed source and keeps all unrelated gameplay checks excluded.';
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
function fixture(t, { unit, rootUnit, input } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'restore-codex-runner-test-')), root = join(directory, 'repo'); mkdirSync(root);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  put(join(root, '.gitignore'), 'game/evidence/\ngame/dist/\ngame/test-build/\n');
  put(join(root, 'probe.txt'), 'base\n');
  put(join(root, 'game/package.json'), JSON.stringify({ type: 'module', scripts: {} }));
  put(join(root, 'game/scripts/verify-inputs.mjs'), input || `
    import assert from 'node:assert/strict'; import {writeFileSync} from 'node:fs';
    assert.equal(process.env.GAME_BUILD_CONTEXT,'codex-check'); assert.equal(process.env.GITHUB_RUN_ID,undefined);
    assert.equal(process.env.GAME_SOURCE_SHA,process.env.GAME_TEST_TARGET_SHA);
    assert.match(process.env.CODEX_CHECK_SESSION,/^[a-f0-9-]{36}$/);
    writeFileSync('evidence/inputs.json',JSON.stringify({sessionId:process.env.CODEX_CHECK_SESSION,sourceSha:process.env.GAME_SOURCE_SHA}));
  `);
  put(join(root, 'game/tests/a.test.mjs'), unit || "import test from 'node:test'; import assert from 'node:assert/strict'; test('actual process',{timeout:2000},()=>assert.equal(process.env.GAME_BUILD_CONTEXT,'codex-check'));\n");
  if (rootUnit) put(join(root, 'tests/root.test.mjs'), rootUnit);
  git(root, 'init', '-q'); git(root, 'config', 'user.name', 'Local test'); git(root, 'config', 'user.email', 'local-test@example.invalid');
  git(root, 'add', '.'); git(root, 'commit', '-qm', 'Fixture base'); const base = git(root, 'rev-parse', 'HEAD');
  put(join(root, 'probe.txt'), 'candidate\n'); git(root, 'add', '.'); git(root, 'commit', '-qm', 'Fixture candidate');
  const plan = makePlan(root, base); plan.unitTests = ['game/tests/a.test.mjs'];
  Object.assign(plan.scope, { type: 'tooling', rationale, dependencyPreparation: 'The fixture needs only the executing Node binary and Git; no external dependencies.', otherUnitTests: rationale });
  plan.scope.coverage = plan.changes.map(({ path }) => ({ path, rationale, checks: ['unit:game/tests/a.test.mjs'] }));
  plan.scope.excludedBrowserSuites = Object.fromEntries(shardNames.map(name => [name, rationale]));
  const planPath = join(directory, 'plan.json'); const savePlan = () => writeFileSync(planPath, JSON.stringify(plan, null, 2) + '\n'); savePlan();
  return { root, directory, base, plan, planPath, savePlan, out: join(directory, 'run') };
}

test('draft plan cannot run; exact changes, touched tests and every exclusion require reviewable scope', t => {
  const f = fixture(t), observed = sourceIdentity(f.root, f.base);
  assert.throws(() => validatePlan(makePlan(f.root, f.base), observed), /explicitly classified/);
  validatePlan(f.plan, observed);
  for (const change of [
    p => p.repository = 'wrong/repository', p => p.identity.sourceSha = 'a'.repeat(40), p => p.diffSha256 = 'f'.repeat(64),
    p => p.scope.coverage = [], p => p.scope.coverage[0].checks = ['unit:missing'],
    p => p.scope.coverage[0].rationale = '', p => delete p.scope.excludedBrowserSuites.platform,
    p => p.scope.excludedBrowserSuites.platform = '', p => p.unitTests.push('game/tests/missing.test.mjs'),
    p => p.unitTests.push(p.unitTests[0]), p => p.chromiumExecutable = 'relative-browser',
  ]) { const copy = structuredClone(f.plan); change(copy); assert.throws(() => validatePlan(copy, observed)); }
});

test('full browser regression and map orders require explicit scope; browser tests cannot reuse an old build', t => {
  const f = fixture(t), observed = sourceIdentity(f.root, f.base);
  const full = structuredClone(f.plan); full.browserSuites = [...shardNames]; full.scope.excludedBrowserSuites = {}; full.checks.compile = true; full.checks.build = true;
  assert.throws(() => validatePlan(full, observed), /owner approval/);
  full.scope.fullRegressionApproval = 'Explicit owner approval recorded in the task passport for this full regression.';
  validatePlan(full, observed);
  full.checks.build = false; assert.throws(() => validatePlan(full, observed), /fresh build/);
  const oneOrder = structuredClone(f.plan); oneOrder.browserSuites = ['map-forward']; assert.throws(() => validatePlan(oneOrder, observed), /Both map orders/);
});

test('changed runtime cannot be reclassified as tooling, and changed unit files cannot be excluded', t => {
  const f = fixture(t);
  put(join(f.root, 'game/src/current.ts'), 'export const value = 1;\n');
  appendFileSync(join(f.root, 'game/tests/a.test.mjs'), '// actually changed\n');
  git(f.root, 'add', '.'); git(f.root, 'commit', '-qm', 'Real runtime/test changes');
  const fresh = makePlan(f.root, f.base), observed = sourceIdentity(f.root, f.base);
  Object.assign(fresh, { unitTests: f.plan.unitTests, scope: { ...f.plan.scope, coverage: fresh.changes.map(({ path }) => ({ path, rationale, checks: ['unit:game/tests/a.test.mjs'] })) } });
  assert.throws(() => validatePlan(fresh, observed), /Runtime changes/);
  fresh.scope.type = 'runtime'; assert.throws(() => validatePlan(fresh, observed));
  fresh.unitTests = []; assert.throws(() => validatePlan(fresh, observed), /unselected|Changed test/);
});

test('actual local execution emits source-bound PASS; stale evidence and dist are preserved outside the current report', async t => {
  const f = fixture(t);
  put(join(f.root, 'game/evidence/stale.json'), '{"status":"passed","wrongSource":true}');
  put(join(f.root, 'game/dist/stale.js'), 'old build'); put(join(f.root, 'game/test-build/stale.js'), 'old compilation');
  const result = await runPlan(f);
  assert.equal(result.status, 'PASS'); assert.equal(result.mergeAdmission, 'NOT_EVALUATED'); assert.equal(result.physicalAcceptance, 'NOT RUN');
  assert.deepEqual(result.identity, sourceIdentity(f.root, f.base).identity);
  assert.deepEqual(result.commands.map(command => [command.id, command.status, command.exitCode, command.signal]), [['inputs', 'PASS', 0, null], ['unit-game', 'PASS', 0, null]]);
  assert.equal(result.distDigest, null); assert.equal(result.buildInfo, null);
  assert.ok(existsSync(join(f.out, 'previous/evidence/stale.json'))); assert.ok(existsSync(join(f.out, 'previous/dist/stale.js')));
  assert.equal(result.files['stale.json'], undefined); assert.ok(result.files['inputs.json']);
  assert.equal(existsSync(join(f.root, 'game/dist')), false); assert.equal(existsSync(join(f.root, 'game/test-build')), false);
  assert.equal(verifyResult(f.root, join(f.out, 'result.json')).status, 'PASS');
  await assert.rejects(() => runPlan(f), /new result directory/);
});

test('failing real test cannot become PASS; later commands remain NOT RUN', async t => {
  const f = fixture(t, { rootUnit: "import test from 'node:test'; import assert from 'node:assert/strict'; test('real failure',()=>assert.fail('expected negative fixture'));" });
  f.plan.unitTests.unshift('tests/root.test.mjs'); f.savePlan();
  const result = await runPlan(f); assert.equal(result.status, 'FAIL');
  assert.equal(result.commands.find(command => command.id === 'unit-root').exitCode, 1);
  assert.equal(result.commands.find(command => command.id === 'unit-game').status, 'NOT RUN');
  assert.throws(() => verifyResult(f.root, join(f.out, 'result.json')));
});

test('missing input qualification is BLOCKED and does not execute selected tests', async t => {
  const f = fixture(t, { input: "console.error('unavailable qualified toolchain'); process.exit(23);" });
  const result = await runPlan(f); assert.equal(result.status, 'BLOCKED');
  assert.equal(result.commands[0].exitCode, 23); assert.equal(result.commands[1].status, 'NOT RUN');
});

test('dirty checkout blocks before executing or moving prior output', async t => {
  const f = fixture(t); put(join(f.root, 'game/evidence/prior.json'), '{}'); appendFileSync(join(f.root, 'probe.txt'), 'dirty');
  const result = await runPlan(f); assert.equal(result.status, 'BLOCKED'); assert.deepEqual(result.commands, []);
  assert.ok(existsSync(join(f.root, 'game/evidence/prior.json')));
});

test('a command that changes tracked input is rejected even with exit zero', async t => {
  const f = fixture(t, { unit: "import {appendFileSync} from 'node:fs'; appendFileSync('../probe.txt','changed during execution');" });
  const result = await runPlan(f); assert.equal(result.status, 'FAIL');
  assert.equal(result.commands.at(-1).exitCode, 0); assert.match(result.failure, /dirty/);
});

test('changing the external plan while a test runs invalidates the attempt', async t => {
  const f = fixture(t);
  put(join(f.root, 'game/tests/a.test.mjs'), "import {appendFileSync} from 'node:fs'; appendFileSync(" + JSON.stringify(f.planPath) + ", '\\n');");
  git(f.root, 'add', '.'); git(f.root, 'commit', '-qm', 'Plan mutation negative fixture');
  const current = sourceIdentity(f.root, f.base); for (const key of ['identity', 'changes', 'diffSha256', 'availableUnitTests']) f.plan[key] = current[key];
  f.plan.scope.coverage = current.changes.map(({ path }) => ({ path, rationale, checks: ['unit:game/tests/a.test.mjs'] })); f.savePlan();
  const result = await runPlan(f); assert.equal(result.status, 'FAIL'); assert.match(result.failure, /plan changed/);
});

test('verification rejects changed logs, copied plan bytes and moved source', async t => {
  const f = fixture(t), result = await runPlan(f), reportPath = join(f.out, 'result.json');
  const log = join(f.out, result.commands.at(-1).log.path), original = readFileSync(log); appendFileSync(log, 'tampered');
  assert.throws(() => verifyResult(f.root, reportPath)); writeFileSync(log, original);
  const extraLog = join(f.out, 'logs/preview.log'); writeFileSync(extraLog, 'unexpected preview output');
  assert.throws(() => verifyResult(f.root, reportPath), /unexpected log/); rmSync(extraLog);
  const logKey = result.commands.at(-1).log.path.slice('logs/'.length), altered = structuredClone(result);
  delete altered.logs[logKey]; writeFileSync(reportPath, JSON.stringify(altered));
  assert.throws(() => verifyResult(f.root, reportPath), /unexpected log/); writeFileSync(reportPath, JSON.stringify(result));
  appendFileSync(join(f.out, 'plan.json'), '\n'); assert.throws(() => verifyResult(f.root, reportPath));
  writeFileSync(join(f.out, 'plan.json'), readFileSync(f.planPath));
  git(f.root, 'commit', '--allow-empty', '-qm', 'Move head'); assert.throws(() => verifyResult(f.root, reportPath), /stale/);
});

test('command selection records the reviewed Chromium executable without a hidden fallback', t => {
  const f = fixture(t); f.plan.browserSuites = ['foundation', 'platform']; f.plan.chromiumExecutable = '/qualified/chrome';
  const probe = plannedCommands(f.plan).find(command => command.id === 'browser-prerequisites');
  assert.ok(probe.command.at(-1).includes('/qualified/chrome')); assert.ok(probe.command.at(-1).includes('webkit'));
});

test('qualification unit checks cannot reuse stale compiled fixture code', async t => {
  const f = fixture(t);
  appendFileSync(join(f.root, '.gitignore'), 'qualify/test-build/\n');
  put(join(f.root, 'qualify/package.json'), '{"type":"module"}');
  put(join(f.root, 'qualify/tests/q.test.mjs'), "import {value} from '../test-build/value.js'; import assert from 'node:assert/strict'; assert.equal(value,1);\n");
  git(f.root, 'add', '.'); git(f.root, 'commit', '-qm', 'Selected qualification unit');
  put(join(f.root, 'qualify/test-build/value.js'), 'export const value = 1;\n');
  const observed = sourceIdentity(f.root, f.base); for (const key of ['identity', 'changes', 'diffSha256', 'availableUnitTests']) f.plan[key] = observed[key];
  f.plan.unitTests.push('qualify/tests/q.test.mjs'); f.plan.scope.coverage = observed.changes.map(({ path }) => ({ path, rationale, checks: ['unit:qualify/tests/q.test.mjs'] })); f.savePlan();
  const result = await runPlan(f); assert.equal(result.status, 'FAIL');
  assert.ok(existsSync(join(f.out, 'previous/qualify-test-build/value.js')));
  assert.equal(existsSync(join(f.root, 'qualify/test-build')), false);
  f.plan.checks.compile = true;
  assert.ok(plannedCommands(f.plan).some(command => command.id === 'compile-qualify' && command.cwd === 'qualify'));
});

test('PWA and HTML entry changes need runtime scope; build-only changes still require normal-build and unit evidence', t => {
  const f = fixture(t);
  for (const path of ['game/index.html', 'game/creatures.html', 'game/pwa.config.mjs', 'game/package-lock.json']) {
    const observed = sourceIdentity(f.root, f.base), plan = structuredClone(f.plan);
    observed.changes.push({ status: 'M', path }); plan.changes = observed.changes;
    plan.scope.coverage.push({ path, rationale, checks: ['unit:game/tests/a.test.mjs'] });
    assert.throws(() => validatePlan(plan, observed), /Runtime changes/);
  }
  const observed = sourceIdentity(f.root, f.base), plan = structuredClone(f.plan), path = 'game/vite.config.mjs';
  observed.changes.push({ status: 'M', path }); plan.changes = observed.changes;
  plan.scope.coverage.push({ path, rationale, checks: ['unit:game/tests/a.test.mjs'] });
  assert.throws(() => validatePlan(plan, observed), /normal build/);
  plan.checks.build = true; assert.throws(() => validatePlan(plan, observed), /normal-build equivalence/);
  plan.scope.coverage.at(-1).checks.push('build');
  assert.throws(() => validatePlan(plan, observed), /Architecture fixtures/);
  const guard = 'game/tests/chapter-architecture.test.mjs';
  observed.availableUnitTests.push(guard); plan.availableUnitTests = observed.availableUnitTests;
  plan.unitTests.push(guard);
  assert.throws(() => validatePlan(plan, observed), /fresh checked sources/);
  plan.checks.compile = plan.checks.typecheck = true;
  validatePlan(plan, observed);
  assert.deepEqual(plannedCommands(plan).filter(c => c.id === 'architecture').map(c=>c.command), [[process.execPath,'scripts/architecture.mjs']]);
});

test('PWA variants require real scoped Codex GAME/QUALIFY context; ordinary release and fake Actions IDs do not authorize them', () => {
  const source = { sourceSha: 'a'.repeat(40), sourceTree: 'b'.repeat(40), baseSha: 'c'.repeat(40), baseTree: 'd'.repeat(40) };
  for (const prefix of ['GAME', 'QUALIFY']) {
    const env = { CODEX_CHECK_SESSION: '12345678-1234-1234-1234-123456789abc', CODEX_CHECK_PLAN_SHA256: 'e'.repeat(64),
      [prefix + '_BUILD_CONTEXT']: 'codex-check', [prefix + '_SOURCE_SHA']: source.sourceSha, [prefix + '_TEST_TARGET_SHA']: source.sourceSha,
      [prefix + '_BASE_SHA']: source.baseSha, [prefix + '_BASE_TREE']: source.baseTree, [prefix + '_SW_TEST_REVISION']: 'candidate-b' };
    assertCodexTestContext(env, source, prefix);
    for (const mutate of [
      e => e[prefix + '_BUILD_CONTEXT'] = 'pages-build', e => delete e.CODEX_CHECK_SESSION,
      e => delete e.CODEX_CHECK_PLAN_SHA256, e => e[prefix + '_SOURCE_SHA'] = source.baseSha,
      e => e[prefix + '_TEST_TARGET_SHA'] = source.baseSha, e => delete e[prefix + '_BASE_SHA'],
      e => e[prefix + '_BASE_TREE'] = source.sourceTree, e => e[prefix + '_SW_TEST_REVISION'] = 'production',
      e => e.GITHUB_ACTIONS = 'true', e => e.GITHUB_RUN_ID = '12345', e => e.GITHUB_RUN_ATTEMPT = '1',
    ]) { const copy = { ...env }; mutate(copy); assert.throws(() => assertCodexTestContext(copy, source, prefix)); }
    assert.throws(() => assertCodexTestContext(env, { ...source, sourceTree: null }, prefix));
  }
});
