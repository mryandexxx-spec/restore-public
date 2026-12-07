import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { DEMO_LEDGER } from '../test-build/progression.js';
import { WORLD_ASSETS } from '../test-build/world-assets.js';
import { assertTerrainArt } from './terrain-render-check.mjs';
import { ACTOR_ART_ASSETS } from '../test-build/actor-assets.js';
import { directAssets } from '../test-build/direct-art.js';
import { assertActorArt } from './actor-render-check.mjs';
import { assertMeadowArt } from './meadow-render-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = join(root, 'evidence');
const production = join(root, 'dist');
const basePath = '/restore-public/game/';
const offlineStage = 'prepared fresh offline document and reload preserve progress; unprepared launch fails';
const delayedPrecachePath = basePath + 'THIRD_PARTY_NOTICES.txt';
const delayedInstallHoldMs = 23000;
const moduleIds = WORLD_ASSETS.map(asset => asset.id).sort();
const source = JSON.parse(readFileSync(join(production, 'build-info.json'), 'utf8'));
assert.equal(source.buildMode, 'demo');
assert.match(source.sourceSha, /^[a-f0-9]{40}$/);
assert.match(source.sourceTree, /^[a-f0-9]{40}$/);
assert.equal(source.pwaBuildId, source.sourceSha, 'Main review artifact must remain the regular release');
const candidateId = source.sourceSha + ':candidate-b';
const temporary = mkdtempSync(join(tmpdir(), 'restore-game-pwa-'));
const candidate = join(temporary, 'candidate-b');
const hash = value => createHash('sha256').update(value).digest('hex');
const startedAt = Date.now();
const deadline = startedAt + 240000;
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
const offer = DEMO_LEDGER.mockOffers.find(value => value.id === 'demo-supplies');
assert.ok(offer, 'UI demo offer must be defined');
mkdirSync(evidenceRoot, { recursive: true });
const evidence = {
  schema: 1, kind: 'real-Chromium-game-service-worker-smoke', source,
  checks: [], serverRequests: [], failedRequests: [], consoleErrors: [], pageErrors: [],
  limits: {
    budgetMs: 240000,
    updates: 'The exact regular dist and one CI-only candidate-b build of the same source. Native browser waiting/activation; no second production release or future-schema compatibility claim.',
    offline: 'A new opt-in art pilot document and reload with all world modules loaded in a prepared browser profile, plus an unprepared profile negative control. Not physical iPhone standalone or OS process termination.',
    rendering: 'Headless Chromium with software GL; no hardware frame-rate, heat or battery measurement.',
    commerce: 'Explicitly labelled demo grant only; no payment network or SDK.',
    startup: 'One real precache response during first installation is held for at least 23 seconds after observing an installing worker. No worker/cache identity is mocked and no manual startup reload is performed.',
  },
};
let browser, context, page, keeper, second, server, origin, release = 'a';
let currentStage = 'build-candidate', lastSnapshot, failure;
let firstPrecacheHold, reportPrecacheHold;
const precacheHeld = new Promise(resolveHeld => { reportPrecacheHold = resolveHeld; });

function treeHashes(directory) {
  const hashes = {};
  function visit(path) {
    for (const name of readdirSync(path).sort()) {
      const file = join(path, name);
      if (statSync(file).isDirectory()) visit(file);
      else hashes[relative(directory, file).split(sep).join('/')] = hash(readFileSync(file));
    }
  }
  visit(directory);
  return hashes;
}
const originalHashes = treeHashes(production);
const generated = new Map(['public/build-info.json', 'evidence/provenance.json'].map(path => {
  const absolute = join(root, path);
  return [absolute, existsSync(absolute) ? readFileSync(absolute) : null];
}));
function restoreGenerated() {
  for (const [path, bytes] of generated) {
    if (bytes === null) rmSync(path, { force: true });
    else writeFileSync(path, bytes);
  }
}
function budget() { assert.ok(Date.now() < deadline, 'PWA smoke exceeded its budget at ' + currentStage); }
async function bounded(promise, ms, description) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(description + ' timed out')), ms);
    })]);
  } finally { clearTimeout(timer); }
}
function attach(target) {
  target.setDefaultTimeout(5000);
  target.on('pageerror', error => evidence.pageErrors.push(error.message));
  target.on('crash', () => evidence.pageErrors.push('Chromium game page crashed'));
  target.on('console', message => {
    if (message.type() === 'error') evidence.consoleErrors.push({ text: message.text(), url: message.location().url, stage: currentStage, originUnavailable: server?.listening === false });
  });
}
async function snapshot(target = page) {
  budget();
  const value = await bounded(target.evaluate(() => window.restoreGame?.snapshot()), 5000, 'Read-only game snapshot');
  if (!value) return null;
  assert.ok(!value.error, 'Game reported an error: ' + JSON.stringify(value.error));
  if (value.renderer) assert.notEqual(value.renderer.contextLost, true);
  lastSnapshot = value;
  return value;
}
async function waitState(description, predicate, target = page, timeout = 15000, allowNavigation = false) {
  const until = Math.min(deadline, Date.now() + timeout);
  do {
    try {
      const value = await snapshot(target);
      if (value && predicate(value)) return value;
    } catch (error) {
      if (!allowNavigation || !/Execution context was destroyed|Cannot find context|because of a navigation/i.test(error.message)) throw error;
    }
    await delay(80);
  } while (Date.now() < until);
  throw new Error(description + ' timed out; last=' + JSON.stringify({
    ready: lastSnapshot?.ready, phase: lastSnapshot?.phase, saving: lastSnapshot?.saving,
    error: lastSnapshot?.error, buildId: lastSnapshot?.buildId, progress: lastSnapshot?.progress,
  }));
}
async function ready(target = page, allowNavigation = false) {
  const value = await waitState('ready committed world', state => state.ready && !state.saving && state.phase === 'world', target, 25000, allowNavigation);
  assert.ok(value.progress);
  assert.equal(value.progress.session, null);
  assertPilotArt(value);
  return value;
}
function assertPilotArt(value) {
  const art = value.renderer?.art;
  assert.ok(art, 'World art diagnostics missing');
  assert.equal(art.mode, 'pilot'); assert.equal(art.ready, true); assertTerrainArt(value);
  assert.deepEqual([...art.loaded].sort(), moduleIds); assert.deepEqual(art.missing, []);
  assert.equal(art.bridge, value.progress.restoredIds.includes('old-bridge') ? 'restored' : 'ruined');
  assert.equal(art.workshop, value.progress.restoredIds.includes('old-forge') ? 'restored' : 'ruined');
  assertActorArt(value);
  assertMeadowArt(value);
  return art;
}
async function resume(target = page) {
  await target.bringToFront();
  await ready(target);
  const until = Math.min(deadline, Date.now() + 5000);
  do {
    const state = await snapshot(target);
    if (state && !state.paused && !state.saving) return state;
    // A settings modal also pauses simulation; its close button is owned by settings().
    // Only the visible lifecycle overlay is resumed here, never a hidden modal control.
    if (await target.locator('#resume').isVisible()) await target.locator('#resume').click();
    await delay(80);
  } while (Date.now() < until);
  throw new Error('World stayed paused after focus/resume');
}
async function click(selector, target = page) { await target.locator(selector).click({ timeout: 5000 }); }
async function settings(action, predicate, target = page) {
  await resume(target);
  await click('#settings-open', target);
  const before = await snapshot(target);
  await action(target);
  const after = await waitState('durable settings action', value => !value.saving && value.progress.revision > before.progress.revision && predicate(value), target);
  await click('#settings-close', target);
  await resume(target);
  return after;
}
function durable(value) {
  const progress = value.progress ?? value;
  return {
    balances: progress.balances, restoredIds: progress.restoredIds, rewardedIds: progress.rewardedIds,
    items: progress.items, equipment: progress.equipment, checkpoint: progress.checkpoint,
    settings: progress.settings, session: progress.session,
  };
}
async function journal(target = page) {
  return bounded(target.evaluate(() => new Promise((resolveRead, rejectRead) => {
    const request = indexedDB.open('restore-game');
    request.onerror = () => rejectRead(request.error);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['state', 'control', 'receipts'], 'readonly');
      const state = tx.objectStore('state').get('current');
      const control = tx.objectStore('control').get('current');
      const receipts = tx.objectStore('receipts').getAll();
      tx.oncomplete = () => { const result = { save: state.result, control: control.result, receipts: receipts.result }; db.close(); resolveRead(result); };
      tx.onabort = tx.onerror = () => { db.close(); rejectRead(tx.error || new Error('Journal read failed')); };
    };
  })), 5000, 'Independent read-only IndexedDB journal');
}
async function workers(target = page) {
  return bounded(target.evaluate(async scope => {
    const registration = await navigator.serviceWorker.getRegistration(scope);
    if (!registration) return null;
    async function identity(worker) {
      if (!worker) return null;
      return new Promise((resolveIdentity, rejectIdentity) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => { channel.port1.close(); rejectIdentity(new Error('Worker identity timeout')); }, 3500);
        channel.port1.onmessage = event => {
          clearTimeout(timer); channel.port1.close();
          if (event.data?.type !== 'RESTORE_GAME_BUILD' || typeof event.data.buildId !== 'string') rejectIdentity(new Error('Malformed worker identity'));
          else resolveIdentity(event.data.buildId);
        };
        worker.postMessage({ type: 'RESTORE_GAME_BUILD' }, [channel.port2]);
      });
    }
    return {
      scope: registration.scope,
      activeId: await identity(registration.active), waitingId: await identity(registration.waiting),
      controllerId: await identity(navigator.serviceWorker.controller),
      activeState: registration.active?.state ?? null,
      controllerScript: navigator.serviceWorker.controller?.scriptURL ?? null,
    };
  }, basePath), 12000, 'Independent service worker identities');
}
async function waitWorkers(description, predicate, target = page, timeout = 25000) {
  const until = Math.min(deadline, Date.now() + timeout);
  let value;
  do {
    value = await workers(target);
    if (value && predicate(value)) return value;
    await delay(100);
  } while (Date.now() < until);
  throw new Error(description + ' timed out; last=' + JSON.stringify(value));
}
async function stage(name, action) {
  currentStage = name; budget();
  const start = Date.now();
  await action();
  evidence.checks.push({ name, outcome: 'passed', elapsedMs: Date.now() - start });
  console.log('PASS ' + name);
}

try {
  await stage('build one synthetic next release from the exact source', async () => {
    let output;
    try {
      output = execFileSync('npm', ['run', 'build', '--', '--outDir', candidate, '--emptyOutDir'], {
        cwd: root, encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, GAME_SW_TEST_REVISION: 'candidate-b' },
      });
    } catch (error) {
      writeFileSync(join(evidenceRoot, 'pwa-candidate-build.log'), String(error.stdout || '') + String(error.stderr || ''));
      throw error;
    } finally { restoreGenerated(); }
    writeFileSync(join(evidenceRoot, 'pwa-candidate-build.log'), output);
    const metadata = JSON.parse(readFileSync(join(candidate, 'build-info.json'), 'utf8'));
    assert.equal(metadata.sourceSha, source.sourceSha);
    assert.equal(metadata.sourceTree, source.sourceTree);
    assert.equal(metadata.baseSha, source.baseSha);
    assert.equal(metadata.baseTree, source.baseTree);
    assert.equal(metadata.pwaBuildId, candidateId);
    assert.equal(metadata.pwaTestRevision, 'candidate-b');
    assert.deepEqual(treeHashes(production), originalHashes, 'Candidate build overwrote normal dist');
    evidence.releases = { a: { id: source.sourceSha, hashes: originalHashes }, b: { id: candidateId, metadata, hashes: treeHashes(candidate) } };
  });

  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
  server = createServer((request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    if (evidence.serverRequests.length < 500) evidence.serverRequests.push({ path: pathname, release });
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
    if (pathname === '/restore-public/observer.html' || pathname === '/restore-public/lab/') {
      response.setHeader('Content-Type', mime['.html']);
      response.end('<!doctype html><meta charset="utf-8"><title>Independent scope observer</title><p>No game scripts or worker registration.</p>');
      return;
    }
    if (pathname === '/restore-public/uncached-probe.txt') { response.end('Outside the game offline allowlist.'); return; }
    if (!pathname.startsWith(basePath)) { response.writeHead(404); response.end('Not found'); return; }
    const directory = release === 'a' ? production : candidate;
    const file = resolve(directory, pathname.slice(basePath.length) || 'index.html');
    if (!file.startsWith(directory + sep)) { response.writeHead(403); response.end('Forbidden'); return; }
    const serveFile = () => {
      try {
        response.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
        response.end(readFileSync(file));
      } catch { response.writeHead(404); response.end('Not found'); }
    };
    // Hold one genuine precache response, not an app script or a mocked worker.
    // Workbox cannot finish this first installation until the test releases it.
    if (release === 'a' && pathname === delayedPrecachePath && !firstPrecacheHold) {
      firstPrecacheHold = { path: pathname, requestedAt: Date.now(), releasedAt: null, release() {
        assert.equal(this.releasedAt, null, 'Delayed precache response was released twice');
        this.releasedAt = Date.now(); serveFile();
      } };
      reportPrecacheHold(firstPrecacheHold);
      return;
    }
    serveFile();
  });
  await new Promise((resolveListen, rejectListen) => { server.once('error', rejectListen); server.listen(0, '127.0.0.1', resolveListen); });
  origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + basePath;
  const pilotUrl = url + '?art=pilot';
  evidence.baseURL = url;
  evidence.pilotURL = pilotUrl;
  browser = await chromium.launch({
    headless: true, timeout: 30000,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  evidence.browser = { engine: 'chromium', version: browser.version(), playwright: source.versions.playwright, renderer: 'headless software GL requested' };
  context = await browser.newContext({
    viewport: { width: 956, height: 440 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'ru-RU', colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'allow',
  });
  context.on('requestfailed', request => evidence.failedRequests.push({ url: request.url(), error: request.failure()?.errorText, stage: currentStage, originUnavailable: server?.listening === false }));
  page = await context.newPage(); attach(page);
  let profile;

  await stage('first install is controlled and saves a real settings choice and demo grant', async () => {
    const navigations = [];
    const recordNavigation = frame => {
      if (frame === page.mainFrame() && frame.url().startsWith(url)) navigations.push({ url: frame.url(), atMs: Date.now() - startedAt });
    };
    page.on('framenavigated', recordNavigation);
    await page.goto(pilotUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    const held = await bounded(precacheHeld, 15000, 'Real first-install precache request');
    const beforeHold = await waitState('first install is still loading', state => !state.ready && state.progress === null);
    const pendingInstallation = () => bounded(page.evaluate(async scope => {
      const registration = await navigator.serviceWorker.getRegistration(scope);
      const databases = await indexedDB.databases();
      return {
        scope: registration?.scope ?? null,
        installingState: registration?.installing?.state ?? null,
        activeState: registration?.active?.state ?? null,
        waitingState: registration?.waiting?.state ?? null,
        controlled: navigator.serviceWorker.controller !== null,
        gameDatabaseOpen: databases.some(database => database.name === 'restore-game'),
      };
    }, url), 5000, 'Pending first-install state');
    const beforeWorker = await pendingInstallation();
    assert.equal(beforeWorker.scope, url); assert.equal(beforeWorker.installingState, 'installing');
    assert.equal(beforeWorker.activeState, null); assert.equal(beforeWorker.waitingState, null);
    assert.equal(beforeWorker.controlled, false); assert.equal(beforeWorker.gameDatabaseOpen, false);
    assert.equal(beforeHold.error, null); assert.equal(navigations.length, 1);
    const holdObservedAt = Date.now();
    const delayedPrecache = { path: held.path, requestedAtMs: held.requestedAt - startedAt,
      observedAtMs: holdObservedAt - startedAt, holdTargetMs: delayedInstallHoldMs,
      beforeHold: beforeWorker, beforeRelease: null, releasedAtMs: null, navigations, manualReloads: 0,
    };
    // Keep the controlled delay visible in a failure receipt as well as a pass.
    evidence.firstInstall = { delayedPrecache };
    while (Date.now() - holdObservedAt < delayedInstallHoldMs) {
      const pending = await snapshot();
      assert.equal(pending?.ready, false, 'Game became ready before the precache installed');
      assert.equal(pending.progress, null, 'Save access started before worker proof');
      await delay(Math.min(250, Math.max(1, delayedInstallHoldMs - (Date.now() - holdObservedAt))));
    }
    const heldForMs = Date.now() - holdObservedAt;
    const afterHold = await snapshot(), afterWorker = await pendingInstallation();
    assert.ok(heldForMs >= delayedInstallHoldMs, 'Delayed installation did not cross the previous 20-second timeout');
    assert.equal(afterHold.ready, false); assert.equal(afterHold.error, null); assert.equal(afterHold.progress, null);
    assert.deepEqual(afterWorker, beforeWorker, 'Installation or storage changed before the held response was released');
    assert.equal(navigations.length, 1, 'Pending installation reloaded the document');
    assert.equal(await page.locator('#loading').isVisible(), true);
    const loadingMessage = (await page.locator('#loading-message').textContent()).trim();
    assert.ok(loadingMessage, 'Pending installation has no visible loading message');
    delayedPrecache.heldForMs = heldForMs;
    delayedPrecache.beforeRelease = { worker: afterWorker, ready: afterHold.ready, error: afterHold.error, progress: afterHold.progress, loadingMessage };
    held.release();
    delayedPrecache.releasedAtMs = held.releasedAt - startedAt;
    delayedPrecache.totalResponseDelayMs = held.releasedAt - held.requestedAt;
    // The application owns the one safe initial reload needed by clientsClaim:false.
    const initial = await ready(page, true);
    page.off('framenavigated', recordNavigation);
    assert.equal(navigations.length, 2, 'Expected one initial document and one application-owned control reload');
    assert.ok(navigations.every(navigation => navigation.url === pilotUrl), 'Startup navigated away from the pilot');
    assert.equal(initial.buildId, source.sourceSha);
    const installed = await waitWorkers('matching active worker and controller', value => value.activeId === source.sourceSha && value.controllerId === source.sourceSha && value.activeState === 'activated');
    assert.equal(installed.scope, url);
    const changed = await settings(target => click('#fps30', target), value => value.progress.settings.fps === 30);
    const before = changed.progress.balances[offer.resourceId];
    await settings(target => click('#mock-grant', target), value => value.progress.balances[offer.resourceId] === before + offer.amount);
    profile = durable(await ready());
    const stored = await journal();
    assert.deepEqual(durable(stored.save), profile);
    assert.equal(stored.control.activeBuildId, source.sourceSha);
    assert.equal(profile.restoredIds.length, 0, 'Demo purchase cannot restore a location');
    assert.equal(profile.rewardedIds.length, 0, 'Demo purchase cannot claim a first-clear reward');
    evidence.firstInstall = { workers: installed, profile, revision: stored.save.revision, delayedPrecache };
  });

  await stage(offlineStage, async () => {
    await context.setOffline(true);
    // Keep the real origin unavailable too, including browser-managed worker update checks.
    // No document, asset, or worker script can be served during either offline launch.
    const port = server.address().port;
    await new Promise((resolveClose, rejectClose) => {
      server.close(error => error ? rejectClose(error) : resolveClose());
      server.closeAllConnections();
    });
    assert.equal(server.listening, false, 'Offline origin is still listening');
    const requestsBefore = evidence.serverRequests.length;
    await page.close();
    page = await context.newPage(); attach(page);
    const response = await page.goto(pilotUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    assert.equal(response.status(), 200);
    assert.equal(response.fromServiceWorker(), true, 'Offline document did not come from the real worker');
    const offlineFresh = await ready();
    assert.deepEqual(durable(offlineFresh), profile);
    const reloaded = await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
    assert.equal(reloaded.fromServiceWorker(), true);
    const offlineReload = await ready();
    assert.deepEqual(durable(offlineReload), profile);
    const uncachedFailed = await page.evaluate(async () => {
      try { await fetch('/restore-public/uncached-probe.txt', { cache: 'no-store' }); return false; } catch { return true; }
    });
    assert.equal(uncachedFailed, true, 'Uncached, out-of-scope request succeeded offline');
    const empty = await browser.newContext({ offline: true, serviceWorkers: 'allow' });
    try {
      const blank = await empty.newPage();
      let failed = false;
      try { await blank.goto(pilotUrl, { waitUntil: 'domcontentloaded', timeout: 5000 }); } catch { failed = true; }
      assert.equal(failed, true, 'A never-prepared browser profile unexpectedly launched offline');
      assert.equal(await blank.evaluate(() => Boolean(window.restoreGame)).catch(() => false), false);
    } finally { await empty.close(); }
    assert.equal(evidence.serverRequests.length, requestsBefore, 'Prepared offline journey unexpectedly reached the server');
    await new Promise((resolveListen, rejectListen) => { server.once('error', rejectListen); server.listen(port, '127.0.0.1', resolveListen); });
    assert.equal(server.address().port, port, 'Online origin changed after the offline stage');
    await context.setOffline(false);
    await resume();
    evidence.offline = { freshDocument: true, reload: true, navigationFromServiceWorker: true, originUnavailable: true, uncachedNegative: true, unpreparedNegative: true, profile, art: { freshDocument: offlineFresh.renderer.art, reload: offlineReload.renderer.art } };
  });

  await stage('cache scope excludes the historical routes and an independent observer', async () => {
    keeper = await context.newPage(); attach(keeper);
    await keeper.goto(origin + '/restore-public/observer.html', { waitUntil: 'domcontentloaded' });
    assert.equal(await keeper.evaluate(() => Boolean(navigator.serviceWorker.controller)), false);
    const registrations = await keeper.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(registration => registration.scope));
    assert.deepEqual(registrations, [url]);
    const caches = await keeper.evaluate(async () => {
      const result = [];
      for (const name of await globalThis.caches.keys()) {
        const cache = await globalThis.caches.open(name);
        result.push({ name, urls: (await cache.keys()).map(request => request.url) });
      }
      return result;
    });
    assert.ok(caches.length > 0);
    for (const cache of caches) {
      assert.ok(cache.name.includes('restore-game-v1'), 'Unexpected cache: ' + cache.name);
      for (const cachedUrl of cache.urls) assert.ok(cachedUrl.startsWith(url), 'Game cached another scope: ' + cachedUrl);
    }
    const cachedPaths = new Set(caches.flatMap(cache => cache.urls.map(cachedUrl => new URL(cachedUrl).pathname)));
    for (const asset of WORLD_ASSETS) assert.ok(cachedPaths.has(basePath + asset.file), 'World module absent from real precache: ' + asset.id);
    for (const asset of ACTOR_ART_ASSETS) assert.ok(cachedPaths.has(basePath + asset.file), 'Actor module absent from real precache: ' + asset.id);
    for (const asset of directAssets) assert.ok(cachedPaths.has(basePath + asset.file), 'Direct clip absent from real precache: ' + asset.id);
    second = await context.newPage(); attach(second);
    await second.goto(pilotUrl + '&second-window', { waitUntil: 'domcontentloaded' });
    // DOMContentLoaded precedes software-GL/texture startup in the second client.
    // Use the existing 25s startup budget before the strict 5s read-only probe.
    // No worker identity, persistence, offline or update assertion is bypassed.
    await second.waitForFunction(() => window.restoreGame?.snapshot().ready, null, { polling: 100, timeout: 25000 });
    await ready(second);
    assert.equal((await workers(second)).controllerId, source.sourceSha);
    evidence.scope = { registrations, caches, observerUncontrolled: true };
  });

  await stage('a real next worker waits for both old clients and rejects forced activation', async () => {
    release = 'b';
    await keeper.evaluate(async scope => {
      const registration = await navigator.serviceWorker.getRegistration(scope);
      if (!registration) throw new Error('Game registration missing');
      await registration.update();
    }, basePath);
    const waiting = await waitWorkers('candidate waits while old clients remain', value => value.activeId === source.sourceSha && value.waitingId === candidateId, keeper);
    await keeper.evaluate(async scope => {
      const registration = await navigator.serviceWorker.getRegistration(scope);
      if (!registration?.waiting) throw new Error('Candidate worker is not waiting');
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }, basePath);
    await delay(500);
    const unchanged = await workers(keeper);
    assert.equal(unchanged.activeId, source.sourceSha, 'Generic SKIP_WAITING forced activation');
    assert.equal(unchanged.waitingId, candidateId);
    assert.equal((await snapshot()).buildId, source.sourceSha, 'Waiting update reloaded the old game');
    assert.equal((await snapshot(second)).buildId, source.sourceSha);
    // A real subsequent write proves the old session remains usable while a new worker waits.
    await settings(target => click('#fps60', target), value => value.progress.settings.fps === 60);
    profile = durable(await ready());
    const stored = await journal();
    assert.deepEqual(durable(stored.save), profile);
    assert.equal(stored.control.activeBuildId, source.sourceSha);
    const stillWaiting = await workers(keeper);
    assert.equal(stillWaiting.activeId, source.sourceSha);
    assert.equal(stillWaiting.waitingId, candidateId);
    evidence.waiting = { workers: waiting, forcedActivationRejected: true, oldBuildWriteSucceeded: true, revision: stored.save.revision };
  });

  await stage('native activation after old windows close preserves the save and permits the next action', async () => {
    // Keep the exact waiting object, then observe its state without dispatching messages.
    // Repeated identity requests can keep the outgoing worker busy and obstruct native activation.
    const transition = await keeper.evaluateHandle(async scope => {
      const registration = await navigator.serviceWorker.getRegistration(scope);
      if (!registration?.active || !registration.waiting) throw new Error('Expected old active and new waiting workers');
      return { registration, candidate: registration.waiting };
    }, basePath);
    try {
      await page.close();
      await second.close(); second = null;
      page = null;
      const remainingPages = context.pages();
      assert.equal(remainingPages.length, 1, 'An unexpected page still retains a game client');
      assert.equal(remainingPages[0], keeper);
      assert.equal(await keeper.evaluate(() => Boolean(navigator.serviceWorker.controller)), false);
      const observation = await transition.evaluate(({ registration, candidate }) => new Promise(resolveObservation => {
        const started = Date.now();
        const states = [];
        let settled = false, timer;
        const state = () => ({
          activeState: registration.active?.state ?? null,
          waitingState: registration.waiting?.state ?? null,
          candidateState: candidate.state,
          activeIsCandidate: registration.active === candidate,
        });
        const finish = outcome => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          candidate.removeEventListener('statechange', check);
          resolveObservation({ outcome, elapsedMs: Date.now() - started, states, final: state() });
        };
        const check = () => {
          states.push(state());
          if (candidate.state === 'redundant') finish('candidate-redundant');
          else if (registration.active === candidate && registration.waiting === null && candidate.state === 'activated') finish('activated');
        };
        candidate.addEventListener('statechange', check);
        timer = setTimeout(() => finish('timeout'), 25000);
        // Activation may have completed while Playwright was closing the old pages.
        check();
      }));
      evidence.nativeActivationObservation = { ...observation, remainingPages: remainingPages.map(value => value.url()), observerUncontrolled: true };
      assert.equal(observation.outcome, 'activated', 'Passive native activation failed: ' + JSON.stringify(observation));
    } finally { await transition.dispose(); }
    // The browser has completed activation; one identity query can now prove the exact build.
    const activated = await workers(keeper);
    assert.equal(activated.activeId, candidateId);
    assert.equal(activated.waitingId, null);
    assert.equal(activated.activeState, 'activated');
    assert.equal(activated.controllerId, null);
    const before = await journal(keeper);
    assert.equal(before.control.activeBuildId, source.sourceSha, 'Worker itself modified storage ownership');
    assert.deepEqual(durable(before.save), profile);
    page = await context.newPage(); attach(page);
    await page.goto(pilotUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    const loaded = await ready();
    assert.equal(loaded.buildId, candidateId);
    assert.equal(loaded.buildInfo.sourceSha, source.sourceSha);
    assert.deepEqual(durable(loaded), profile);
    const newWorkers = await workers();
    assert.equal(newWorkers.controllerId, candidateId);
    assert.equal(newWorkers.activeId, candidateId);
    const adopted = await journal();
    assert.equal(adopted.control.activeBuildId, candidateId);
    assert.deepEqual(durable(adopted.save), profile);
    assert.ok(adopted.save.revision >= before.save.revision);
    const supplies = loaded.progress.balances[offer.resourceId];
    const granted = await settings(target => click('#mock-grant', target), value => value.progress.balances[offer.resourceId] === supplies + offer.amount);
    const after = await journal();
    assert.equal(after.save.balances[offer.resourceId], supplies + offer.amount);
    assert.ok(after.save.revision > adopted.save.revision);
    assert.deepEqual(after.save.restoredIds, profile.restoredIds);
    assert.deepEqual(after.save.rewardedIds, profile.rewardedIds);
    assert.equal(after.control.activeBuildId, candidateId);
    evidence.activation = { workers: activated, controller: newWorkers, preservedProfile: profile, nextActionRevision: granted.progress.revision, nextActionBalance: after.save.balances[offer.resourceId] };
    await page.screenshot({ path: join(evidenceRoot, 'pwa-after-update.jpg'), type:'jpeg', quality:82, fullPage: false });
  });

  const expectedOfflineWorkerFailure = value => value.stage === offlineStage && value.originUnavailable === true &&
    [url + 'sw.js', url + 'build-info-sw.js'].includes(value.url) &&
    /net::ERR_(?:CONNECTION_REFUSED|INTERNET_DISCONNECTED)\b/.test(value.error ?? value.text ?? '');
  evidence.offlineWorkerFailures = {
    requests: evidence.failedRequests.filter(expectedOfflineWorkerFailure),
    console: evidence.consoleErrors.filter(expectedOfflineWorkerFailure),
  };
  const expectedFailure = value => value.url?.endsWith('/restore-public/uncached-probe.txt') || expectedOfflineWorkerFailure(value);
  const unexpectedRequests = evidence.failedRequests.filter(value => !expectedFailure(value));
  const unexpectedConsole = evidence.consoleErrors.filter(value => !expectedFailure(value));
  assert.deepEqual(evidence.pageErrors, [], 'Browser runtime errors');
  assert.deepEqual(unexpectedConsole, [], 'Unexpected browser console errors');
  assert.deepEqual(unexpectedRequests, [], 'Unexpected failed network requests');
  assert.deepEqual(treeHashes(production), originalHashes, 'Normal release artifact changed during PWA smoke');
  evidence.outcome = 'passed';
} catch (error) {
  failure = error;
  evidence.outcome = 'failed';
  evidence.failure = { stage: currentStage, message: error.message, stack: error.stack, lastSnapshot };
  console.error(error.stack || error.message);
  process.exitCode = 1;
} finally {
  restoreGenerated();
  if (failure && page && !page.isClosed()) await page.screenshot({ path: join(evidenceRoot, 'pwa-failure.jpg'), type:'jpeg', quality:72, fullPage: false, timeout: 5000 }).catch(() => {});
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (server) { server.closeAllConnections(); await new Promise(resolveClose => server.close(resolveClose)); }
  try { assert.deepEqual(treeHashes(production), originalHashes); }
  catch (error) { evidence.outcome = 'failed'; evidence.artifactFailure = error.message; process.exitCode = 1; }
  evidence.elapsedMs = Date.now() - startedAt;
  writeFileSync(join(evidenceRoot, 'pwa-smoke.json'), JSON.stringify(evidence) + '\n');
  rmSync(temporary, { recursive: true, force: true });
  console.log('PWA platform smoke: ' + evidence.outcome + ' in ' + evidence.elapsedMs + ' ms');
}


