import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { webkit } from 'playwright';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = join(packageRoot, 'evidence');
mkdirSync(evidenceRoot, { recursive: true });
const baseURL = new URL(process.env.QUALIFY_BASE_URL || 'http://127.0.0.1:4173/restore-public/qualify/');
assert.equal(baseURL.pathname, '/restore-public/qualify/');
const expectedBuild = JSON.parse(readFileSync(join(packageRoot, 'public/build-info.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: packageRoot, encoding: 'utf8' }).trim();
const sourceSha = git('rev-parse', 'HEAD');
const sourceTree = git('rev-parse', 'HEAD^{tree}');

const startedAt = Date.now();
const deadline = startedAt + 210000;
const evidence = {
  schema: 1,
  kind: 'scripted-production-WebKit-smoke',
  source: expectedBuild,
  baseURL: baseURL.href,
  browser: null,
  context: { viewport: { width: 956, height: 440 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, LIBGL_ALWAYS_SOFTWARE: '1' },
  limits: {
    browserBudgetMs: 210000,
    scope: 'One game journey, bounded transition repetition, short benchmark wiring, and one portrait layout.',
    physicalMultitouch: 'Not tested. The pointer ownership case dispatches synthetic DOM PointerEvents.',
    lifecycle: 'Startup and held-input lifecycle events are synthetic injections, not an operating-system background test.',
    performance: 'No device FPS, temperature, memory, battery, or completed benchmark qualification is asserted.',
    storage: 'Real browser IndexedDB is exercised across a page reload and a repeated victory. Operating-system process kill and eviction are not simulated. Service worker qualification is reported by the separate Chromium platform smoke.',
  },
  checks: [],
  screenshots: [],
  observations: {},
  network: { requests: [], remoteRequests: [], badResponses: [], failedRequests: [] },
  consoleErrors: [],
  pageErrors: [],
};
let browser;
let page;
let currentStage = 'initialization';
let lastSnapshot = null;
let lastReport = null;
let heldMouse = false;
let releaseAtlas = () => {};
const seenEvents = new Map();
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
function checkBudget() { assert.ok(Date.now() < deadline, 'Smoke exceeded its 210-second browser budget at ' + currentStage); }
async function bounded(promise, ms, description) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(description + ' timed out')), ms); }),
    ]);
  } finally { clearTimeout(timer); }
}
function assertNetwork() {
  assert.deepEqual(evidence.network.remoteRequests, [], 'Unexpected remote requests');
  assert.deepEqual(evidence.network.badResponses, [], 'HTTP errors');
  assert.deepEqual(evidence.network.failedRequests, [], 'Failed requests');
  assert.deepEqual(evidence.consoleErrors, [], 'Browser console errors');
  assert.deepEqual(evidence.pageErrors, [], 'Browser runtime errors');
}
async function snapshot() {
  checkBudget();
  const value = await bounded(page.evaluate(() => window.restoreFixture?.snapshot()), 5000, 'Read-only fixture snapshot');
  assert.ok(value, 'The fixture read-only snapshot API is unavailable');
  lastSnapshot = value;
  assertNetwork();
  assert.equal(value.failed, false, 'Fixture entered its fatal state');
  assert.equal(value.errors, 0, 'Fixture reported a runtime error');
  if (value.renderer) assert.equal(value.renderer.contextLost, false, 'WebGL context was lost');
  for (const event of value.events || []) {
    const key = event.tick + ':' + event.id + ':' + event.type;
    if (seenEvents.size < 512) seenEvents.set(key, event);
  }
  return value;
}
async function report() {
  lastReport = await bounded(page.evaluate(() => window.restoreFixture.report()), 5000, 'Read-only fixture report');
  return lastReport;
}
async function waitState(description, predicate, timeout = 6000) {
  const end = Math.min(deadline, Date.now() + timeout);
  do {
    const value = await snapshot();
    if (predicate(value)) return value;
    await delay(80);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + description + '; phase=' + lastSnapshot?.phase + ', modal=' + lastSnapshot?.modal);
}
async function observe(ms, check) {
  const end = Date.now() + ms;
  do { check(await snapshot()); await delay(80); } while (Date.now() < end);
}
async function stage(name, action) {
  currentStage = name;
  checkBudget();
  const start = Date.now();
  await action();
  evidence.checks.push({ name, outcome: 'passed', elapsedMs: Date.now() - start });
  console.log('PASS ' + name);
}
async function click(selector) {
  checkBudget();
  await page.locator(selector).click({ timeout: 5000 });
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function samePoint(actual, expected, tolerance = 0.1) {
  assert.ok(distance(actual, expected) <= tolerance,
    'Position changed: ' + JSON.stringify({ actual: { x: actual.x, y: actual.y }, expected, tolerance }));
}
async function joystickBox() {
  const box = await page.locator('#joystick').boundingBox();
  assert.ok(box && box.width > 0, 'Visible joystick bounds are missing');
  return box;
}
function stickPoint(box, dx, dy, strength = 1) {
  // Project world direction to screen space; the application performs the inverse.
  const sx = 0.72 * (dx - dy), sy = 0.36 * (dx + dy), length = Math.hypot(sx, sy);
  return {
    x: box.x + box.width / 2 + (length ? sx / length * box.width * 0.4 * strength : 0),
    y: box.y + box.height / 2 + (length ? sy / length * box.width * 0.4 * strength : 0),
  };
}
async function beginStick(dx, dy) {
  assert.equal(heldMouse, false, 'A previous mouse joystick hold was not released');
  const box = await joystickBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  heldMouse = true;
  await steer(box, dx, dy);
  return box;
}
async function steer(box, dx, dy, strength = 1) {
  const point = stickPoint(box, dx, dy, strength);
  await page.mouse.move(point.x, point.y);
}
async function endStick() {
  if (heldMouse) { await page.mouse.up(); heldMouse = false; }
}
async function goTo(target, options = {}) {
  const tolerance = options.tolerance ?? 8;
  const end = Math.min(deadline, Date.now() + (options.timeout ?? 12000));
  let value = await snapshot();
  if (distance(value.player, target) <= tolerance) return value;
  const box = await beginStick(target.x - value.player.x, target.y - value.player.y);
  try {
    do {
      value = await snapshot();
      assert.ok(value.phase === 'world' || value.phase === 'arena', 'Movement requires an active scene');
      const remaining = distance(value.player, target);
      if (remaining <= tolerance) return value;
      await steer(box, target.x - value.player.x, target.y - value.player.y, Math.min(1, remaining / 32));
      await delay(80);
    } while (Date.now() < end);
    throw new Error('Joystick navigation did not reach ' + JSON.stringify(target) + '; player=' + JSON.stringify(value.player));
  } finally { await endStick(); }
}
async function collideWithLeftWall(wall, expectedPhase) {
  const before = await snapshot();
  const contacts = before.renderer.collisionContacts;
  await beginStick(1, 0);
  try {
    const stopped = await waitState('actual Arcade wall contact', value =>
      value.phase === expectedPhase &&
      value.renderer.collisionContacts > contacts &&
      value.player.x >= wall.x - value.player.radius - 2, 8000);
    const limit = wall.x - stopped.player.radius + 1;
    await observe(320, value => {
      assert.equal(value.phase, expectedPhase);
      assert.ok(value.player.x <= limit, 'Player crossed the wall while holding the joystick');
      assert.ok(value.player.y > wall.y && value.player.y < wall.y + wall.height, 'Collision route missed the wall');
    });
    return { before: { x: before.player.x, y: before.player.y }, stopped: { x: stopped.player.x, y: stopped.player.y }, contactsBefore: contacts, contactsAfter: stopped.renderer.collisionContacts, maximumX: limit };
  } finally { await endStick(); }
}
function assertAudioPaused(value) {
  assert.equal(value.audio.paused, true, 'Audio port is not paused with the application');
  assert.equal(value.audio.activeMusic, 0, 'Music source survived a pause');
  assert.equal(value.audio.activeEffects, 0, 'Effect sources survived a pause');
}
function resourceCounts(value) {
  const keys = ['sceneCount', 'textureCount', 'actorViews', 'dynamicBodies', 'staticBodies', 'displayObjects', 'canvasCount'];
  return { ...Object.fromEntries(keys.map(key => [key, value.renderer[key]])), trackedListeners: value.input.trackedListeners };
}
function manualState(value) {
  return {
    phase: value.phase,
    player: { x: value.player.x, y: value.player.y, hp: value.player.hp, heroId: value.player.heroId, weaponId: value.player.weaponId },
    rewardCount: value.rewardCount,
    restoredIds: value.restoredIds,
    rewardedIds: value.rewardedIds,
  };
}
async function worldReady() {
  return waitState('world scene and one live player body', value =>
    value.phase === 'world' && value.modal === '' && value.renderer.activeScene === 'qualification-world' &&
    value.renderer.dynamicBodies === 1 && value.renderer.actorViews === 1 && value.renderer.canvasCount === 1);
}
async function arenaReady() {
  return waitState('arena scene with player and boss bodies', value =>
    value.phase === 'arena' && value.modal === '' && value.renderer.activeScene === 'qualification-arena' &&
    value.renderer.dynamicBodies === 2 && value.renderer.actorViews === 2);
}
async function screenshot(name) {
  const filename = name + '.png';
  await page.screenshot({ path: join(evidenceRoot, filename), fullPage: false, timeout: 5000 });
  evidence.screenshots.push(filename);
}

// Decode only the RGB/RGBA PNG forms produced by browser screenshots, using Node built-ins.
function pngStatistics(png) {
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let width, height, channels;
  const blocks = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset), type = png.toString('ascii', offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      assert.equal(data[8], 8, 'Screenshot must have 8-bit channels');
      assert.ok(data[9] === 2 || data[9] === 6, 'Screenshot must be RGB or RGBA');
      assert.equal(data[12], 0, 'Screenshot must be non-interlaced');
      channels = data[9] === 6 ? 4 : 3;
    }
    if (type === 'IDAT') blocks.push(data);
    offset += length + 12;
    if (type === 'IEND') break;
  }
  assert.ok(width > 0 && height > 0 && channels);
  const bytes = inflateSync(Buffer.concat(blocks)), stride = width * channels;
  assert.equal(bytes.length, (stride + 1) * height);
  let previous = Buffer.alloc(stride), offset = 0, min = 255, max = 0;
  const colors = new Set();
  const paeth = (a, b, c) => {
    const p = a + b - c, aa = Math.abs(p - a), bb = Math.abs(p - b), cc = Math.abs(p - c);
    return aa <= bb && aa <= cc ? a : bb <= cc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = bytes[offset++], row = Buffer.alloc(stride);
    assert.ok(filter <= 4);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0, b = previous[i], c = i >= channels ? previous[i - channels] : 0;
      const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? Math.floor((a + b) / 2) : paeth(a, b, c);
      row[i] = (bytes[offset++] + predictor) & 255;
    }
    for (let x = 0; x < width; x += 3) {
      const i = x * channels, r = row[i], g = row[i + 1], b = row[i + 2];
      if (colors.size < 4096) colors.add((r >> 3) + ',' + (g >> 3) + ',' + (b >> 3));
      const brightness = (r + g + b) / 3; min = Math.min(min, brightness); max = Math.max(max, brightness);
    }
    previous = row;
  }
  return { width, height, quantizedColors: colors.size, brightnessRange: max - min };
}

async function syntheticPointer(selector, type, id, point, primary = false) {
  await page.locator(selector).evaluate((element, event) => {
    element.dispatchEvent(new PointerEvent(event.type, {
      bubbles: true, cancelable: true, pointerId: event.id, pointerType: 'touch',
      isPrimary: event.primary, button: 0, buttons: event.type === 'pointerdown' ? 1 : 0,
      clientX: event.point.x, clientY: event.point.y,
    }));
  }, { type, id, point, primary });
}
async function retreatCycle() {
  const before = await worldReady(), entry = { x: before.player.x, y: before.player.y };
  assert.equal(before.view.canScout, true);
  await click('#interact');
  await waitState('scout panel', value => value.phase === 'scout' && value.modal === 'scout');
  await click('#enter-arena');
  await arenaReady();
  await click('#options');
  assertAudioPaused(await waitState('arena settings', value => value.modal === 'options'));
  await click('#retreat');
  await waitState('retreat result', value => value.phase === 'result' && value.result?.kind === 'retreat' && value.modal === '');
  await click('#interact');
  const after = await worldReady();
  samePoint(after.player, entry);
  assert.equal(after.rewardCount, before.rewardCount);
  assert.deepEqual(after.restoredIds, before.restoredIds);
  assert.deepEqual(after.rewardedIds, before.rewardedIds);
  return after;
}
async function shortBenchmark(preset, target, enemies) {
  const before = manualState(await worldReady());
  await click('#options');
  await click('#fps-' + target);
  await waitState('selected render FPS limit', value => value.fps === target && value.renderer.fpsLimit === target);
  await click('#report-open');
  await click('#benchmark-' + preset);
  const running = await waitState(preset + ' workload on the Arcade adapter', value =>
    value.benchmark === 'warmup' && value.phase === 'arena' &&
    value.enemies.length === enemies && value.renderer.dynamicBodies === enemies + 1 &&
    value.renderer.activeScene === 'qualification-arena' && value.movementMode === 'adapter');
  const advancing = await waitState('real benchmark physics steps', value =>
    value.benchmark === 'warmup' && value.renderer.physicsSteps >= running.renderer.physicsSteps + 5);
  assert.equal(advancing.renderer.fpsLimit, target);
  const activeReport = await report();
  assert.notEqual(activeReport.performance.status, 'completed');
  assert.equal(activeReport.performance.valid, false);
  assert.equal(activeReport.performance.withinProposedBudgets, false);
  assert.equal(activeReport.performance.profile.warmupMs, 30000);
  assert.equal(activeReport.performance.profile.durationMs, 600000);
  await click('#bench-stop');
  const stopped = await waitState('stopped benchmark and restored manual state', value => value.benchmark === 'stopped' && value.modal === 'report' && value.phase === before.phase);
  assert.deepEqual(manualState(stopped), before);
  assertAudioPaused(stopped);
  const stoppedReport = await report();
  assert.equal(stoppedReport.performance.status, 'stopped');
  assert.equal(stoppedReport.performance.valid, false);
  assert.equal(stoppedReport.performance.withinProposedBudgets, false);
  await click('#modal-close');
  await worldReady();
  return {
    preset, target, enemies: advancing.enemies.length, bodies: advancing.renderer.dynamicBodies,
    movementMode: advancing.movementMode, physicsStepsAdvanced: advancing.renderer.physicsSteps - running.renderer.physicsSteps,
    activePerformance: activeReport.performance, stoppedPerformance: stoppedReport.performance,
    manualStateRestored: true,
  };
}

try {
  browser = await webkit.launch({ headless: true, timeout: 30000, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1' } });
  evidence.browser = { engine: 'webkit', version: browser.version(), playwright: expectedBuild.versions.playwright };
  const context = await browser.newContext({
    viewport: evidence.context.viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'ru-RU', colorScheme: 'dark', reducedMotion: 'reduce',
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('console', message => { if (message.type() === 'error') evidence.consoleErrors.push(message.text()); });
  page.on('pageerror', error => evidence.pageErrors.push(error.message));
  page.on('crash', () => evidence.pageErrors.push('WebKit page crashed'));
  page.on('request', request => {
    if (evidence.network.requests.length < 200) evidence.network.requests.push({ method: request.method(), type: request.resourceType(), url: request.url() });
  });
  page.on('response', response => { if (response.status() >= 400) evidence.network.badResponses.push({ status: response.status(), url: response.url() }); });
  page.on('requestfailed', request => evidence.network.failedRequests.push({ url: request.url(), error: request.failure()?.errorText || 'unknown' }));
  let atlasHeld = false, atlasDelayUsed = false;
  const atlasGate = new Promise(resolveGate => { releaseAtlas = resolveGate; });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== baseURL.origin) {
      evidence.network.remoteRequests.push(url.href);
      await route.abort('blockedbyclient');
      return;
    }
    if (!atlasDelayUsed && url.pathname.endsWith('/actors/technical-atlas.svg')) {
      atlasDelayUsed = true; atlasHeld = true;
      const start = Date.now();
      await Promise.all([delay(150), atlasGate]);
      evidence.observations.startupAtlasDelayMs = Date.now() - start;
      atlasHeld = false;
    }
    await route.continue();
  });

  await stage('delayed preload survives startup pageshow, blur, and focus', async () => {
    assert.equal(expectedBuild.sourceSha, sourceSha);
    assert.equal(expectedBuild.sourceTree, sourceTree);
    if (process.env.QUALIFY_SOURCE_SHA) assert.equal(expectedBuild.sourceSha, process.env.QUALIFY_SOURCE_SHA);
    await page.goto(baseURL.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const interceptDeadline = Date.now() + 8000;
    while (!atlasHeld && Date.now() < interceptDeadline) { checkBudget(); await delay(30); }
    assert.equal(atlasHeld, true, 'Technical atlas was not intercepted during preload');
    const before = await snapshot();
    assert.equal(before.ready, false);
    assert.equal(before.started, false);
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    releaseAtlas();
    const ready = await waitState('normal ready button after lifecycle injection', value =>
      value.ready && value.renderer?.ready && !value.started && !value.background, 20000);
    assert.equal(ready.tick, 0, 'Simulation advanced before the real start action');
    assertAudioPaused(ready);
    assert.equal(await page.locator('#start').isEnabled(), true);
    assert.deepEqual(ready.build, expectedBuild, 'Bundled metadata differs from this build');
    await click('#start');
    const started = await waitState('real start action and active simulation', value =>
      value.started && !value.background && value.tick >= 3 && value.renderer.physicsSteps >= 3);
    const audio = await waitState('headless audio policy outcome', value => ['running', 'blocked', 'unavailable'].includes(value.audio.status));
    evidence.observations.startAudio = { status: audio.audio.status, audibility: 'not asserted' };
    assert.equal(started.movementMode, 'adapter');
    assert.equal(started.renderer.canvasCount, 1);
    assert.ok(started.renderer.canvasWidth > 0 && started.renderer.canvasHeight > 0);
    assert.equal(await page.locator('#start-screen').isVisible(), false);
    const clip = { x: 320, y: 155, width: 290, height: 115 };
    const pixels = pngStatistics(await page.screenshot({ clip, timeout: 5000 }));
    assert.ok(pixels.quantizedColors > 8 && pixels.brightnessRange > 15, 'Central canvas region appears blank');
    evidence.observations.nonblankCanvas = { clip, ...pixels };
    evidence.observations.startup = { normalNavigation: true, injectedEvents: ['pageshow(persisted=false)', 'blur', 'focus'], startedByActualButton: true };
    await screenshot('world');
  });

  await stage('outside-battle equipment and actual 30/60 renderer limits', async () => {
    await click('#options');
    assertAudioPaused(await waitState('paused options panel', value => value.modal === 'options'));
    await click('[data-weapon="staff"]');
    await waitState('staff equipped outside combat', value => value.phase === 'world' && value.view.weapon.id === 'staff' && value.player.weaponId === 'staff');
    await click('#fps-30');
    await waitState('30 FPS render limit', value => value.fps === 30 && value.renderer.fpsLimit === 30);
    await click('#fps-60');
    await waitState('60 FPS render limit', value => value.fps === 60 && value.renderer.fpsLimit === 60);
    await click('#modal-close');
    await worldReady();
    await screenshot('weapon');
  });

  let entryPoint;
  let encounterId;
  let firstRewardCount;
  await stage('actual joystick wall collision and voluntary scout transition', async () => {
    const initial = await worldReady();
    const wall = initial.content.world.walls[0], encounter = initial.content.encounters[0];
    assert.deepEqual(wall, { x: 520, y: 210, width: 90, height: 220 });
    evidence.observations.worldCollision = await collideWithLeftWall(wall, 'world');
    const stopped = await snapshot();
    assert.ok(stopped.player.x <= 503);
    await goTo({ x: stopped.player.x, y: wall.y - 55 });
    await goTo({ x: encounter.x, y: wall.y - 55 });
    await goTo({ x: encounter.x, y: encounter.y });
    const atGate = await worldReady();
    assert.equal(atGate.view.canScout, true);
    encounterId = atGate.view.encounter.id;
    firstRewardCount = atGate.rewardCount;
    await click('#interact');
    const panel = await waitState('scout panel before voluntary entry', value => value.phase === 'scout' && value.modal === 'scout');
    assert.deepEqual(await page.evaluate(() => ({
      game: document.querySelector('#game').inert,
      controls: document.querySelector('#game-controls').inert,
      header: document.querySelector('.topbar').inert,
    })), { game: true, controls: true, header: true });
    await page.keyboard.down('ArrowRight');
    try {
      await observe(320, value => { samePoint(value.player, panel.player); assert.equal(value.tick, panel.tick); assertAudioPaused(value); });
    } finally { await page.keyboard.up('ArrowRight'); }
    await click('#decline-arena');
    const declined = await worldReady();
    samePoint(declined.player, panel.player);
    assert.equal(declined.rewardCount, firstRewardCount);
    await click('#interact');
    const scouting = await waitState('second voluntary scout', value => value.phase === 'scout' && value.modal === 'scout');
    entryPoint = { x: scouting.player.x, y: scouting.player.y };
    await click('#enter-arena');
    const entered = await arenaReady();
    assert.deepEqual(entered.returnPoint, entryPoint);
    await screenshot('arena');
  });

  await stage('synthetic pointer ownership — not physical multitouch', async () => {
    const before = await snapshot(), box = await joystickBox();
    const point = stickPoint(box, 1, 0);
    const action = await page.locator('#ability1').boundingBox();
    assert.ok(action);
    const actionPoint = { x: action.x + action.width / 2, y: action.y + action.height / 2 };
    await syntheticPointer('#joystick', 'pointerdown', 7001, point, true);
    await syntheticPointer('#ability1', 'pointerdown', 7002, actionPoint);
    const active = await waitState('simultaneous synthetic move and ability', value =>
      value.input.pointerActive && value.view.cooldowns.ability1 > 0 && distance(value.player, before.player) > 5);
    await syntheticPointer('#joystick', 'pointercancel', 7002, point);
    await observe(160, value => assert.equal(value.input.pointerActive, true, 'Unrelated pointer cancel cleared the joystick'));
    await syntheticPointer('#ability1', 'pointerup', 7002, actionPoint);
    await syntheticPointer('#joystick', 'pointercancel', 7001, point, true);
    const released = await waitState('own pointer cancellation', value => !value.input.pointerActive);
    await observe(240, value => samePoint(value.player, released.player, 0.5));
    evidence.observations.syntheticPointers = {
      method: 'DOM PointerEvent dispatch, not physical multitouch',
      movePointer: 7001, abilityPointer: 7002,
      simultaneousMoveAndSkill: active.view.cooldowns.ability1 > 0,
      unrelatedCancelPreservedMovement: true, ownCancelStoppedMovement: true,
    };
  });

  await stage('arena Arcade wall blocks a real dodge', async () => {
    const value = await snapshot(), wall = value.content.arena.walls[0];
    assert.deepEqual(wall, { x: 510, y: 290, width: 80, height: 150 });
    evidence.observations.arenaCollision = await collideWithLeftWall(wall, 'arena');
    const before = await snapshot();
    assert.ok(before.player.x <= 493 && before.player.facing.x > 0.95);
    await click('#dodge');
    await waitState('dodge consumed by real action button', current => current.view.cooldowns.dodge > 0);
    await observe(320, current => assert.ok(current.player.x <= 493, 'Dodge crossed the arena wall'));
    const after = await snapshot();
    assert.ok(after.renderer.collisionContacts > before.renderer.collisionContacts);
    evidence.observations.dodge = { wallMaximumX: 493, afterX: after.player.x, collisionContactsAdvanced: after.renderer.collisionContacts - before.renderer.collisionContacts };
    await goTo({ x: after.player.x, y: wall.y + wall.height + 70 });
    await goTo({ x: wall.x + wall.width + 70, y: wall.y + wall.height + 70 });
  });

  await stage('actual autoattacks, action buttons, victory, restoration, and return', async () => {
    let value = await snapshot();
    const fightEnd = Math.min(deadline, Date.now() + 45000);
    let abilityClicks = 0;
    do {
      value = await snapshot();
      if (value.phase === 'result') break;
      assert.equal(value.phase, 'arena');
      for (const id of ['ability1', 'ability2']) {
        if (value.view.cooldowns[id] <= 0.01 && await page.locator('#' + id).isEnabled()) {
          await click('#' + id);
          abilityClicks++;
          value = await snapshot();
          if (value.phase === 'result') break;
        }
      }
      await delay(100);
    } while (Date.now() < fightEnd);
    value = await snapshot();
    assert.equal(value.phase, 'result', 'Bounded real fight did not finish');
    assert.equal(value.result?.kind, 'victory', 'The played encounter was not won');
    assert.equal(value.result.encounterId, encounterId);
    assert.equal(value.result.firstClear, true);
    assert.equal(value.rewardCount, firstRewardCount + 1);
    assert.deepEqual(value.restoredIds, [encounterId]);
    assert.deepEqual(value.rewardedIds, [encounterId]);
    assert.deepEqual(value.returnPoint, entryPoint);
    assert.ok(abilityClicks > 0, 'No actual ability button was used during the fight');
    const attacks = [...seenEvents.values()].filter(event => event.type === 'attack' && event.sourceId === 'player');
    assert.ok(attacks.length > 0, 'No actual player autoattack was observed');
    evidence.observations.combat = { result: value.result, actualAbilityClicks: abilityClicks, observedAutoattacks: attacks.length, rewardCount: value.rewardCount, returnPoint: entryPoint };
    await click('#interact');
    const returned = await worldReady();
    samePoint(returned.player, entryPoint);
    assert.equal(returned.rewardCount, firstRewardCount + 1);
    assert.deepEqual(returned.restoredIds, [encounterId]);
  });


  await stage('durable victory survives reload and replay cannot award it twice', async () => {
    const saved = await worldReady();
    const expected = {
      rewardCount: saved.rewardCount, restoredIds: saved.restoredIds, rewardedIds: saved.rewardedIds,
      weapon: saved.player.weaponId, hero: saved.player.heroId, fps: saved.fps,
    };
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
    const loaded = await waitState('saved world ready after a real page reload', value =>
      value.ready && value.renderer?.ready && !value.started && value.phase === 'world', 20000);
    assert.deepEqual(loaded.build, expectedBuild);
    assert.equal(loaded.rewardCount, expected.rewardCount);
    assert.deepEqual(loaded.restoredIds, expected.restoredIds);
    assert.deepEqual(loaded.rewardedIds, expected.rewardedIds);
    assert.equal(loaded.player.weaponId, expected.weapon);
    assert.equal(loaded.player.heroId, expected.hero);
    assert.equal(loaded.fps, expected.fps);
    samePoint(loaded.player, entryPoint);
    await click('#start');
    await worldReady();
    await click('#interact');
    await waitState('restored encounter remains enterable', value => value.modal === 'scout' && value.phase === 'scout');
    await click('#enter-arena');
    await arenaReady();
    await goTo({ x: 440, y: 510 });
    await goTo({ x: 660, y: 510 });
    const fightEnd = Math.min(deadline, Date.now() + 45000);
    let value;
    do {
      value = await snapshot();
      if (value.phase === 'result') break;
      assert.equal(value.phase, 'arena');
      for (const id of ['ability1', 'ability2']) {
        if (value.view.cooldowns[id] <= 0.01 && await page.locator('#' + id).isEnabled()) {
          await click('#' + id);
          value = await snapshot();
          if (value.phase === 'result') break;
        }
      }
      await delay(100);
    } while (Date.now() < fightEnd);
    value = await snapshot();
    assert.equal(value.phase, 'result', 'The replay fight did not finish in its budget');
    assert.equal(value.result?.kind, 'victory');
    assert.equal(value.result.firstClear, false, 'A saved first clear was awarded again');
    assert.equal(value.rewardCount, expected.rewardCount);
    assert.deepEqual(value.restoredIds, expected.restoredIds);
    assert.deepEqual(value.rewardedIds, expected.rewardedIds);
    await click('#interact');
    const after = await worldReady();
    samePoint(after.player, entryPoint);
    evidence.observations.persistence = {
      method: 'Actual page reload in the same browser context, followed by a second played victory',
      before: expected,
      after: { rewardCount: after.rewardCount, restoredIds: after.restoredIds, rewardedIds: after.rewardedIds },
      operatingSystemKill: false, actualDiskDurability: 'not asserted',
    };
  });

  let warmedResources;
  await stage('twenty enter, retreat, and return cycles retain stable resources', async () => {
    const warmed = await retreatCycle();
    warmedResources = resourceCounts(warmed);
    const transitions = warmed.renderer.transitions;
    const cycles = [];
    for (let index = 0; index < 20; index++) {
      const value = await retreatCycle();
      const counts = resourceCounts(value);
      assert.deepEqual(counts, warmedResources, 'Resources grew after retreat cycle ' + (index + 1));
      assert.equal(value.renderer.transitions, transitions + (index + 1) * 2);
      cycles.push({ cycle: index + 1, transitions: value.renderer.transitions, ...counts });
    }
    evidence.observations.transitions = { warmupCycles: 1, measuredCycles: 20, baseline: warmedResources, cycles };
  });

  await stage('synthetic blur clears held input and focus needs a fresh action', async () => {
    const before = await worldReady();
    await beginStick(0, 1);
    await page.keyboard.down('ArrowDown');
    await waitState('held real inputs produce movement', value => value.input.pointerActive && value.input.keys > 0 && distance(value.player, before.player) > 8);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const blurred = await waitState('held inputs cleared on blur', value => value.background && !value.input.pointerActive && value.input.keys === 0 && value.input.pending === 0);
    await observe(240, value => { samePoint(value.player, blurred.player); assert.equal(value.tick, blurred.tick); assertAudioPaused(value); });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const focused = await waitState('focus resumes without stale input', value => !value.background && !value.input.pointerActive && value.input.keys === 0);
    await observe(240, value => samePoint(value.player, focused.player, 0.5));
    await endStick();
    await page.keyboard.up('ArrowDown');
    const freshPoint = { x: focused.player.x, y: focused.player.y - 25 };
    const moved = await goTo(freshPoint, { tolerance: 4 });
    assert.ok(distance(moved.player, focused.player) > 8, 'A fresh real input did not resume movement');
    await goTo(entryPoint);
    evidence.observations.lifecycle = { injection: ['blur', 'focus'], pointerAndKeyboardCleared: true, hiddenTimeNotSimulated: true, staleHoldDidNotResume: true, freshMouseInputMoved: true, pausedAudioSources: 0 };
  });

  await stage('short normal and stress benchmark wiring without performance PASS', async () => {
    const normal = await shortBenchmark('normal', 30, 1);
    const stress = await shortBenchmark('stress', 60, 6);
    evidence.observations.benchmarks = [normal, stress];
    assert.deepEqual(resourceCounts(await worldReady()), warmedResources, 'Benchmark cleanup retained additional resources');
  });

  await stage('portrait layout stays within the viewport', async () => {
    await page.setViewportSize({ width: 393, height: 852 });
    await waitState('portrait canvas resize', value => value.renderer.canvasWidth === 393 && value.renderer.canvasHeight === 852);
    const layout = await page.evaluate(() => {
      const width = innerWidth, height = innerHeight;
      const controls = ['joystick', 'ability1', 'ability2', 'dodge', 'interact', 'swap', 'options'].map(id => {
        const element = document.getElementById(id), rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return { id, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height, centerHit: !!hit && (hit === element || element.contains(hit)) };
      });
      return {
        width, height, controls,
        root: { scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight },
        body: { scrollWidth: document.body.scrollWidth, scrollHeight: document.body.scrollHeight },
      };
    });
    assert.equal(layout.width, 393); assert.equal(layout.height, 852);
    for (const root of [layout.root, layout.body]) {
      assert.ok(root.scrollWidth <= layout.width + 1, 'Horizontal root overflow');
      assert.ok(root.scrollHeight <= layout.height + 1, 'Vertical root overflow');
    }
    for (const control of layout.controls) {
      assert.ok(control.width > 0 && control.height > 0 && control.left >= -1 && control.top >= -1 && control.right <= layout.width + 1 && control.bottom <= layout.height + 1,
        'Control outside the portrait viewport: ' + control.id);
      assert.equal(control.centerHit, true, 'Control is covered at its center: ' + control.id);
    }
    evidence.observations.portrait = layout;
    await screenshot('portrait');
  });

  const finalSnapshot = await snapshot();
  assert.deepEqual(finalSnapshot.build, expectedBuild);
  assertNetwork();
  evidence.observations.finalSnapshot = finalSnapshot;
  evidence.observations.finalReport = await report();
  evidence.outcome = 'passed';
  evidence.elapsedMs = Date.now() - startedAt;
  evidence.completedAt = new Date().toISOString();
  writeFileSync(join(evidenceRoot, 'smoke-report.json'), JSON.stringify(evidence, null, 2) + '\n');
  console.log('WebKit smoke passed for ' + expectedBuild.sourceSha + ' in ' + evidence.elapsedMs + ' ms. Physical-device acceptance remains separate.');
} catch (error) {
  releaseAtlas();
  evidence.outcome = 'failed';
  evidence.failedStage = currentStage;
  evidence.error = { name: error.name, message: error.message, stack: error.stack };
  evidence.elapsedMs = Date.now() - startedAt;
  evidence.lastSnapshot = lastSnapshot;
  evidence.lastReport = lastReport;
  if (page && !page.isClosed()) {
    try {
      evidence.failureState = await bounded(page.evaluate(() => ({
        snapshot: window.restoreFixture?.snapshot(),
        report: window.restoreFixture?.report(),
        viewport: { width: innerWidth, height: innerHeight },
      })), 3000, 'Failure diagnostics');
    } catch (captureError) { evidence.failureCaptureError = captureError.message; }
    try {
      await page.screenshot({ path: join(evidenceRoot, 'failure.png'), fullPage: false, timeout: 3000 });
      evidence.screenshots.push('failure.png');
    } catch (captureError) { evidence.failureScreenshotError = captureError.message; }
  }
  writeFileSync(join(evidenceRoot, 'smoke-report.json'), JSON.stringify(evidence, null, 2) + '\n');
  console.error('FAIL ' + currentStage + ': ' + error.message);
  process.exitCode = 1;
} finally {
  releaseAtlas();
  if (page && heldMouse) await page.mouse.up().catch(() => {});
  if (browser) await browser.close();
}
