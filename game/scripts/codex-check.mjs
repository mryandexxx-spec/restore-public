// Explicit, source-bound checks in Codex. No Actions IDs and no automatic full run.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { shards, shardNames, validateCommonReport, validateMapReports } from './ci-shards.mjs';
import { hashFile, inventory, inventoryDigest } from './ci-evidence.mjs';
import { validatePwaReport, validateRequiredKitSwap } from '../tests/ci-browser-proof.mjs';

const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const repository = 'mryandexxx-spec/restore-public';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
const reason = (value, label) => assert.ok(typeof value === 'string' && value.trim().length >= 20, 'Explain ' + label);
const inside = (parent, child) => { const rel = relative(parent, child); return rel === '' || (!rel.startsWith('../') && rel !== '..' && !isAbsolute(rel)); };
const sha = value => assert.match(value ?? '', /^[a-f0-9]{40}$/);
const unique = (values, label) => { assert.ok(Array.isArray(values), label); assert.equal(new Set(values).size, values.length, 'Duplicate ' + label); };

export function sourceIdentity(root, baseSha) {
  sha(baseSha);
  assert.equal(git(root, 'cat-file', '-t', baseSha), 'commit', 'Base must be an actual commit');
  const identity = { sourceSha: git(root, 'rev-parse', 'HEAD'), sourceTree: git(root, 'rev-parse', 'HEAD^{tree}'), baseSha, baseTree: git(root, 'rev-parse', baseSha + '^{tree}') };
  for (const value of Object.values(identity)) sha(value);
  const raw = execFileSync('git', ['diff', '--name-status', '--no-renames', '-z', baseSha, identity.sourceSha, '--'], { cwd: root, encoding: 'utf8' });
  const fields = raw.split('\0'); assert.equal(fields.pop(), ''); assert.equal(fields.length % 2, 0);
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) { assert.match(fields[i], /^[ADMTUXB]$/); changes.push({ status: fields[i], path: fields[i + 1] }); }
  const tracked = execFileSync('git', ['ls-tree', '-r', '--name-only', '-z', identity.sourceSha], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const availableUnitTests = tracked.filter(path => /^(?:game\/tests\/|qualify\/tests\/|tests\/|scripts\/).*\.test\.mjs$/.test(path)).sort();
  return { identity, changes, diffSha256: hash(raw), availableUnitTests };
}

function clean(root, expected) {
  assert.equal(git(root, 'status', '--porcelain', '--untracked-files=all'), '', 'Checkout is dirty; commit the candidate before checking it');
  assert.deepEqual(sourceIdentity(root, expected.identity.baseSha), expected, 'Source, base or test inventory changed during the check');
}

export function makePlan(root, baseSha) {
  const observed = sourceIdentity(root, baseSha); clean(root, observed);
  return {
    schema: 1, kind: 'restore-codex-check-plan', repository, ...observed,
    checks: { install: false, typecheck: false, compile: false, build: false }, unitTests: [], browserSuites: [], chromiumExecutable: process.env.RESTORE_RESOURCE_BROWSER_PATH || null,
    scope: { type: 'unreviewed', rationale: '', dependencyPreparation: '', otherUnitTests: '',
      coverage: observed.changes.map(({ path }) => ({ path, rationale: '', checks: [] })),
      excludedBrowserSuites: Object.fromEntries(shardNames.map(name => [name, ''])), fullRegressionApproval: null },
    note: 'NOT RUN. Fill scope and exact selections. Technical results never authorize merge; independent review is separate.'
  };
}

export function validatePlan(plan, observed) {
  assert.equal(plan.schema, 1); assert.equal(plan.kind, 'restore-codex-check-plan');
  assert.equal(plan.repository, repository, 'Plan belongs to a different repository');
  for (const key of ['identity', 'changes', 'diffSha256', 'availableUnitTests']) assert.deepEqual(plan[key], observed[key], 'Plan has stale ' + key);
  assert.deepEqual(Object.keys(plan.checks).sort(), ['build', 'compile', 'install', 'typecheck']);
  for (const value of Object.values(plan.checks)) assert.equal(typeof value, 'boolean');
  unique(plan.unitTests, 'unit tests'); unique(plan.browserSuites, 'browser suites');
  assert.ok(plan.chromiumExecutable === null || (typeof plan.chromiumExecutable === 'string' && isAbsolute(plan.chromiumExecutable)), 'Chromium override must be an absolute reviewed executable path');
  for (const path of plan.unitTests) assert.ok(observed.availableUnitTests.includes(path), 'Unknown or untracked test ' + path);
  for (const name of plan.browserSuites) assert.ok(shardNames.includes(name), 'Unknown browser suite ' + name);
  assert.deepEqual(plan.browserSuites, shardNames.filter(name => plan.browserSuites.includes(name)), 'Use canonical browser-suite order');
  assert.equal(plan.browserSuites.includes('map-forward'), plan.browserSuites.includes('map-reverse'), 'Both map orders are jointly owned');
  assert.ok(['docs', 'tooling', 'runtime'].includes(plan.scope.type), 'Scope must be explicitly classified');
  reason(plan.scope.rationale, 'scope'); reason(plan.scope.dependencyPreparation, 'dependency preparation'); reason(plan.scope.otherUnitTests, 'unselected unit tests');
  const excluded = shardNames.filter(name => !plan.browserSuites.includes(name));
  assert.deepEqual(Object.keys(plan.scope.excludedBrowserSuites).sort(), [...excluded].sort(), 'Explain every excluded browser suite and no selected suite');
  for (const name of excluded) reason(plan.scope.excludedBrowserSuites[name], 'exclusion of ' + name);
  const selectedIds = ['inputs', 'inspection', ...Object.entries(plan.checks).filter(([, selected]) => selected).map(([id]) => id), ...plan.unitTests.map(path => 'unit:' + path), ...plan.browserSuites.map(name => 'browser:' + name)];
  assert.deepEqual(plan.scope.coverage.map(item => item.path), observed.changes.map(item => item.path), 'Scope must cover the exact changed paths in order');
  for (const item of plan.scope.coverage) {
    reason(item.rationale, 'coverage of ' + item.path); unique(item.checks, 'coverage checks');
    assert.ok(item.checks.length > 0, 'Missing coverage for ' + item.path);
    for (const id of item.checks) assert.ok(selectedIds.includes(id), 'Coverage names an unselected check ' + id);
  }
  for (const change of observed.changes) if (change.status !== 'D' && observed.availableUnitTests.includes(change.path)) assert.ok(plan.unitTests.includes(change.path), 'Changed test must run: ' + change.path);
  const runtimeChanged = observed.changes.some(({ path }) => (/^game\/(?:src\/|public\/)/.test(path) && !path.endsWith('.md')) || /^game\/(?:(?:index|creatures)\.html|pwa\.config\.mjs|package-lock\.json)$/.test(path));
  if (runtimeChanged) assert.equal(plan.scope.type, 'runtime', 'Runtime changes cannot be classified as tooling/docs');
  const sensitiveBuildPaths = observed.changes.filter(({ path }) => /^game\/(?:package\.json|vite\.config\.mjs|scripts\/(?:build-info|build-contract|assets|notices|resource-budget)\.mjs)$/.test(path));
  if (sensitiveBuildPaths.length && plan.scope.type !== 'runtime') {
    assert.equal(plan.scope.type, 'tooling', 'Build changes require tooling or runtime scope');
    assert.equal(plan.checks.build, true, 'Tooling changes to build/package inputs need a normal build');
    assert.ok(plan.unitTests.length > 0, 'Build changes need affected unit tests');
    for (const { path } of sensitiveBuildPaths) {
      const coverage = plan.scope.coverage.find(item => item.path === path);
      assert.ok(coverage.checks.includes('build') && coverage.checks.some(id => id.startsWith('unit:')), 'Explain normal-build equivalence and affected unit coverage for ' + path);
    }
  }
  if (plan.scope.type === 'runtime' || observed.changes.some(({path}) =>
      /^game\/(?:tsconfig(?:\.test)?\.json|vite\.config\.mjs|package\.json|scripts\/(?:architecture|codex-check)\.mjs|tests\/chapter-architecture\.test\.mjs)$/.test(path))) {
    assert.ok(plan.unitTests.includes('game/tests/chapter-architecture.test.mjs'), 'Architecture fixtures required');
    assert.ok(plan.checks.typecheck && plan.checks.compile, 'Architecture needs fresh checked sources');
  }
  if (plan.scope.type === 'runtime') {
    assert.equal(plan.checks.typecheck, true); assert.equal(plan.checks.build, true);
    assert.ok(plan.unitTests.length > 0, 'Runtime needs affected unit checks');
    assert.ok(plan.browserSuites.includes('foundation'), 'Runtime needs the existing mandatory native common smoke');
  }
  if (plan.browserSuites.length) { assert.equal(plan.checks.build, true, 'Browser checks need a fresh build'); assert.equal(plan.checks.compile, true, 'Browser checks need fresh compiled test sources'); }
  if (plan.browserSuites.length === shardNames.length) reason(plan.scope.fullRegressionApproval, 'explicit owner approval for full browser regression');
  assert.ok(plan.scope.type === 'docs' || plan.unitTests.length || plan.browserSuites.length, 'An implementation needs executed tests');
  return plan;
}

export function plannedCommands(plan) {
  const commands = [{ id: 'inputs', command: [process.execPath, 'scripts/verify-inputs.mjs'], cwd: 'game', timeoutMs: 60000 }];
  if (plan.checks.install) commands.push({ id: 'install', command: ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], cwd: 'game', timeoutMs: 300000 });
  for (const id of ['typecheck', 'compile']) if (plan.checks[id]) commands.push({ id, command: id === 'typecheck' ? ['npm', 'run', 'typecheck'] : ['npm', 'exec', '--', 'tsc', '-p', 'tsconfig.test.json'], cwd: 'game', timeoutMs: 120000 });
  if (plan.checks.compile && plan.unitTests.some(path => path.startsWith('qualify/'))) commands.push({ id: 'compile-qualify', command: ['npm', 'exec', '--', 'tsc', '-p', 'tsconfig.test.json'], cwd: 'qualify', timeoutMs: 120000 });
  if (plan.unitTests.includes('game/tests/chapter-architecture.test.mjs'))
    commands.push({ id: 'architecture', command: [process.execPath, 'scripts/architecture.mjs'], cwd: 'game', timeoutMs: 60000 });
  for (const cwd of ['.', 'game', 'qualify']) {
    const files = plan.unitTests.filter(path => path.startsWith('game/') ? cwd === 'game' : path.startsWith('qualify/') ? cwd === 'qualify' : cwd === '.').map(path => cwd === '.' ? path : path.slice(cwd.length + 1));
    if (files.length) commands.push({ id: 'unit-' + (cwd === '.' ? 'root' : cwd), command: [process.execPath, '--test', ...files], cwd, timeoutMs: 180000 });
  }
  if (plan.checks.build) commands.push({ id: 'build', command: ['npm', 'run', 'build'], cwd: 'game', timeoutMs: 180000 });
  if (plan.browserSuites.length) {
    const engines = [...new Set(plan.browserSuites.flatMap(name => shards[name].browser === 'both' ? ['webkit', 'chromium'] : [shards[name].browser]))];
    const probe = 'import {webkit,chromium} from "playwright";for(const name of ' + JSON.stringify(engines) + '){const options={headless:true};if(name==="chromium"&&' + JSON.stringify(plan.chromiumExecutable) + ')options.executablePath=' + JSON.stringify(plan.chromiumExecutable) + ';const b=await(name==="webkit"?webkit:chromium).launch(options);try{console.log(JSON.stringify({engine:name,version:b.version(),executable:options.executablePath||"playwright-default"}))}finally{await b.close()}}';
    commands.push({ id: 'browser-prerequisites', command: [process.execPath, '--input-type=module', '-e', probe], cwd: 'game', timeoutMs: 90000 });
  }
  for (const suite of plan.browserSuites) for (const script of (suite === 'resource-ui' ? [...shards[suite].scripts, 'chapter-ui-smoke.mjs'] : shards[suite].scripts)) commands.push({ id: 'browser-' + suite + '-' + script.replace('.mjs', ''), command: [process.execPath, 'tests/' + script], cwd: 'game', suite, timeoutMs: 900000 });
  return commands;
}

function runCommand(spec, root, env, out, number) {
  const log = 'logs/' + String(number).padStart(2, '0') + '-' + spec.id + '.log';
  const fd = openSync(join(out, log), 'wx'); const start = Date.now(); let child;
  try {
    child = spawnSync(spec.command[0], spec.command.slice(1), { cwd: resolve(root, spec.cwd), env, stdio: ['ignore', fd, fd], timeout: spec.timeoutMs, killSignal: 'SIGKILL', detached: process.platform !== 'win32' });
    // A timed-out Node/npm parent must not leave a browser or server running.
    if (child.pid && process.platform !== 'win32') try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
  finally { closeSync(fd); }
  return { ...spec, status: child.error || child.status !== 0 || child.signal ? (spec.id === 'inputs' || spec.id === 'browser-prerequisites' ? 'BLOCKED' : 'FAIL') : 'PASS', exitCode: child.status, signal: child.signal,
    elapsedMs: Date.now() - start, log: { path: log, ...hashFile(join(out, log)) }, error: child.error ? String(child.error.message) : null };
}

function assertBuild(root, identity, sessionId) {
  const info = read(join(root, 'game/dist/build-info.json'));
  for (const [key, value] of Object.entries(identity)) assert.equal(info[key], value, 'Build identity differs: ' + key);
  assert.equal(info.testTargetSha, identity.sourceSha); assert.equal(info.testTargetTree, identity.sourceTree);
  assert.equal(info.pwaBuildId, identity.sourceSha); assert.equal(info.pwaTestRevision, null);
  assert.equal(info.context, 'codex-check'); assert.equal(info.codexSessionId, sessionId);
  assert.equal(info.runId, null); assert.equal(info.runAttempt, null);
  assert.deepEqual(read(join(root, 'game/evidence/provenance.json')), info);
  return info;
}

async function preview(root, env, out) {
  const fd = openSync(join(out, 'logs/preview.log'), 'wx');
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { cwd: join(root, 'game'), env, stdio: ['ignore', fd, fd] }); closeSync(fd);
  let launchError; child.on('error', error => { launchError = error; });
  try {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (launchError) throw launchError; assert.equal(child.exitCode, null, 'Preview exited');
      try {
        const response = await fetch(env.GAME_BASE_URL + 'build-info.json', { signal: AbortSignal.timeout(800) });
        if (response.ok && JSON.stringify(await response.json()) === JSON.stringify(read(join(root, 'game/dist/build-info.json')))) { await new Promise(resolveWait => setTimeout(resolveWait, 100)); assert.equal(child.exitCode, null, 'Preview exited after readiness request'); return child; }
      } catch {}
      await new Promise(resolveWait => setTimeout(resolveWait, 100));
    }
    throw Error('Exact-source preview did not start; check for an occupied port');
  } catch (error) { child.kill(); throw error; }
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise(resolveStop => { const timer = setTimeout(() => child.kill('SIGKILL'), 1500); child.once('close', () => { clearTimeout(timer); resolveStop(); }); child.kill(); });
}

function checkReports(root, plan) {
  const evidence = join(root, 'game/evidence'), identity = { ...plan.identity, runId: null, runAttempt: null };
  const requiredMedia = { foundation: ['common-boot.jpg', 'common-victory.jpg', 'common-reopen.jpg'],
    'foundation-full': ['game-motion-guardian-landscape.webm', 'game-motion-guardian-variant-portrait.webm'],
    direct: ['direct-combat-motion.webm'], factory: ['projectile-after.webm', 'cf2-melee.webm'], creature: ['creature-motion-landscape.webm', 'creature-motion-portrait.webm'] };
  for (const suite of plan.browserSuites) {
    for (const file of requiredMedia[suite] || []) assert.ok(hashFile(join(evidence, file)).bytes > 0, 'Missing current native media ' + file);
    const reports = suite === 'foundation' ? ['common-smoke.json'] : shards[suite].reports;
    for (const report of reports) {
      assert.ok(lstatSync(join(evidence, report)).size > 0, 'Missing current report ' + report);
      const data = read(join(evidence, report));
      if (data.status !== undefined) assert.equal(data.status, 'passed', 'Unsuccessful report ' + report);
      if (data.outcome !== undefined) assert.equal(data.outcome, 'passed', 'Unsuccessful report ' + report);
      if (data.passed !== undefined) assert.equal(data.passed, true, 'Unsuccessful report ' + report);
      if (data.source) for (const [key, value] of Object.entries(identity)) assert.equal(data.source[key], value, 'Wrong report identity ' + report + '/' + key);
    }
  }
  if (plan.browserSuites.includes('foundation')) validateCommonReport(read(join(evidence, 'common-smoke.json')), identity);
  if (plan.browserSuites.includes('platform')) validatePwaReport(read(join(evidence, 'pwa-smoke.json')), identity);
  if (plan.browserSuites.includes('map-forward')) {
    const forward = read(join(evidence, 'q11-graybox-s3-s4.json'));
    validateMapReports(forward, read(join(evidence, 'q11-graybox-s4-s3.json')), identity); validateRequiredKitSwap(forward, identity);
  }
}

export async function runPlan({ root = scriptRoot, planPath, out }) {
  root = resolve(root); out = resolve(out); planPath = resolve(planPath);
  assert.ok(!inside(root, out), 'Result directory must be outside the checkout');
  assert.ok(!existsSync(out), 'Use a new result directory for every attempt');
  mkdirSync(out, { recursive: true }); mkdirSync(join(out, 'logs'));
  const started = Date.now(), result = { schema: 1, kind: 'restore-codex-check', repository, status: 'BLOCKED', sessionId: randomUUID(), identity: null, planSha256: null, changes: [], commands: [], distDigest: null, buildInfo: null, files: {}, logs: {}, evidenceDirectory: 'evidence', mergeAdmission: 'NOT_EVALUATED', physicalAcceptance: 'NOT RUN', startedAt: new Date().toISOString(), environment: { node: process.versions.node, platform: process.platform, arch: process.arch } };
  let plan, observed, planBytes, lock, lockFd, server, activeCheck = false, outputsPrepared = false, previewBlocked = false;
  try {
    assert.notEqual(process.env.GITHUB_ACTIONS, 'true', 'Run this executor in Codex, outside GitHub Actions');
    assert.ok(!process.env.GITHUB_RUN_ID && !process.env.GITHUB_RUN_ATTEMPT, 'Do not manufacture or reuse GitHub run IDs');
    planBytes = readFileSync(planPath); plan = JSON.parse(planBytes); result.planSha256 = hash(planBytes); copyFileSync(planPath, join(out, 'plan.json'));
    observed = sourceIdentity(root, plan.identity.baseSha); validatePlan(plan, observed); clean(root, observed);
    result.identity = observed.identity; result.changes = observed.changes;
    result.commands = plannedCommands(plan).map(spec => ({ ...spec, status: 'NOT RUN', exitCode: null, signal: null, elapsedMs: 0, log: null }));
    lock = resolve(root, git(root, 'rev-parse', '--git-path', 'codex-check.lock')); lockFd = openSync(lock, 'wx');
    writeFileSync(lockFd, JSON.stringify({ sessionId: result.sessionId, pid: process.pid, out }) + '\n');
    // Preserve previous generated work, but never let it satisfy this attempt.
    for (const name of ['evidence', 'dist', 'test-build']) {
      const path = join(root, 'game', name);
      if (existsSync(path)) { assert.ok(lstatSync(path).isDirectory() && !lstatSync(path).isSymbolicLink(), 'Generated output must be a regular directory'); mkdirSync(join(out, 'previous'), { recursive: true }); renameSync(path, join(out, 'previous', name)); }
    }
    if (plan.unitTests.some(path => path.startsWith('qualify/')) && existsSync(join(root, 'qualify/test-build'))) {
      assert.ok(lstatSync(join(root, 'qualify/test-build')).isDirectory() && !lstatSync(join(root, 'qualify/test-build')).isSymbolicLink());
      mkdirSync(join(out, 'previous'), { recursive: true }); renameSync(join(root, 'qualify/test-build'), join(out, 'previous/qualify-test-build'));
    }
    mkdirSync(join(root, 'game/evidence')); outputsPrepared = true;
    const env = { ...process.env };
    // node --test children must not inherit the parent's internal test-worker
    // context: Node otherwise skips recursive discovery with an exit-zero warning.
    for (const key of Object.keys(env)) if (/^(?:GITHUB_|GAME_|CODEX_CHECK_|CI_ROUTE_|NODE_TEST_|RESTORE_GRAYBOX_ORDER$)/.test(key)) delete env[key];
    Object.assign(env, { GAME_SOURCE_SHA: observed.identity.sourceSha, GAME_TEST_TARGET_SHA: observed.identity.sourceSha, GAME_BASE_SHA: observed.identity.baseSha, GAME_BASE_TREE: observed.identity.baseTree,
      GAME_BUILD_CONTEXT: 'codex-check', GAME_BUILD_MODE: 'demo', CODEX_CHECK_SESSION: result.sessionId, CODEX_CHECK_PLAN_SHA256: result.planSha256,
      GAME_BASE_URL: 'http://127.0.0.1:4173/restore-public/game/', LIBGL_ALWAYS_SOFTWARE: '1' });
    env.RESTORE_HUB_WEBKIT = '1';
    delete env.RESTORE_UI_EVIDENCE;
    result.environment.chromiumBackend = env.RESTORE_MESA_GL === '1' ? { name: 'mesa', driver: env.VK_DRIVER_FILES } : { name: 'default' };
    if (plan.chromiumExecutable) env.RESTORE_RESOURCE_BROWSER_PATH = plan.chromiumExecutable; else delete env.RESTORE_RESOURCE_BROWSER_PATH;
    result.environment.browserExecutables = { chromium: plan.chromiumExecutable || 'playwright-default', webkit: 'playwright-default' };
    for (let i = 0; i < result.commands.length; i++) {
      const spec = result.commands[i]; clean(root, observed); assert.equal(hash(readFileSync(planPath)), result.planSha256, 'Input plan changed during execution');
      if (spec.suite && spec.suite !== 'platform' && !server) try { server = await preview(root, env, out); } catch (error) { previewBlocked = true; throw error; }
      if (spec.suite === 'platform' && server) { await stop(server); server = null; }
      console.log('Codex check: ' + spec.id); activeCheck = true;
      const actual = runCommand(spec, root, { ...env, RESTORE_GRAYBOX_ORDER: spec.suite ? shards[spec.suite].order || '' : '' }, out, i + 1);
      result.commands[i] = actual;
      if (actual.status !== 'PASS') { result.status = actual.status; throw Error('Check ' + spec.id + ' ' + actual.status + '; see ' + actual.log.path); }
      if (spec.id === 'build') { result.buildInfo = assertBuild(root, observed.identity, result.sessionId); result.distDigest = inventoryDigest(inventory(join(root, 'game/dist'))); }
    }
    await stop(server); server = null;
    clean(root, observed); assert.equal(hash(readFileSync(planPath)), result.planSha256, 'Input plan changed during execution');
    assert.equal(hash(readFileSync(join(out, 'plan.json'))), result.planSha256, 'Saved plan changed');
    if (plan.checks.build) { assert.deepEqual(assertBuild(root, observed.identity, result.sessionId), result.buildInfo); assert.equal(inventoryDigest(inventory(join(root, 'game/dist'))), result.distDigest, 'Test modified the canonical build'); }
    checkReports(root, plan); result.status = 'PASS';
  } catch (error) { result.status = previewBlocked || result.commands.some(item => item.status === 'BLOCKED') ? 'BLOCKED' : activeCheck ? 'FAIL' : 'BLOCKED'; result.failure = String(error.stack || error); }
  finally {
    await stop(server);
    try { if (outputsPrepared) { cpSync(join(root, 'game/evidence'), join(out, 'evidence'), { recursive: true, errorOnExist: true, force: false }); result.files = inventory(join(out, 'evidence')); } }
    catch (error) { result.status = 'FAIL'; result.evidenceFailure = String(error.stack || error); }
    try { result.logs = inventory(join(out, 'logs')); }
    catch (error) { result.status = 'FAIL'; result.logFailure = String(error.stack || error); }
    if (lockFd !== undefined) { closeSync(lockFd); unlinkSync(lock); }
    result.elapsedMs = Date.now() - started; result.finishedAt = new Date().toISOString(); write(join(out, 'result.json'), result);
  }
  console.log(result.status + ': ' + join(out, 'result.json')); return result;
}

export function verifyResult(root, reportPath) {
  const out = dirname(resolve(reportPath)), result = read(reportPath), planBytes = readFileSync(join(out, 'plan.json')), plan = JSON.parse(planBytes);
  assert.equal(result.schema, 1); assert.equal(result.kind, 'restore-codex-check'); assert.equal(result.status, 'PASS'); assert.equal(result.mergeAdmission, 'NOT_EVALUATED');
  assert.equal(result.repository, repository); assert.equal(result.repository, plan.repository);
  assert.equal(hash(planBytes), result.planSha256); const observed = sourceIdentity(root, plan.identity.baseSha); validatePlan(plan, observed); clean(root, observed);
  assert.deepEqual(result.identity, observed.identity); assert.deepEqual(result.changes, observed.changes);
  const expected = plannedCommands(plan); assert.equal(result.commands.length, expected.length);
  result.commands.forEach((command, i) => {
    for (const key of Object.keys(expected[i])) assert.deepEqual(command[key], expected[i][key], 'Command differs: ' + key);
    assert.equal(command.status, 'PASS'); assert.equal(command.exitCode, 0); assert.equal(command.signal, null);
    assert.match(command.log.path, /^logs\/[0-9]+-[a-zA-Z0-9-]+\.log$/); assert.deepEqual(hashFile(join(out, command.log.path)), { bytes: command.log.bytes, sha256: command.log.sha256 });
  });
  assert.equal(result.evidenceDirectory, 'evidence'); assert.deepEqual(inventory(join(out, 'evidence')), result.files);
  assert.deepEqual(inventory(join(out, 'logs')), result.logs, 'Missing, changed or unexpected log, including preview');
  if (plan.checks.build) { assert.deepEqual(assertBuild(root, result.identity, result.sessionId), result.buildInfo); assert.equal(inventoryDigest(inventory(join(root, 'game/dist'))), result.distDigest); }
  else { assert.equal(result.distDigest, null); assert.equal(result.buildInfo, null); }
  return result;
}

async function main() {
  const [command, ...args] = process.argv.slice(2), options = {};
  assert.equal(args.length % 2, 0, 'Options must be --name value');
  for (let i = 0; i < args.length; i += 2) { assert.match(args[i], /^--[a-z]+$/); assert.ok(!Object.hasOwn(options, args[i].slice(2)), 'Duplicate option'); options[args[i].slice(2)] = args[i + 1]; }
  if (command === 'plan') { assert.deepEqual(Object.keys(options).sort(), ['base', 'out']); assert.ok(!existsSync(options.out), 'Plan output already exists'); write(options.out, makePlan(scriptRoot, options.base)); console.log('NOT RUN: fill and review ' + options.out); }
  else if (command === 'run') { assert.deepEqual(Object.keys(options).sort(), ['out', 'plan']); const result = await runPlan({ planPath: options.plan, out: options.out }); if (result.status !== 'PASS') process.exitCode = 1; }
  else if (command === 'verify') { assert.deepEqual(Object.keys(options), ['report']); const result = verifyResult(scriptRoot, options.report); console.log('Technical PASS verified for ' + result.identity.sourceSha + '; merge admission NOT_EVALUATED'); }
  else throw Error('Use plan --base <full-sha> --out <new-plan.json>, run --plan <plan.json> --out <new-directory>, or verify --report <result.json>');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
