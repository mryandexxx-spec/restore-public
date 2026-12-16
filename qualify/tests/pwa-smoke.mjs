import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { assertCodexTestContext } from '../../game/scripts/codex-test-context.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = join(packageRoot, 'evidence');
const production = join(packageRoot, 'dist');
const basePath = '/restore-public/qualify/';
const expected = JSON.parse(readFileSync(join(packageRoot, 'public/build-info.json'), 'utf8'));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const temporary = mkdtempSync(join(tmpdir(), 'restore-pwa-update-'));
const candidate = join(temporary, 'candidate-b');
const candidateId = expected.sourceSha + ':candidate-b';
mkdirSync(evidenceRoot, { recursive: true });
const startedAt = Date.now();
const deadline = startedAt + 240000;
const evidence = {
  schema: 1, kind: 'real-Chromium-service-worker-platform-smoke', source: expected,
  checks: [], requests: [], failedRequests: [], consoleErrors: [], pageErrors: [], serverRequests: [],
  limits: {
    budgetMs: 240000,
    releaseFixture: 'Production dist A and a second Vite build of the exact same source with Codex-check-only candidate-b release identity. This is a controlled update fixture, not a second production release or cross-schema compatibility proof.',
    offline: 'A new document in the same browser context with the network disabled; not iOS installed standalone or an operating-system restart.',
    concurrency: 'An actual second in-scope document deliberately does not implement the update handshake.',
    performance: 'Software-rendered headless Chromium; no device FPS, temperature, battery, or memory claim.',
    payments: 'Only the fixture mock port is exercised; no real commerce.',
  },
};
let browser, context, page, server, origin, release = 'a', currentStage = 'build-second-release', lastSnapshot;
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
function checkBudget() { assert.ok(Date.now() < deadline, 'Platform smoke exceeded its budget at ' + currentStage); }
function treeHashes(root) {
  const values = {};
  function visit(path) {
    for (const name of readdirSync(path).sort()) {
      const file = join(path, name);
      if (statSync(file).isDirectory()) visit(file);
      else values[relative(root, file).split(sep).join('/')] = sha256(readFileSync(file));
    }
  }
  visit(root);
  return values;
}
const originalHashes = treeHashes(production);
function actualErrors() {
  return {
    consoleErrors: evidence.consoleErrors.filter(error => !error.url?.endsWith('/restore-public/uncached-probe.txt')),
    requestFailures: evidence.failedRequests.filter(error => !error.url.endsWith('/restore-public/uncached-probe.txt')),
  };
}
async function bounded(promise, ms, description) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(description + ' timed out')), ms);
    })]);
  } finally { clearTimeout(timer); }
}
async function snap(target = page) {
  checkBudget();
  const value = await bounded(target.evaluate(() => window.restoreFixture?.snapshot()), 5000, 'Read-only platform snapshot');
  assert.ok(value, 'Read-only fixture snapshot is unavailable');
  assert.equal(value.failed, false, 'Fixture entered fatal state');
  assert.equal(value.errors, 0, 'Fixture reported a runtime error');
  if (value.renderer) assert.equal(value.renderer.contextLost, false);
  lastSnapshot = value;
  return value;
}
async function waitState(description, predicate, timeout = 10000, allowNavigation = false) {
  const end = Math.min(deadline, Date.now() + timeout);
  do {
    try {
      const value = await snap();
      if (predicate(value)) return value;
    } catch (error) {
      if (!allowNavigation || !/Execution context was destroyed|Cannot find context|has been closed|snapshot is unavailable/i.test(error.message)) throw error;
    }
    await delay(80);
  } while (Date.now() < end);
  throw new Error(description + ' timed out; last=' + JSON.stringify({
    phase: lastSnapshot?.phase, modal: lastSnapshot?.modal,
    storage: lastSnapshot?.storage, pwa: lastSnapshot?.pwa,
  }));
}
async function stage(name, action) {
  currentStage = name;
  checkBudget();
  const start = Date.now();
  await action();
  evidence.checks.push({ name, outcome: 'passed', elapsedMs: Date.now() - start });
  console.log('PASS ' + name);
}
async function click(id) { await page.locator(id).click({ timeout: 5000 }); }
const committed = value => value.storage?.status === 'ready' && !value.storage.busy;
async function world() {
  return waitState('committed world', value => value.phase === 'world' && value.modal === '' && committed(value) && value.renderer?.ready);
}
async function startDocument() {
  await waitState('ready document', value => value.ready && !value.started && committed(value), 20000, true);
  await click('#start');
  return world();
}
async function storagePanel() {
  await click('#options');
  await click('#storage-open');
  await waitState('storage panel', value => value.modal !== '' && !value.storage.busy);
}
async function goTo(target) {
  const until = Math.min(deadline, Date.now() + 12000);
  const box = await page.locator('#joystick').boundingBox();
  assert.ok(box);
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  try {
    do {
      const value = await snap(), dx = target.x - value.player.x, dy = target.y - value.player.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 8) return value;
      const sx = 0.72 * (dx - dy), sy = 0.36 * (dx + dy), length = Math.hypot(sx, sy);
      const strength = Math.min(1, distance / 32);
      await page.mouse.move(center.x + sx / length * box.width * 0.4 * strength, center.y + sy / length * box.width * 0.4 * strength);
      await delay(80);
    } while (Date.now() < until);
    throw new Error('Actual joystick did not reach ' + JSON.stringify(target));
  } finally { await page.mouse.up(); }
}
function attach(target) {
  target.setDefaultTimeout(5000);
  target.on('pageerror', error => evidence.pageErrors.push(error.message));
  target.on('console', message => {
    if (message.type() === 'error') evidence.consoleErrors.push({ text: message.text(), url: message.location().url });
  });
  target.on('crash', () => evidence.pageErrors.push('Chromium page crashed'));
}

async function journal(controlToWrite = null) {
  return bounded(page.evaluate(control => new Promise((resolveRead, rejectRead) => {
    const request = indexedDB.open('restore-qualification', 2);
    request.onerror = () => rejectRead(request.error);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['state', 'receipts', 'control'], control ? 'readwrite' : 'readonly');
      const result = {};
      const state = tx.objectStore('state').get('current');
      const receipts = tx.objectStore('receipts').getAll();
      if (control) tx.objectStore('control').put(control, 'current');
      const gate = tx.objectStore('control').get('current');
      state.onsuccess = () => { result.state = state.result; };
      receipts.onsuccess = () => { result.receipts = receipts.result; };
      gate.onsuccess = () => { result.control = gate.result; };
      tx.oncomplete = () => { db.close(); resolveRead(result); };
      tx.onabort = () => { db.close(); rejectRead(tx.error || new Error('Journal transaction aborted')); };
    };
  }), controlToWrite), 5000, 'Actual IndexedDB journal inspection');
}

function profile(value) {
  const save = value.storage.save;
  return {
    schema: save.schema, configId: save.configId, generation: save.generation,
    restoredIds: save.restoredIds, rewardedIds: save.rewardedIds, rewardCount: save.rewardCount,
    checkpoint: save.checkpoint, settings: save.settings, balances: save.balances, reservations: save.reservations,
  };
}
try {
  assertCodexTestContext({ ...process.env, QUALIFY_SW_TEST_REVISION: 'candidate-b' }, expected, 'QUALIFY');
  execFileSync(process.execPath, [join(packageRoot, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', candidate, '--emptyOutDir'], {
    cwd: packageRoot,
    env: { ...process.env, QUALIFY_SW_TEST_REVISION: 'candidate-b' },
    timeout: 60000,
    stdio: 'inherit',
  });
  const candidateHashes = treeHashes(candidate);
  assert.notEqual(candidateHashes['sw.js'], originalHashes['sw.js'], 'Second worker is byte-identical');
  assert.notEqual(candidateHashes['build-info-sw.js'], originalHashes['build-info-sw.js'], 'Worker release identity did not change');
  assert.notEqual(candidateHashes['index.html'], originalHashes['index.html'], 'Runtime entry did not change');
  assert.deepEqual(treeHashes(production), originalHashes, 'Variant build changed production dist');
  evidence.releaseFixtures = {
    production: { releaseId: expected.sourceSha, files: originalHashes },
    candidate: { releaseId: candidateId, sameSourceSha: expected.sourceSha, environment: { QUALIFY_SW_TEST_REVISION: 'candidate-b' }, files: candidateHashes },
  };
  const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json', '.webmanifest': 'application/manifest+json',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
  };
  server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);
    if (evidence.serverRequests.length < 400) evidence.serverRequests.push({ release, method: request.method, path: pathname });
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (pathname === basePath + 'unresponsive.html') {
      response.setHeader('Content-Type', mime['.html']);
      response.end('<!doctype html><meta charset="utf-8"><title>Unresponsive update client</title><p>Test-only client without application handshake.</p>');
      return;
    }
    if (pathname === '/restore-public/uncached-probe.txt') { response.end('This response is outside the service worker scope.'); return; }
    if (pathname === '/restore-public/lab/') {
      response.setHeader('Content-Type', mime['.html']);
      response.end('<!doctype html><title>Scope probe</title><p>Historical scope probe.</p>');
      return;
    }
    if (!pathname.startsWith(basePath)) { response.writeHead(404); response.end('Not found'); return; }
    const root = release === 'a' ? production : candidate;
    const relativePath = pathname.slice(basePath.length) || 'index.html';
    const file = resolve(root, relativePath);
    if (!(file === root || file.startsWith(root + sep))) { response.writeHead(403); response.end('Forbidden'); return; }
    try {
      const data = readFileSync(file);
      response.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
      response.end(data);
    } catch { response.writeHead(404); response.end('Not found'); }
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + basePath;
  evidence.baseURL = url;
  browser = await chromium.launch({
    ...(process.env.RESTORE_RESOURCE_BROWSER_PATH ? { executablePath: process.env.RESTORE_RESOURCE_BROWSER_PATH } : {}),
    headless: true, timeout: 30000,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  evidence.browser = { engine: 'chromium', version: browser.version(), playwright: expected.versions.playwright, executable: process.env.RESTORE_RESOURCE_BROWSER_PATH || 'playwright-default', renderer: 'headless software GL requested' };
  context = await browser.newContext({
    viewport: { width: 956, height: 440 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'ru-RU', colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'allow',
  });
  context.on('request', request => {
    if (evidence.requests.length < 400) evidence.requests.push({ url: request.url(), method: request.method(), serviceWorker: !!request.serviceWorker() });
  });
  context.on('requestfailed', request => evidence.failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
  page = await context.newPage();
  attach(page);

  await stage('real first install caches only the qualification scope', async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await startDocument();
    const installed = await waitState('installed production worker and cache', value => value.pwa?.offlineReady && value.pwa.activeBuildId === expected.sourceSha, 25000);
    assert.equal(installed.pwa.buildId, expected.sourceSha);
    const registration = await page.evaluate(async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      return registrations.map(r => ({ scope: r.scope, script: r.active?.scriptURL, state: r.active?.state }));
    });
    assert.deepEqual(registration.map(r => r.scope), [url]);
    assert.equal(registration[0].state, 'activated');
    const lab = await context.newPage();
    await lab.goto(origin + '/restore-public/lab/', { waitUntil: 'domcontentloaded' });
    assert.equal(await lab.evaluate(() => !!navigator.serviceWorker.controller), false, 'Qualification worker controlled historical LAB scope');
    await lab.close();
    await page.bringToFront();
    await click('#options');
    await click('[data-weapon="staff"]');
    await click('#fps-30');
    await waitState('settings committed', value => committed(value) && value.fps === 30 && value.player.weaponId === 'staff');
    await click('#modal-close');
    await world();
    evidence.firstInstall = { registration, pwa: installed.pwa };
  });

  let durable;
  await stage('new document launches offline from real worker cache and retains IndexedDB', async () => {
    durable = profile(await snap());
    await context.setOffline(true);
    const before = evidence.serverRequests.length;
    await page.close();
    page = await context.newPage();
    attach(page);
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    assert.equal(response.status(), 200);
    assert.equal(response.fromServiceWorker(), true, 'Offline navigation was not served by a worker');
    const loaded = await startDocument();
    assert.deepEqual(profile(loaded), durable);
    assert.equal(loaded.pwa.buildId, expected.sourceSha);
    assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true);
    const failed = await page.evaluate(async () => {
      try { await fetch('/restore-public/uncached-probe.txt', { cache: 'no-store' }); return false; }
      catch { return true; }
    });
    assert.equal(failed, true, 'An uncached out-of-scope request unexpectedly succeeded offline');
    assert.equal(evidence.serverRequests.length, before, 'Offline launch reached the HTTP server');
    evidence.offline = { newDocument: true, navigationFromServiceWorker: true, uncachedNegativeControlFailed: true, profile: durable };
    await context.setOffline(false);
    await page.bringToFront();
  });

  await stage('waiting update never replaces an active arena session', async () => {
    const current = await world(), encounter = current.content.encounters[0], wall = current.content.world.walls[0];
    await goTo({ x: 440, y: wall.y - 55 });
    await goTo({ x: encounter.x, y: wall.y - 55 });
    await goTo({ x: encounter.x, y: encounter.y });
    await click('#interact');
    await waitState('scout choice', value => value.modal === 'scout');
    await click('#enter-arena');
    await waitState('entered arena', value => value.phase === 'arena' && value.modal === '' && committed(value));
    await click('#options');
    await waitState('arena settings', value => value.modal === 'options');
    release = 'b';
    await click('#pwa-check');
    const waiting = await waitState('real candidate worker is waiting', value => value.pwa.waitingBuildId === candidateId, 25000);
    assert.equal(waiting.phase, 'arena');
    assert.equal(waiting.pwa.activeBuildId, expected.sourceSha);
    assert.equal(waiting.pwa.buildId, expected.sourceSha);
    assert.equal(await page.locator('#pwa-apply').isDisabled(), true, 'Update can be applied while an arena is active');
    await delay(350);
    const stillOld = await snap();
    assert.equal(stillOld.phase, 'arena');
    assert.equal(stillOld.pwa.buildId, expected.sourceSha);
    assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), true);
    await click('#modal-close');
    await click('#options');
    await click('#retreat');
    await waitState('retreat result committed', value => value.phase === 'result' && committed(value));
    await click('#interact');
    await world();
    evidence.battleUpdate = { waitingBuildId: candidateId, activeBuildId: expected.sourceSha, disabledDuringArena: true, statePreserved: true };
  });

  await stage('unresponsive second client blocks activation without losing the save', async () => {
    const other = await context.newPage();
    await other.goto(url + 'unresponsive.html', { waitUntil: 'domcontentloaded', timeout: 10000 });
    assert.equal(await other.evaluate(() => !!navigator.serviceWorker.controller), true);
    assert.equal(await other.evaluate(() => typeof window.restoreFixture), 'undefined', 'Unknown route was replaced by the application navigation fallback');
    await page.bringToFront();
    await click('#options');
    await waitState('world settings', value => value.modal === 'options');
    const before = profile(await snap());
    assert.equal(await page.locator('#pwa-apply').isEnabled(), true);
    await click('#pwa-apply');
    const refused = await waitState('unresponsive client rejects the update', value =>
      value.pwa.buildId === expected.sourceSha && value.pwa.waitingBuildId === candidateId &&
      !!value.pwa.lastError && !value.storage.busy, 18000);
    assert.deepEqual(profile(refused), before);
    assert.equal(refused.pwa.activeBuildId, expected.sourceSha);
    assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), true);
    evidence.blockedClient = { before, after: profile(refused), pwa: refused.pwa, method: 'A real in-scope page without an update message handler' };
    await other.close();
    await page.bringToFront();
  });

  await stage('explicit safe update activates the candidate and preserves the committed profile', async () => {
    const before = profile(await snap());
    await click('#pwa-apply');
    const updated = await waitState('candidate document after guarded activation', value =>
      value.pwa?.buildId === candidateId && value.ready && !value.started && committed(value), 25000, true);
    assert.equal(updated.build.sourceSha, expected.sourceSha, 'Test variant lost its real source identity');
    assert.equal(updated.build.pwaTestRevision, 'candidate-b');
    assert.deepEqual(profile(updated), before);
    await click('#start');
    const active = await world();
    assert.equal(active.pwa.activeBuildId, candidateId);
    assert.equal(active.pwa.waitingBuildId, null);
    evidence.safeUpdate = { before, after: profile(active), pwa: active.pwa, nextActionCommitted: false };
  });


  await stage('verified active worker recovers an obsolete update barrier without changing the journal', async () => {
    const before = await journal();
    assert.ok(before.state && before.receipts.length > 0, 'Recovery needs a nonempty committed journal');
    assert.equal(before.control.activeBuildId, candidateId);
    assert.equal(before.control.barrier, null);
    const obsolete = {
      activeBuildId: expected.sourceSha,
      barrier: {
        token: 'synthetic-abandoned-update',
        fromBuildId: expected.sourceSha,
        toBuildId: expected.sourceSha + ':abandoned-c',
        phase: 'activating',
      },
    };
    const seeded = await journal(obsolete);
    assert.deepEqual(seeded.state, before.state);
    assert.deepEqual(seeded.receipts, before.receipts);
    assert.deepEqual(seeded.control, obsolete);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
    const recovered = await waitState('verified active candidate reconciles obsolete control', value =>
      value.ready && !value.started && committed(value) && value.pwa?.buildId === candidateId &&
      value.storage.control?.activeBuildId === candidateId && value.storage.control?.barrier === null, 25000, true);
    assert.equal(recovered.pwa.activeBuildId, candidateId);
    const after = await journal();
    assert.deepEqual(after.state, before.state, 'Recovery changed the canonical save');
    assert.deepEqual(after.receipts, before.receipts, 'Recovery changed the receipt journal');
    assert.deepEqual(after.control, { activeBuildId: candidateId, barrier: null });
    await click('#start');
    await world();
    evidence.obsoleteBarrierRecovery = {
      method: 'Synthetic fault: direct test-driver write of the control record in actual browser IndexedDB, then a real reload under the already active candidate-b worker. No application setter or worker API is mocked.',
      notTested: 'This does not simulate three actual worker releases replacing each other.',
      seededControl: obsolete,
      recoveredControl: after.control,
      stateSha256Before: sha256(JSON.stringify(before.state)),
      stateSha256After: sha256(JSON.stringify(after.state)),
      receiptsSha256Before: sha256(JSON.stringify(before.receipts)),
      receiptsSha256After: sha256(JSON.stringify(after.receipts)),
      receiptCount: after.receipts.length,
      nextActionCommitted: false,
    };
  });

  await stage('mock receipt replay and reservation controls use committed transactions', async () => {
    const before = profile(await world());
    await storagePanel();
    await click('#mock-buy');
    const credited = await waitState('mock operation commits', value =>
      committed(value) && value.storage.save.balances['test-credits'] === before.balances['test-credits'] + 7);
    const balance = credited.storage.save.balances['test-credits'];
    await click('#mock-replay');
    const replayed = await waitState('mock receipt replay completes', value => committed(value));
    assert.equal(replayed.storage.save.balances['test-credits'], balance, 'Mock receipt replay credited twice');
    await click('#reserve-demo');
    const reserved = await waitState('reserve debits available credits', value =>
      committed(value) && value.storage.save.balances['test-credits'] === balance - 3);
    const firstReservation = Object.values(reserved.storage.save.reservations).find(value => value.status === 'reserved');
    assert.ok(firstReservation);
    await click('#refund-demo');
    await waitState('refund restores the reserved credits', value =>
      committed(value) && value.storage.save.balances['test-credits'] === balance &&
      Object.values(value.storage.save.reservations).every(reservation => reservation.status !== 'reserved'));
    assert.equal(await page.locator('#refund-demo').isDisabled(), true);
    await click('#reserve-demo');
    const reservedAgain = await waitState('a new reservation commits', value =>
      committed(value) && value.storage.save.balances['test-credits'] === balance - 3);
    await click('#commit-demo');
    const settled = await waitState('reservation settlement commits without a second debit', value =>
      committed(value) && value.storage.revision > reservedAgain.storage.revision &&
      Object.values(value.storage.save.reservations).every(reservation => reservation.status !== 'reserved'));
    assert.equal(settled.storage.save.balances['test-credits'], balance - 3);
    assert.equal(await page.locator('#refund-demo').isDisabled(), true, 'A committed reservation offered a refund');
    evidence.safeUpdate.nextActionCommitted = true;
    evidence.obsoleteBarrierRecovery.nextActionCommitted = true;
    evidence.mock = { realPayments: false, balanceAfterBuy: balance, balanceAfterReplay: replayed.storage.save.balances['test-credits'] };
    evidence.reservations = { balanceBefore: balance, afterReserve: reserved.storage.save.balances['test-credits'], afterRefund: balance, afterCommit: settled.storage.save.balances['test-credits'] };
    await page.screenshot({ path: join(evidenceRoot, 'pwa-updated.png'), fullPage: false, timeout: 5000 });
  });

  assert.deepEqual(treeHashes(production), originalHashes);
  assert.deepEqual(evidence.pageErrors, []);
  assert.deepEqual(actualErrors().consoleErrors, []);
  assert.deepEqual(actualErrors().requestFailures, []);
  assert.deepEqual(evidence.requests.filter(request => /^https?:/.test(request.url) && new URL(request.url).origin !== origin), []);
  evidence.finalSnapshot = await snap();
  evidence.outcome = 'passed';
  console.log('PWA platform smoke passed; physical iOS and process-kill acceptance remain separate.');
} catch (error) {
  evidence.outcome = 'failed';
  evidence.failedStage = currentStage;
  evidence.error = { name: error.name, message: error.message, stack: error.stack };
  evidence.lastSnapshot = lastSnapshot;
  if (page && !page.isClosed()) {
    try { evidence.failureSnapshot = await bounded(page.evaluate(() => window.restoreFixture?.snapshot()), 3000, 'Failure snapshot'); } catch {}
    try { await page.screenshot({ path: join(evidenceRoot, 'pwa-failure.png'), fullPage: false, timeout: 3000 }); } catch {}
  }
  console.error('FAIL ' + currentStage + ': ' + error.message);
  process.exitCode = 1;
} finally {
  evidence.elapsedMs = Date.now() - startedAt;
  evidence.completedAt = new Date().toISOString();
  writeFileSync(join(evidenceRoot, 'pwa-smoke-report.json'), JSON.stringify(evidence, null, 2) + '\n');
  if (browser) await browser.close();
  if (server) await new Promise(resolveClose => server.close(resolveClose));
  rmSync(temporary, { recursive: true, force: true });
}
