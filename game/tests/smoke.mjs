import { showRosterModels, openHero, chooseEquipment, chooseCostume, openParty, receiveKit } from './ui-actions.mjs';
import {assertReleaseLabel} from './release-check.mjs';
import {cancelledPreview} from './preview-requests.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';
import { WORLD_ASSETS } from '../test-build/world-assets.js';
import { assertTerrainArt } from './terrain-render-check.mjs';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { assertActorArt, assertActorAttachment } from './actor-render-check.mjs';
import { assertMeadowArt } from './meadow-render-check.mjs';
import { beginMotionVideo, finishMotionVideo } from './video-evidence.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = join(packageRoot, 'evidence');
mkdirSync(evidenceRoot, { recursive: true });
const baseURL = new URL(process.env.GAME_BASE_URL || 'http://127.0.0.1:4173/restore-public/game/');
assert.equal(baseURL.pathname, '/restore-public/game/');
const pilotURL = new URL(baseURL); pilotURL.searchParams.set('art', 'pilot');
const moduleIds = WORLD_ASSETS.map(asset => asset.id).sort();
let navigationURL = baseURL.href;
const expectedBuild = JSON.parse(readFileSync(join(packageRoot, 'public/build-info.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: packageRoot, encoding: 'utf8' }).trim();
assert.equal(expectedBuild.sourceSha, git('rev-parse', 'HEAD'));
assert.equal(expectedBuild.sourceTree, git('rev-parse', 'HEAD^{tree}'));
if (process.env.GAME_SOURCE_SHA) assert.equal(expectedBuild.sourceSha, process.env.GAME_SOURCE_SHA);
if (process.env.GAME_BASE_SHA) assert.equal(expectedBuild.baseSha, process.env.GAME_BASE_SHA);

const startedAt = Date.now(), deadline = startedAt + 240000;
const evidence = {
  schema: 1, kind: 'real-game-WebKit-mobile-journey', status: 'running', source: expectedBuild,
  baseURL: baseURL.href, browser: null,
  context: { viewport: { width: 956, height: 440 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, LIBGL_ALWAYS_SOFTWARE: '1' },
  limits: {
    browserBudgetMs: 240000,
    scope: 'Baseline boot then one opt-in art pilot journey, a real replay, interrupted recovery, matched restoration views, two opposite boundary contacts and both river bypasses, real full/.4-stick travel, and bounded continuous gait video with opposite-contact captures for both representative bodies. Foot slip is measured, not claimed absent.',
    input: 'Movement uses native Playwright mouse input on the visible joystick; battle actions use keyboard and visible buttons. Aim cancellation dispatches explicitly labelled synthetic touch PointerEvents to the real controls.',
    stateAccess: 'Only read-only restoreGame.snapshot and DOM/platform inspection. No state seeding, direct core commands, artificial victory, or save modification.',
    actorArt: 'Actual image transforms, trim anchors, independent weapon changes, joystick facing, and rendered pose samples. Numerical attachment checks do not prove that the authored hand pixels or animation look correct.',
    physical: 'Not a physical iPhone, multitouch, process-kill, eviction, sustained FPS, heat, battery, or product acceptance test.',
    offlineAndUpdates: 'Real service-worker control is required here; separate platform smoke owns offline launch and waiting-update behavior.'
  },
  checks: [], observations: {}, screenshots: [], navigations: [],
  network: { requests: [], remoteRequests: [], badResponses: [], failedRequests: [], expectedNavigationAborts: [], expectedPreviewAborts: [] },
  consoleErrors: [], pageErrors: [], unexpectedNavigations: []
};
let browser, context, page, lastSnapshot = null, currentStage = 'initialization';
let navigationUntil = 0, heldMouse = false, closing = false;
const actorSamples = new Map();
let actorSnapshots = 0;
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const point = p => ({ x: p.x, y: p.y });
function budget() { assert.ok(Date.now() < deadline, 'Smoke exceeded 240-second browser budget at ' + currentStage); }
function assertClean() {
  assert.deepEqual(evidence.consoleErrors, [], 'Unexpected browser console error');
  assert.deepEqual(evidence.pageErrors, [], 'Unexpected browser runtime error');
  assert.deepEqual(evidence.unexpectedNavigations, [], 'Unexpected navigation');
  assert.deepEqual(evidence.network.remoteRequests, [], 'Unexpected remote dependency');
  assert.deepEqual(evidence.network.badResponses, [], 'HTTP resource error');
  assert.deepEqual(evidence.network.failedRequests, [], 'Unexpected failed request');
}
async function snapshot() {
  budget(); assertClean();
  let value;
  try { value = await page.evaluate(() => window.restoreGame?.snapshot() ?? null); }
  catch (error) {
    if (Date.now() <= navigationUntil && /execution context|context was destroyed|navigation|target closed/i.test(String(error))) return null;
    throw error;
  }
  if (!value) { assert.ok(Date.now() <= navigationUntil, 'Read-only game diagnostics disappeared outside navigation'); return null; }
  lastSnapshot = value;
  assert.equal(value.error, null, 'Application reported an error: ' + JSON.stringify(value.error));
  if (value.renderer) assert.equal(value.renderer.contextLost, false, 'WebGL context was lost');
  if (value.ready && value.renderer?.art?.mode === 'pilot') {
    const art = assertActorArt(value); actorSnapshots++;
    assertMeadowArt(value); assertTerrainArt(value);
    for (const sample of [...art.views, ...art.observed]) {
      const key = [sample.actorId, sample.bodyId, sample.pose, sample.weaponId, sample.mirrored, sample.weaponFront].join('/');
      if (!actorSamples.has(key)) actorSamples.set(key, { ...sample, errors: assertActorAttachment(sample) });
    }
  }
  return value;
}
async function waitState(description, predicate, timeout = 7000) {
  const end = Math.min(deadline, Date.now() + timeout);
  do {
    const value = await snapshot();
    if (value && predicate(value)) return value;
    await delay(65);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + description + '; phase=' + lastSnapshot?.phase + ', player=' + JSON.stringify(lastSnapshot?.player) + ', saving=' + lastSnapshot?.saving);
}
async function observe(ms, predicate) {
  const end = Date.now() + ms;
  do { const value = await snapshot(); assert.ok(value); predicate(value); await delay(70); } while (Date.now() < end);
}
async function stage(name, action) {
  budget(); currentStage = name; const before = Date.now();
  await action(); assertClean();
  evidence.checks.push({ name, outcome: 'passed', elapsedMs: Date.now() - before });
  console.log('PASS ' + name);
}
async function click(selector) { budget(); await page.locator(selector).click({ timeout: 6000 }); }
function samePoint(actual, expected, tolerance = 0.1) {
  assert.ok(distance(actual, expected) <= tolerance, 'Return point changed: ' + JSON.stringify({ actual: point(actual), expected, tolerance }));
}
async function worldReady(timeout = 7000) {
  return waitState('ready world and live Arcade body', value => value.ready && value.phase === 'world' && !value.saving && !value.paused && value.renderer?.activeScene === 'game-world' && value.renderer.canvasCount === 1 && value.renderer.dynamicBodies === 1, timeout);
}
async function arenaReady() {
  const value = await waitState('arena with active saved session and real Arcade actors', value => value.ready && value.phase === 'arena' && !value.saving && !value.paused && value.progress.session && value.renderer?.activeScene === 'game-arena' && value.renderer.dynamicBodies === value.enemies.length + 1);
  assert.equal(value.renderer.art.arena, value.view.encounter.arenaId, 'Painted arena layer does not match the real encounter');
  await page.locator('#retreat').waitFor({ state: 'visible', timeout: 5000 });
  return value;
}
async function screenshot(name) {
  const scene = !name.startsWith('actor-');
  const file = 'game-' + name + (scene ? '.jpg' : '.png');
  // Attachment comparisons need the entire actor and weapon, not three duplicate
  // full-scene backgrounds. Matched restoration captures still retain full views.
  const clip = name.startsWith('actor-') ? actorClip() : undefined;
  await page.screenshot({ path: join(evidenceRoot, file), clip, ...(scene ? {type:'jpeg',quality:72} : {}), fullPage: false, timeout: 5000 }); evidence.screenshots.push(file);
  return file;
}
function screenPoint(value, point) {
  const camera=value.renderer.art.camera,viewport=page.viewportSize();
  return{x:(point.x-camera.scrollX-viewport.width/2)*camera.zoom+viewport.width/2,
    y:(point.y-camera.scrollY-viewport.height/2)*camera.zoom+viewport.height/2};
}
function actorClip() {
  const viewport = page.viewportSize();
  const feet=screenPoint(lastSnapshot,paintedPlayer(lastSnapshot).rootPoint);
  return { x: Math.floor(Math.max(0,Math.min(viewport.width-270,feet.x-120))),
    y: Math.floor(Math.max(0,Math.min(viewport.height-260,feet.y-180))), width: 270, height: 260 };
}
function assertPilotArt(value) {
  const art = value.renderer?.art;
  assert.ok(art, 'Read-only world art diagnostics missing');
  assert.equal(art.mode, 'pilot'); assert.equal(art.ready, true);
  assert.deepEqual([...art.loaded].sort(), moduleIds); assert.deepEqual(art.missing, []);
  assert.equal(art.bridge, value.progress.restoredIds.includes('old-bridge') ? 'restored' : 'ruined');
  assert.equal(art.workshop, value.progress.restoredIds.includes('old-forge') ? 'restored' : 'ruined');
  for (const key of ['scrollX', 'scrollY', 'zoom']) assert.ok(Number.isFinite(art.camera[key]), 'Invalid art camera ' + key);
  assert.ok(art.camera.zoom > 0);
  return art;
}
async function settledWorld() {
  await worldReady();
  let previous, stable = 0;
  return waitState('stationary world camera for art evidence', value => {
    if (value.phase !== 'world' || value.saving || value.paused || value.controls.pointerActive) return false;
    const camera = assertPilotArt(value).camera;
    const still = previous && Math.abs(camera.scrollX - previous.scrollX) < 0.03 && Math.abs(camera.scrollY - previous.scrollY) < 0.03 && Math.abs(camera.zoom - previous.zoom) < 0.00001;
    stable = still ? stable + 1 : 0; previous = { ...camera };
    return stable >= 3;
  }, 5000);
}
async function captureRestoration(place, variant, match = null) {
  await endStick();
  const originalViewport = page.viewportSize();
  const frames = {};
  for (const [orientation, viewport] of Object.entries({ landscape: evidence.context.viewport, portrait: { width: 440, height: 956 } })) {
    await page.setViewportSize(viewport);
    const value = await settledWorld(), art = assertPilotArt(value);
    assert.equal(art[place], variant, 'Wrong rendered restoration variant at capture');
    if (match) {
      samePoint(value.player, match[orientation].player);
      assert.equal(value.player.heroId, match[orientation].heroId);
      assert.equal(value.player.weaponId, match[orientation].weaponId);
      assert.ok(Math.abs(art.camera.scrollX - match[orientation].camera.scrollX) < 0.5, 'Before/after camera X differs');
      assert.ok(Math.abs(art.camera.scrollY - match[orientation].camera.scrollY) < 0.5, 'Before/after camera Y differs');
      assert.ok(Math.abs(art.camera.zoom - match[orientation].camera.zoom) < 0.00001, 'Before/after zoom differs');
    }
    const layout = await visibleBounds(['#joystick', '#collection-open', '#hero-vanguard', '#hero-ranger', '#hero-warden', '#explore', '#settings-open']);
    if(place==='workshop'&&variant==='restored') {
      const actions=await visibleBounds(['#explore','#workshop-open']);
      for(const control of actions.controls)assert.ok(control.width>=200&&control.height>=56,'Restored workshop squeezed a world action: '+JSON.stringify(control));
      const [scout,workshop]=actions.controls;assert.ok(scout.y+scout.height<=workshop.y+.5||workshop.y+workshop.height<=scout.y+.5,'World actions overlap');
      const hits=await page.evaluate(()=>['explore','workshop-open'].every(id=>{const el=document.getElementById(id),r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));assert.equal(hits,true,'World action target covered');
      evidence.observations.worldActionTargets??={};evidence.observations.worldActionTargets[orientation]=actions;
    }
    const rootScroll = await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, scrollX, scrollY,
      scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
    }));
    assert.ok(rootScroll.scrollWidth <= rootScroll.width + 1 && rootScroll.scrollHeight <= rootScroll.height + 1, 'World view introduced root overflow');
    assert.equal(rootScroll.scrollX, 0); assert.equal(rootScroll.scrollY, 0);
    const shot = `art-${place}-${variant}-${orientation}`;
    const file=await screenshot(shot);
    frames[orientation] = { player: point(value.player), heroId: value.player.heroId, weaponId: value.player.weaponId, camera: { ...art.camera }, art: { ...art }, layout, rootScroll, screenshot: file };
  }
  await page.setViewportSize(originalViewport); await settledWorld();
  evidence.observations.art ??= {};
  evidence.observations.art[place + '-' + variant] = frames;
  return frames;
}
async function visibleBounds(selectors) {
  const result = await page.evaluate(list => {
    const viewport = { width: innerWidth, height: innerHeight };
    return { viewport, controls: list.map(selector => {
      const el = document.querySelector(selector); if (!el) return { selector, missing: true };
      const box = el.getBoundingClientRect(), style = getComputedStyle(el);
      return { selector, visible: box.width > 0 && box.height > 0 && style.display !== 'none' && style.visibility !== 'hidden', x: box.x, y: box.y, width: box.width, height: box.height };
    }) };
  }, selectors);
  for (const control of result.controls) {
    assert.equal(control.visible, true, 'Control is not visible: ' + control.selector);
    assert.ok(control.x >= -1 && control.y >= -1 && control.x + control.width <= result.viewport.width + 1 && control.y + control.height <= result.viewport.height + 1, 'Control extends outside viewport: ' + JSON.stringify(control));
  }
  return result;
}
async function beginStick(dx, dy, strength = 1) {
  assert.equal(heldMouse, false, 'Previous joystick hold was not released');
  const box = await page.locator('#joystick').boundingBox(); assert.ok(box && box.width > 0);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); heldMouse = true;
  await steer(box, dx, dy, strength); return box;
}
async function steer(box, dx, dy, strength = 1) {
  const sx = 0.72 * (dx - dy), sy = 0.36 * (dx + dy), length = Math.hypot(sx, sy);
  await page.mouse.move(box.x + box.width / 2 + (length ? sx / length * box.width * 0.4 * strength : 0), box.y + box.height / 2 + (length ? sy / length * box.width * 0.4 * strength : 0));
}
async function endStick() { if (heldMouse) { await page.mouse.up(); heldMouse = false; } }
function paintedPlayer(value) {
  const view = assertActorArt(value).views.find(actor => actor.actorId === 'player');
  assert.ok(view); return view;
}
async function exerciseWeaponFacing(weaponId) {
  const before = await worldReady(), start = point(before.player);
  for (const direction of [
    { x: -1, y: 0, mirrored: true, front: false },
    { x: 0, y: -1, mirrored: false, front: false },
    { x: 0, y: 1, mirrored: true, front: true },
    { x: 1, y: 0, mirrored: false, front: true },
  ]) {
    await beginStick(direction.x, direction.y);
    try {
      await waitState('real walk facing for independent ' + weaponId, value => {
        const view = paintedPlayer(value);
        return value.phase === 'world' && value.player.pose === 'walk' && view.mirrored === direction.mirrored && view.weaponFront === direction.front;
      });
      await observe(400, value => {
        const view = paintedPlayer(value);
        assert.equal(view.weaponId, weaponId); assert.equal(view.mirrored, direction.mirrored); assert.equal(view.weaponFront, direction.front);
        assert.equal(value.phase, 'world'); assert.ok(distance(value.player, start) < 220, 'Short actor proof left the safe starting area');
      });
    } finally { await endStick(); }
    // Each directional proof has the same real starting point. Accumulating
    // two 400ms wall-clock strokes also accumulated native input/observation
    // latency and could leave the 220-unit fixture despite unchanged speed.
    // Return through the production joystick; retain every original assertion,
    // observation interval and deadline, with no state seeding or teleport.
    await goTo(start,24); await settledWorld();
    await goTo(start,3,10000,.1); const returned = await settledWorld();
    assert.ok(distance(returned.player,start)<=7,'Facing proof did not return to its real anchor');
    (evidence.observations.facingRoutes ??= []).push({weaponId,direction,start,returned:point(returned.player),steps:returned.clock.steps});
  }
  return settledWorld();
}
async function captureTravelPace(bodyId, orientation) {
  const samples=[];
  for(const strength of [1,.4]) {
    await goTo({x:100,y:380}); await settledWorld();
    const box=await beginStick(1,0);await steer(box,1,0,strength);
    let sampleError;
    try {
      const before=await waitState('real joystick travel started',v=>v.phase==='world'&&v.player.pose==='walk'&&v.player.x>108&&v.controls.pointerActive);
      const after=await waitState('half second of real world travel',v=>v.clock.steps-before.clock.steps>=30,2500);
      assert.equal(after.phase,'world');assert.equal(after.controls.pointerActive,true);
      assert.ok(after.player.x<440,'Pace sample reached an obstacle');
      // Integer pointer positions can rotate this isometric +x command slightly.
      assert.ok(Math.abs(after.player.y-before.player.y)<distance(before.player,after.player)*.03,'Pace sample left its clear travel direction');
      const seconds=(after.clock.steps-before.clock.steps)/60,unitsPerSecond=distance(before.player,after.player)/seconds;
      const hero=DEFAULT_CONTENT.heroes.find(h=>h.id===before.player.heroId);assert.ok(hero);
      const relativeToBaseline=unitsPerSecond/(hero.speed*strength);
      // Real mouse coordinates are quantized. The old .4-stick receipt was
      // 68.48 rather than70u/s; a narrow 5% envelope still distinguishes 1.5x.
      assert.ok(relativeToBaseline>1.425&&relativeToBaseline<1.575,'Exploration did not gain the intended practical pace');
      samples.push({strength,box,seconds,unitsPerSecond,relativeToBaseline,bodyId,orientation,
        before:{steps:before.clock.steps,player:point(before.player),view:paintedPlayer(before)},
        after:{steps:after.clock.steps,player:point(after.player),view:paintedPlayer(after)}});
    } catch(error){sampleError=error;throw error;}
    finally {try {await endStick();} catch(error){if(!sampleError)throw error;}}
  }
  assert.ok(samples[1].unitsPerSecond<samples[0].unitsPerSecond*.45,'Small-stick precision was lost');
  evidence.observations.travelPace??={};evidence.observations.travelPace[bodyId]=samples;
}
async function captureAlternatingGait(bodyId, orientation) {
  await goTo({ x: 200, y: 380 });
  const originalViewport=page.viewportSize();
  if(orientation==='portrait')await page.setViewportSize({width:440,height:956});
  await settledWorld();
  const motion=await beginMotionVideo(page,{name:'game-motion-'+bodyId+'-'+orientation,size:page.viewportSize()});
  const frames=[];let causalError;
  try {
    await captureTravelPace(bodyId,orientation);
    await goTo({x:200,y:380});await settledWorld();
    const box=await beginStick(1,0);await steer(box,1,0,.4);
    for(const support of ['near','far']) {
      let accepted=false;
      for(let attempt=0;attempt<3&&!accepted;attempt++) {
        const before=await waitState('opposite contact gait '+bodyId+'/'+support,value=>{
          const view=paintedPlayer(value),gait=view.gait;
          const leg=gait?.legs.find(l=>l.id===support),other=gait?.legs.find(l=>l.id!==support);
          return view.bodyId===bodyId&&value.player.pose==='walk'&&gait?.blend===1&&leg?.planted&&other?.planted===false&&leg.phase>=.16&&leg.phase<=.30;
        },3500);
        const clip=actorClip(),bytes=await page.screenshot({clip,fullPage:false,timeout:5000});
        const after=await snapshot(),a=paintedPlayer(before),b=paintedPlayer(after);
        const sameSupport=view=>view.gait?.legs.find(leg=>leg.id===support)?.planted===true&&view.gait.legs.find(leg=>leg.id!==support)?.planted===false;
        const footA=a.gait.legs.find(l=>l.id===support),footB=b.gait?.legs.find(l=>l.id===support);
        if(after.phase==='world'&&after.player.pose==='walk'&&a.bodyId===b.bodyId&&sameSupport(a)&&sameSupport(b)&&footA.supportId===footB.supportId&&after.clock.steps>before.clock.steps&&after.clock.steps-before.clock.steps<18) {
          const supportDrift=distance(footA.worldSole,footB.worldSole);
          // A single painted 3/4 view cannot reproduce depth foreshortening.
          // The bounded joint animation preserves its silhouette and allows
          // foot slip; retain that observation without claiming world pinning.
          assert.ok(Number.isFinite(supportDrift),'Invalid observed support drift');
          const file='game-gait-'+bodyId+'-'+support+'-support.png';
          writeFileSync(join(evidenceRoot,file),bytes);evidence.screenshots.push(file);
          frames.push({support,orientation,screenshot:file,clip,supportDrift,contactIsWorldPinned:false,before:{steps:before.clock.steps,player:point(before.player),view:a},after:{steps:after.clock.steps,player:point(after.player),view:b}});
          accepted=true;
        }
      }
      assert.ok(accepted,'Could not bracket a real opposite-contact capture: '+bodyId+'/'+support);
    }
  } catch(error){causalError=error;throw error;}
  finally {
    let cleanupError;
    try {await endStick();} catch(error){cleanupError=error;}
    try {const video=await finishMotionVideo(motion);evidence.observations.motionVideo??={};evidence.observations.motionVideo[bodyId]=video;}
    catch(error){cleanupError??=error;}
    if(!causalError&&cleanupError)throw cleanupError;
  }
  evidence.observations.gait??={};evidence.observations.gait[bodyId]=frames;
  await page.setViewportSize(originalViewport);await settledWorld();
  await goTo({x:200,y:380});await settledWorld();
}
async function captureNaturalPerimeter() {
  const before=await worldReady(),start=point(before.player),contacts={};
  await goTo({x:100,y:100});
  for(const [corner,point,dx,dy]of [['northwest',{x:58,y:58},-1,-1],['southeast',{x:1062,y:702},1,1]]) {
    if(corner==='southeast'){await goTo({x:650,y:70});await goTo({x:820,y:70});await goTo({x:1000,y:600});}
    await goTo(point,3);await beginStick(dx,dy);
    try {await observe(450,value=>{assert.equal(value.phase,'world');assert.ok(value.player.x>=57.9&&value.player.y>=57.9&&value.player.x<=1062.1&&value.player.y<=702.1,'World boundary was escaped');});}
    finally {await endStick();}
    const contact=await settledWorld();samePoint(contact.player,point,.3);
    const frames={};
    for(const [orientation,viewport]of Object.entries({landscape:evidence.context.viewport,portrait:{width:440,height:956}})) {
      await page.setViewportSize(viewport);const value=await settledWorld();
      const layout=await visibleBounds(['#joystick','#collection-open','#hero-vanguard','#hero-ranger','#hero-warden','#settings-open']);
      const root=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollX,scrollY,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight}));
      assert.ok(root.scrollWidth<=root.width+1&&root.scrollHeight<=root.height+1);assert.equal(root.scrollX,0);assert.equal(root.scrollY,0);
      const foot=screenPoint(value,paintedPlayer(value).rootPoint);
      assert.ok(foot.x>=70&&foot.x<=viewport.width-70&&foot.y>=170&&foot.y<=viewport.height-115,'Actual camera put the hero outside the reviewed play frame');
      const file='game-edge-'+corner+'-'+orientation+'.jpg';
      await page.screenshot({path:join(evidenceRoot,file),type:'jpeg',quality:72,fullPage:false,timeout:5000});evidence.screenshots.push(file);
      frames[orientation]={player:{x:value.player.x,y:value.player.y},camera:assertPilotArt(value).camera,foot,layout,root,displayObjects:value.renderer.displayObjects,textureCount:value.renderer.textureCount,screenshot:file};
    }
    contacts[corner]={actualBoundaryContact:true,frames};
    await page.setViewportSize(evidence.context.viewport);await settledWorld();
  }
  // Return by the other original river bypass while the bridge is still closed.
  await goTo({x:650,y:690});await goTo({x:100,y:690});await goTo(start);
  evidence.observations.naturalPerimeter={contacts,originalRiverBypassesTraversed:['north','south']};
}
async function checkQueuedHeroSelection() {
  await settledWorld();
  // Two synchronous DOM activations exercise the real production handlers and
  // asynchronous IndexedDB ACK. This is a timing probe, not physical tap proof;
  // the separate native single-click switches above remain required.
  const activation=await page.evaluate(()=>{
    const before=window.restoreGame.snapshot();
    if(before.saving||before.paused||before.phase!=='world')throw new Error('Hero timing probe did not start ready');
    const first=document.getElementById('hero-ranger'),last=document.getElementById('hero-vanguard');
    first.click();
    const during=window.restoreGame.snapshot();
    const latestEnabled=!last.disabled;
    last.click();
    return{before:{revision:before.progress.revision,hero:before.player.heroId,player:{x:before.player.x,y:before.player.y},balances:before.progress.balances,equipment:before.progress.equipment},
      during:{saving:during.saving,hero:during.player.heroId},latestEnabled};
  });
  assert.equal(activation.during.saving,true,'First activation did not enter the real pending checkpoint');
  assert.equal(activation.during.hero,activation.before.hero,'Hero changed before durable acknowledgement');
  assert.equal(activation.latestEnabled,true,'Background checkpoint disabled the latest hero selection');
  const after=await waitState('queued hero selection durably acknowledged',v=>!v.saving&&v.player.heroId==='vanguard'&&v.progress.checkpoint.activeHeroId==='vanguard'&&v.progress.revision===activation.before.revision+2);
  samePoint(after.player,activation.before.player);
  assert.deepEqual(after.progress.balances,activation.before.balances);assert.deepEqual(after.progress.equipment,activation.before.equipment);
  evidence.observations.queuedHeroSelection={...activation,after:{revision:after.progress.revision,hero:after.player.heroId,lastCommit:after.lastCommit},method:'synthetic DOM activations; real handlers and durable transactions; native single-click switches checked separately'};
}
async function goTo(target, tolerance = 7, timeout = 10000, strength = 1) {
  const end = Math.min(deadline, Date.now() + timeout); let value = await snapshot(); assert.ok(value);
  if (distance(value.player, target) <= tolerance) return value;
  const box = await beginStick(target.x - value.player.x, target.y - value.player.y, strength);
  try {
    do {
      value = await snapshot(); assert.ok(value);
      assert.equal(value.phase, 'world', 'World navigation entered combat without consent');
      assert.equal(value.paused, false, 'World movement was interrupted');
      const remaining = distance(value.player, target);
      if (remaining <= tolerance) return value;
      assert.equal(value.controls.pointerActive, true, 'A background operation lost the held joystick');
      await steer(box, target.x - value.player.x, target.y - value.player.y, Math.min(strength, remaining / 28));
      await delay(65);
    } while (Date.now() < end);
    throw new Error('Real joystick did not reach ' + JSON.stringify(target));
  } finally { await endStick(); }
}
async function scoutEncounter(encounterId) {
  await waitState('available world encounter ' + encounterId, value => value.phase === 'world' && !value.saving && !value.paused && value.view.canScout && value.view.encounter?.id === encounterId);
  await click('#explore');
  return waitState('voluntary scout ' + encounterId, value => value.phase === 'scout' && value.view.encounter?.id === encounterId && !value.saving);
}
async function checkCheckpointNavigation() {
  const probes=[];
  for(const [target,phase]of [['explore','scout'],['decline','world']]) {
    const before=await snapshot();
    // Controlled timing probe: the real hero handler starts an ordinary durable
    // checkpoint at native pointer-down. No core/state/save mutation or forced
    // browser activation. The single native click must survive the pending ACK.
    await page.evaluate(id=>{
      document.getElementById(id).addEventListener('pointerdown',()=>{
        const before=window.restoreGame.snapshot();
        document.getElementById('hero-'+before.player.heroId).click();
        const during=window.restoreGame.snapshot();
        window.checkpointNavigationProbe={saving:during.saving,enabled:!document.getElementById(id).disabled,phase:during.phase,beforeRevision:before.progress.revision,alreadySaving:before.saving};
      },{once:true,capture:true});
    },target);
    await click('#'+target);
    const after=await waitState('native '+target+' across checkpoint ACK',v=>v.phase===phase&&!v.saving);
    const probe=await page.evaluate(()=>window.checkpointNavigationProbe);
    assert.equal(probe.saving,true);assert.equal(probe.enabled,true);
    // A real autosave can start between our earlier observation and native
    // pointer-down. The injected checkpoint then queues behind that one. Bind
    // the exact expected count to the actual handler boundary, not wall time.
    assert.equal(after.progress.revision,probe.beforeRevision+(probe.alreadySaving?2:1));
    assert.equal(after.lastCommit.outcome,'checkpoint');assert.equal(after.progress.session,null);
    samePoint(after.player,before.player);
    for(const key of ['balances','rewardedIds','restoredIds','items','equipment'])assert.deepEqual(after.progress[key],before.progress[key]);
    probes.push({target,phase,beforeRevision:before.progress.revision,afterRevision:after.progress.revision,...probe});
  }
  for(const cancel of ['decline','pause']){
    await scoutEncounter('crossing');
    const probe=await page.evaluate(cancel=>{
      const before=window.restoreGame.snapshot();
      document.getElementById('hero-'+before.player.heroId).click();
      document.getElementById('enter').click();
      const during=window.restoreGame.snapshot();
      if(cancel==='decline')document.getElementById('decline').click();else window.dispatchEvent(new Event('blur'));
      return{revision:before.progress.revision,saving:during.saving,phase:during.phase,session:during.progress.session};
    },cancel);
    assert.equal(probe.saving,true);assert.equal(probe.phase,'scout');assert.equal(probe.session,null);
    const settled=await waitState('queued entry cancelled by '+cancel,v=>!v.saving&&v.phase===(cancel==='decline'?'world':'scout'));
    assert.equal(settled.progress.revision,probe.revision+1);assert.equal(settled.progress.session,null);assert.equal(settled.lastCommit.outcome,'checkpoint');
    if(cancel==='pause'){await click('#resume');await click('#decline');await worldReady();}
    probes.push({cancel,queuedEntryCancelled:true,...probe,afterRevision:settled.progress.revision});
  }
  evidence.observations.checkpointNavigation={method:'single native clicks plus labelled synthetic competing checkpoint through real production handler',probes};
}
async function enterEncounter(encounterId) {
  const before = await snapshot(); assert.equal(before.phase, 'scout'); const entry = point(before.player);
  await click('#enter'); const arena = await arenaReady();
  assert.equal(arena.progress.session.encounterId, encounterId); samePoint(arena.progress.session.checkpoint.point, entry);
  const viewport=page.viewportSize(),orientation=viewport.width>viewport.height?'landscape':'portrait';
  evidence.observations.arenaFraming??={};
  if(!evidence.observations.arenaFraming[orientation]) {
    const views=arena.renderer.art.actors.views;
    const participants=[views.find(v=>v.actorId==='player'),views.find(v=>v.actorId!=='player'&&arena.enemies.some(e=>e.id===v.actorId&&e.hp>0))];
    const feet=participants.map(view=>{assert.ok(view,'Arena framing participant is missing');return{actorId:view.actorId,...screenPoint(arena,view.rootPoint)};});
    for(const foot of feet)assert.ok(foot.x>=40&&foot.x<=viewport.width-40&&foot.y>=150&&foot.y<=viewport.height-100,'Arena entry cropped the hero or immediate threat: '+JSON.stringify(foot));
    const file=await screenshot('arena-entry-'+orientation);
    evidence.observations.arenaFraming[orientation]={encounterId,viewport,feet,camera:arena.renderer.art.camera,screenshot:file};
  }
  return entry;
}
async function returnFromResult(entry) {
  await waitState('committed result with enabled return', value => value.phase === 'result' && value.result?.committed && !value.saving && value.view.canReturn);
  await click('#return'); const returned = await worldReady(); samePoint(returned.player, entry); return returned;
}
async function captureLiveWarning(before) {
  if (evidence.observations.liveWarning) return before;
  const enemy = before.enemies.find(value => value.hp > 0 && value.telegraph?.remaining > 0.6);
  if (!enemy) return before;
  // Capture during an existing played fight without pausing or changing simulation state.
  const bytes = await page.screenshot({ type:'jpeg',quality:72,fullPage: false, timeout: 5000 });
  const after = await snapshot(); assert.ok(after);
  const source = after.enemies.find(value => value.id === enemy.id), warning = source?.telegraph;
  const elapsed = (after.clock.steps - before.clock.steps) / 60;
  if (after.phase === 'arena' && !after.paused && source?.hp > 0 && warning?.remaining > 0 &&
      elapsed < enemy.telegraph.remaining && warning.x === enemy.telegraph.x && warning.y === enemy.telegraph.y && warning.radius === enemy.telegraph.radius) {
    const file = 'game-combat-warning.jpg';
    writeFileSync(join(evidenceRoot, file), bytes); evidence.screenshots.push(file);
    evidence.observations.liveWarning = {
      encounterId: before.progress.session.encounterId, arenaId: before.view.encounter.arenaId, enemyId: enemy.id,
      before: { warning: enemy.telegraph, steps: before.clock.steps, player: point(before.player) },
      after: { warning, steps: after.clock.steps, player: point(after.player) }, screenshot: file,
    };
  }
  return after;
}
async function fight(encounterId, timeout = 35000) {
  const end = Math.min(deadline, Date.now() + timeout); let value; let actions = 0, sawHit = false, sawAutoAttack = false;
  let previousEnemyHp = null, observedPhysicsStart = null;
  do {
    value = await snapshot(); assert.ok(value);
    if (value.phase === 'arena' && !value.paused) value = await captureLiveWarning(value);
    if (value.phase === 'result') break;
    assert.equal(value.phase, 'arena'); assert.equal(value.paused, false, 'Played fight was paused');
    observedPhysicsStart ??= value.renderer.physicsSteps;
    const hp = value.enemies.reduce((total, enemy) => total + enemy.hp, 0);
    if (previousEnemyHp !== null && hp < previousEnemyHp) sawHit = true;
    previousEnemyHp = hp;
    if (value.view.cooldowns.auto > 0) sawAutoAttack = true;
    for (const [flag, key] of [['canAbility1', '1'], ['canAbility2', '2'], ['canUltimate', '3']]) {
      if (value.view[flag]) { await page.keyboard.press(key); actions++; }
    }
    await delay(130);
  } while (Date.now() < end);
  value = await snapshot(); assert.ok(value);
  if (value.phase !== 'result') throw new Error('Played encounter did not finish within ' + timeout + ' ms');
  value = await waitState('played victory persisted', current => current.phase === 'result' && current.result?.committed && !current.saving, 6000);
  assert.equal(value.result.kind, 'victory', 'Actual controls did not win the encounter');
  assert.equal(value.result.encounterId, encounterId); assert.equal(value.progress.session, null);
  assert.ok(actions > 0, 'No real action input was issued'); assert.ok(sawHit, 'No actual enemy health reduction was observed');
  assert.ok(sawAutoAttack, 'No automatic attack cooldown advanced');
  assert.ok(value.renderer.physicsSteps > observedPhysicsStart, 'Arcade did not advance during the played fight');
  return { value, actions, observedHealthReduction: sawHit, observedAutoAttack: sawAutoAttack };
}
async function syntheticTouch(selector, type, pointerId, at) {
  // This checks the production event handler, not physical touchscreen fidelity.
  await page.locator(selector).dispatchEvent(type, { pointerId, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true });
}
async function reloadWorld() {
  await endStick(); navigationUntil = Date.now() + 25000;
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
  const value = await worldReady(23000); navigationUntil = 0; return value;
}

async function run() {
  browser = await webkit.launch({ headless: true, timeout: 30000, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1' } });
  evidence.browser = { engine: 'webkit', version: browser.version(), playwright: expectedBuild.versions.playwright };
  context = await browser.newContext({ viewport: evidence.context.viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ru-RU', colorScheme: 'dark', reducedMotion: 'reduce' });
  page = await context.newPage(); page.setDefaultTimeout(6000);
  page.on('console', message => { if (!closing && message.type() === 'error' && evidence.consoleErrors.length < 32) evidence.consoleErrors.push(message.text()); });
  page.on('pageerror', error => { if (!closing && evidence.pageErrors.length < 32) evidence.pageErrors.push(error.message); });
  page.on('crash', () => { if (!closing) evidence.pageErrors.push('WebKit page crashed'); });
  page.on('framenavigated', frame => {
    if (frame !== page.mainFrame() || closing) return;
    const url = frame.url(); if (url === 'about:blank') return;
    const expected = Date.now() <= navigationUntil && url === navigationURL;
    evidence.navigations.push({ url, expected }); if (!expected) evidence.unexpectedNavigations.push(url);
  });
  page.on('request', request => { if (!closing && evidence.network.requests.length < 150) evidence.network.requests.push({ method: request.method(), type: request.resourceType(), url: request.url() }); });
  page.on('response', response => { if (!closing && response.status() >= 400 && evidence.network.badResponses.length < 32) evidence.network.badResponses.push({ status: response.status(), url: response.url() }); });
  page.on('requestfailed', request => {
    if (closing) return;
    const failure = { url: request.url(), error: request.failure()?.errorText || 'unknown' };
    if (cancelledPreview(request)) evidence.network.expectedPreviewAborts.push(failure);
    else if (Date.now() <= navigationUntil && request.isNavigationRequest() && request.url() === navigationURL && /abort|cancel/i.test(failure.error)) evidence.network.expectedNavigationAborts.push(failure);
    else if (evidence.network.failedRequests.length < 32) evidence.network.failedRequests.push(failure);
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== baseURL.origin) {
      evidence.network.remoteRequests.push(url.href); await route.abort('blockedbyclient'); return;
    }
    await route.continue();
  });

  await stage('controlled boot, exact build, live Arcade, and landscape controls', async () => {
    navigationUntil = Date.now() + 35000;
    await page.goto(baseURL.href, { waitUntil: 'domcontentloaded', timeout: 25000 });
    const value = await worldReady(30000); navigationUntil = 0;
    assert.deepEqual(value.buildInfo, expectedBuild); assert.equal(value.buildId, expectedBuild.pwaBuildId);
    evidence.observations.releaseLandscape = await assertReleaseLabel(page, expectedBuild);
    assert.equal(value.renderer.actorViews, 1); assert.equal(value.renderer.staticBodies, DEFAULT_CONTENT.regions[0].zone.walls.length+1); assert.ok(value.renderer.physicsSteps > 0); assert.ok(value.renderer.renderFrames > 0);
    assert.deepEqual(value.progress.rewardedIds, []); assert.deepEqual(value.progress.restoredIds, []); assert.equal(value.progress.balances.supplies, 0);
    const platform = await page.evaluate(async () => ({ controller: navigator.serviceWorker.controller?.scriptURL ?? null, scopes: (await navigator.serviceWorker.getRegistrations()).map(registration => registration.scope) }));
    assert.equal(platform.controller, new URL('sw.js', baseURL).href); assert.deepEqual(platform.scopes, [baseURL.href]);
    evidence.observations.boot = { platform, renderer: value.renderer, layout: await visibleBounds(['#joystick', '#collection-open', '#hero-vanguard', '#hero-ranger', '#hero-warden', '#settings-open']) };
    assertPilotArt(value);
    assert.deepEqual(Object.keys(value.progress.heroes).sort(), ['ivan','ranger','vanguard','warden','yaga'], 'Ordinary route must expose the unified five-hero collection');
    await screenshot('world');
    navigationURL = pilotURL.href; navigationUntil = Date.now() + 25000;
    await page.goto(navigationURL, { waitUntil: 'domcontentloaded', timeout: 20000 });
    const pilot = await worldReady(23000); navigationUntil = 0;
    assert.deepEqual(pilot.buildInfo, expectedBuild); assertPilotArt(pilot);
    for (const key of ['balances', 'restoredIds', 'rewardedIds', 'equipment', 'items', 'settings']) assert.deepEqual(pilot.progress[key], value.progress[key], 'Presentation mode changed saved ' + key);
    evidence.observations.pilotBoot = { url: navigationURL, renderer: pilot.renderer, sameSavedProgress: true };
    await observe(550,()=>{});
    const moving=await snapshot();
    assert.ok(moving.renderer.art.atmosphere.time>pilot.renderer.art.atmosphere.time,'Cosmetic clock did not advance in the live world');
    assert.notDeepEqual(moving.renderer.art.meadow.wind.samples,pilot.renderer.art.meadow.wind.samples,'Rooted grass did not move');
    assert.notDeepEqual(moving.renderer.art.atmosphere.samples,pilot.renderer.art.atmosphere.samples,'Air accents did not move');
    evidence.observations.atmosphereMotion={before:pilot.renderer.art.atmosphere,after:moving.renderer.art.atmosphere,windBefore:pilot.renderer.art.meadow.wind,windAfter:moving.renderer.art.meadow.wind};
  });

  let bridgeBefore, workshopBefore;
  await stage('owned equipment, real closed bridge collision, voluntary scout and decline', async () => {
    const blade = await exerciseWeaponFacing('blade'), bladeView = paintedPlayer(blade);
    await screenshot('actor-blade');
    // This model check owns an ordinary available roster, not the separate
    // checkpoint-race contract. Movement may finish between periodic durable
    // checkpoints; a saving transition can disable the collection button while
    // a native pointer is in flight. Observe the actual saved stationary point
    // before issuing ONE native click; never force an ACK or retry the click.
    const checkpointStarted=Date.now();
    const rosterCheckpoint=await waitState('durable stationary point before roster model proof',v=>
      v.ready&&v.phase==='world'&&!v.saving&&!v.paused&&!v.controls.pointerActive&&v.controls.keys===0&&
      v.view.canEquip&&v.progress.checkpoint.regionId===v.regionId&&v.progress.checkpoint.activeHeroId===v.player.heroId&&
      v.progress.checkpoint.point.x===v.player.x&&v.progress.checkpoint.point.y===v.player.y,12000);
    samePoint(rosterCheckpoint.player,blade.player);
    const rosterSelector='#roster [data-hero="vanguard"] .actor-preview';
    const rosterDiagnostic=()=>page.evaluate(selector=>{
      const s=window.restoreGame.snapshot(),button=document.getElementById('collection-open'),panel=document.getElementById('collection-panel'),model=document.querySelector(selector);
      return {saving:s.saving,paused:s.paused,revision:s.progress.revision,position:{x:s.player.x,y:s.player.y},checkpoint:s.progress.checkpoint,
        buttonDisabled:button.disabled,panelHidden:panel.hidden,panelInert:panel.inert,
        modelPresent:!!model,modelReady:model?.dataset.ready??null,status:model?.querySelector('.preview-status')?.textContent??null};
    },rosterSelector);
    evidence.observations.rosterOpen={checkpointWaitMs:Date.now()-checkpointStarted,before:await rosterDiagnostic()};
    const preview = page.locator(rosterSelector);
    // Keep the original preview deadline. Record panel readiness separately
    // from image readiness so a lost modal activation cannot look like decoding.
    try{
      await click('#collection-open');
      evidence.observations.rosterOpen.afterClick=await rosterDiagnostic();
      await showRosterModels(page);
      await page.waitForFunction(selector=>{
        const panel=document.getElementById('collection-panel');
        return !panel.hidden&&!panel.inert&&document.querySelector(selector)?.dataset.ready==='true';
      },rosterSelector,{timeout:6000});
    }finally{
      evidence.observations.rosterOpen.final=await rosterDiagnostic().catch(error=>({diagnosticError:String(error)}));
    }
    const previewInfo = await preview.evaluate(node => {const canvas=node.querySelector('canvas'),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;return {hero:node.dataset.actorPreview,item:node.dataset.item,width:canvas.width,height:canvas.height,painted:pixels.some((value,i)=>i%4===3&&value>0)};});
    assert.ok(previewInfo.painted&&previewInfo.width>0&&previewInfo.height>0,'Actual roster model failed to draw');
    assert.equal(previewInfo.hero,'vanguard');assert.equal(previewInfo.item,blade.progress.equipment.vanguard);
    await visibleBounds(['#roster [data-hero="vanguard"] .actor-preview']);
    evidence.observations.rosterModel = previewInfo;
    await screenshot('collection-model');
    await chooseEquipment(page, 'vanguard', 'spare-staff');
    const equipped = await waitState('owned staff committed', value => !value.saving && value.progress.equipment.vanguard === 'spare-staff' && value.player.weaponId === 'staff');
    assert.equal(equipped.progress.equipment.ranger, 'starter-ranger');
    await click('#collection-close'); const staff = await settledWorld(), staffView = paintedPlayer(staff);
    samePoint(staff.player, blade.player);
    assert.equal(staffView.bodyId, bladeView.bodyId); assert.equal(staffView.bodyTexture, bladeView.bodyTexture, 'Equipping a staff replaced the entire body');
    assert.equal(staffView.weaponId, 'staff'); assert.notEqual(staffView.weaponFrame, bladeView.weaponFrame);
    await screenshot('actor-staff');
    evidence.observations.independentWeapons = { blade: bladeView, staff: staffView, sameBodyTexture: true, samePoint: point(staff.player) };
    await exerciseWeaponFacing('staff');
    await captureAlternatingGait('guardian','landscape');
    await click('#hero-warden');
    await waitState('existing hero selects the alternative body', value => !value.saving && value.player.heroId === 'warden' && paintedPlayer(value).bodyId === 'guardian-variant');
    const variant = await settledWorld();
    assert.notEqual(paintedPlayer(variant).bodyTexture, staffView.bodyTexture);
    await screenshot('actor-variant');
    evidence.observations.alternativeBody = { heroId: variant.player.heroId, rendered: paintedPlayer(variant) };
    await captureAlternatingGait('guardian-variant','portrait');
    await click('#hero-vanguard');
    await waitState('original hero and owned staff restored', value => !value.saving && value.player.heroId === 'vanguard' && value.player.weaponId === 'staff' && paintedPlayer(value).bodyId === 'guardian');
    await checkQueuedHeroSelection();
    await captureNaturalPerimeter();
    await goTo({ x: 452, y: 380 });
    await beginStick(1, 0);
    let blocked;
    try {
      blocked = await waitState('closed bridge contact', value => value.phase === 'world' && value.player.x >= 461, 5000);
      await observe(550, value => { assert.equal(value.phase, 'world'); assert.ok(value.player.x <= 463, 'Closed bridge was traversable'); assert.ok(Math.abs(value.player.y - 380) < 10); });
    } finally { await endStick(); }
    await goTo({ x: 452, y: 380 });
    const before = await snapshot(); await scoutEncounter('crossing');
    assert.equal(await page.locator('#scout-title').textContent(), 'Забытая переправа');
    assert.match(await page.locator('#scout-enemies').textContent(), /Теневой страж/);
    await click('#decline'); const after = await worldReady();
    samePoint(after.player, before.player); assert.equal(after.progress.session, null); assert.deepEqual(after.progress.rewardedIds, []); assert.equal(after.progress.balances.supplies, 0);
    evidence.observations.worldBeforeRestore = { blockedAt: point(blocked.player), staticBodies: blocked.renderer.staticBodies, declinedWithoutReward: true, itemId: after.progress.equipment.vanguard };
    await checkCheckpointNavigation();
    bridgeBefore = await captureRestoration('bridge', 'ruined');
  });

  let crossingEntry, workshopEntry;
  await stage('voluntary entry, cancelled directional aim, per-hero skills and shared dodge input', async () => {
    await scoutEncounter('crossing');
    // Force the diagnosed timer race at native pointer-down via the existing
    // hero/checkpoint handler. The single native Enter click must survive ACK.
    await page.evaluate(()=>document.getElementById('enter').addEventListener('pointerdown',()=>{
      const before=window.restoreGame.snapshot();
      document.getElementById('hero-'+before.player.heroId).click();
      const during=window.restoreGame.snapshot();
      window.entryCheckpointProbe={revision:before.progress.revision,saving:during.saving,enabled:!document.getElementById('enter').disabled,session:during.progress.session};
    },{once:true,capture:true}));
    crossingEntry = await enterEncounter('crossing');
    const entryProbe=await page.evaluate(()=>window.entryCheckpointProbe),entered=await snapshot();
    assert.equal(entryProbe.saving,true);assert.equal(entryProbe.enabled,true);assert.equal(entryProbe.session,null);
    assert.equal(entered.progress.revision,entryProbe.revision+2);assert.equal(entered.lastCommit.outcome,'encounter-entered');
    assert.ok(entered.progress.session);evidence.observations.queuedEntry={...entryProbe,committedRevision:entered.progress.revision,method:'one native Enter click plus labelled competing checkpoint via real production handler'};
    const before = await snapshot(), box = await page.locator('#ability1').boundingBox(); assert.ok(box);
    const origin = { x: box.x + box.width / 2, y: box.y + box.height / 2 }, moved = { x: origin.x - 42, y: origin.y - 20 };
    await syntheticTouch('#ability1', 'pointerdown', 71, origin); await syntheticTouch('#ability1', 'pointermove', 71, moved);
    await waitState('direction preview from production touch handler', value => value.view.aim?.skill === 'ability1' && value.controls.aiming);
    await syntheticTouch('#ability1', 'pointercancel', 71, moved);
    const cancelled = await waitState('cancel cleared preview without cooldown', value => !value.view.aim && !value.controls.aiming);
    assert.equal(cancelled.heroCombat.vanguard.cooldowns.ability1, 0); assert.ok(cancelled.heroCombat.vanguard.ultimate >= before.heroCombat.vanguard.ultimate);
    await page.keyboard.press('1');
    const skilled = await waitState('real first skill consumed cooldown', value => value.heroCombat.vanguard.cooldowns.ability1 > 0);
    await click('#hero-ranger'); const reserve = await waitState('reserve hero selected', value => value.player.heroId === 'ranger');
    const hp = reserve.heroHp.vanguard;
    assert.equal(reserve.heroCombat.ranger.cooldowns.ability1, 0); assert.ok(hp > 0 && hp <= skilled.heroHp.vanguard, 'Swap healed the previous hero');
    await waitState('ordinary swap ready', value => value.view.cooldowns.swap === 0); await click('#hero-vanguard');
    const restoredHero = await waitState('original hero selected', value => value.player.heroId === 'vanguard');
    assert.ok(restoredHero.player.hp > 0 && restoredHero.player.hp <= hp, 'Returning hero received health from the swap');
    const expectedCooldown = Math.max(0, skilled.heroCombat.vanguard.cooldowns.ability1 - (restoredHero.clock.steps - skilled.clock.steps) / 60);
    assert.ok(Math.abs(restoredHero.heroCombat.vanguard.cooldowns.ability1 - expectedCooldown) < 0.06, 'Swap changed the hero skill cooldown independently of simulation time');
    const dodgeBefore = restoredHero.view.dodgeCharges; await page.keyboard.press('Space');
    const dodged = await waitState('shared dodge charge consumed by actual input', value => value.view.dodgeCharges < dodgeBefore);
    evidence.observations.controls = { cancelledAimCooldown: cancelled.heroCombat.vanguard.cooldowns.ability1, retainedHeroHp: hp, dodgeBefore, dodgeAfter: dodged.view.dodgeCharges, syntheticPointerCancel: true };
    await screenshot('arena');
  });

  await stage('played first victory commits reward and restoration then returns exactly', async () => {
    const played = await fight('crossing');
    assert.equal(played.value.result.firstClear, true); assert.equal(played.value.progress.balances.supplies, 8);
    assert.deepEqual(played.value.progress.restoredIds, ['old-bridge']); assert.deepEqual(played.value.progress.rewardedIds, ['first-crossing']);
    assert.match(await page.locator('#result-reward').textContent(), /8 припасов/);
    await screenshot('first-victory');
    const returned = await returnFromResult(crossingEntry);
    evidence.observations.firstVictory = { actions: played.actions, result: played.value.result, balance: returned.progress.balances.supplies, returnPoint: point(returned.player) };
    await captureRestoration('bridge', 'restored', bridgeBefore);
  });

  await stage('restored bridge changes traversal; workshop retreat grants no reward', async () => {
    const crossed = await goTo({ x: 650, y: 380 });
    assert.ok(crossed.player.x > 610); assert.ok(Math.abs(crossed.player.y - 380) < 10); assert.equal(crossed.renderer.staticBodies, DEFAULT_CONTENT.regions[0].zone.walls.length);
    // Inside the real scouting range with movement tolerance, outside the canopy fade.
    await goTo({ x: 775, y: 480 }); await scoutEncounter('workshop'); workshopEntry = await enterEncounter('workshop');
    await click('#retreat');
    const result = await waitState('retreat committed', value => value.phase === 'result' && value.result?.committed && !value.saving);
    assert.equal(result.result.kind, 'retreat'); assert.equal(result.progress.balances.supplies, 8); assert.deepEqual(result.progress.rewardedIds, ['first-crossing']);
    await returnFromResult(workshopEntry);
    evidence.observations.functionalBridge = { crossedAt: point(crossed.player), staticBodiesAfter: crossed.renderer.staticBodies, workshopEntry, retreatKeptBalance: result.progress.balances.supplies };
    workshopBefore = await captureRestoration('workshop', 'ruined');
  });

  await stage('second played victory unlocks a real workshop upgrade and resource spend', async () => {
    await scoutEncounter('workshop'); workshopEntry = await enterEncounter('workshop'); const played = await fight('workshop');
    assert.equal(played.value.progress.balances.supplies, 20); assert.equal(played.value.result.firstClear, true);
    assert.deepEqual([...played.value.progress.restoredIds].sort(), ['old-bridge', 'old-forge']);
    await returnFromResult(workshopEntry); await captureRestoration('workshop', 'restored', workshopBefore);
    await click('#workshop-open');
    await click('#upgrade-spare-staff');
    const improved = await waitState('actual owned staff upgrade committed', value => !value.saving && value.progress.items['spare-staff'].level === 2);
    assert.equal(improved.progress.balances.supplies, 17); assert.equal(improved.lastCommit.outcome, 'item-upgraded');
    assert.match(await page.locator('.upgrade-card[data-item="spare-staff"] h3').textContent(), /ур\. 2/);
    await click('#workshop-close'); await worldReady(); await screenshot('restored-world');
    evidence.observations.workshop = { actions: played.actions, ownedItem: improved.progress.items['spare-staff'], balanceAfterSpend: improved.progress.balances.supplies, outcome: improved.lastCommit.outcome };
  });

  await stage('real workshop replay preserves both first-clear entitlements without another grant', async () => {
    await click('#collection-open'); await chooseEquipment(page, 'vanguard', 'spare-blade');
    await waitState('owned blade equipped for real replay', value => !value.saving && value.progress.equipment.vanguard === 'spare-blade' && value.player.weaponId === 'blade');
    await click('#collection-close'); await worldReady();
    await page.locator('#workshop-open').waitFor({ state: 'visible' }); await page.locator('#explore').waitFor({ state: 'visible' });
    const before = await snapshot(); await scoutEncounter('workshop'); const entry = await enterEncounter('workshop');
    const replay = await fight('workshop');
    assert.equal(replay.value.result.firstClear, false); assert.equal(replay.value.progress.balances.supplies, before.progress.balances.supplies);
    assert.deepEqual(replay.value.progress.rewardedIds, before.progress.rewardedIds); assert.deepEqual(replay.value.progress.restoredIds, before.progress.restoredIds);
    assert.equal(replay.value.lastCommit.outcome, 'already-claimed'); await returnFromResult(entry);
    evidence.observations.replay = { actions: replay.actions, firstClear: replay.value.result.firstClear, balance: replay.value.progress.balances.supplies, outcome: replay.value.lastCommit.outcome };
    await click('#collection-open'); await chooseEquipment(page, 'vanguard', 'spare-staff');
    await waitState('original staff restored after blade replay', value => !value.saving && value.progress.equipment.vanguard === 'spare-staff' && value.player.weaponId === 'staff');
    await click('#collection-close'); await worldReady();
  });

  await stage('saved settings, equipment, upgrade and restoration survive a real reload', async () => {
    await click('#settings-open');
    await waitState('settings pause',value=>value.paused);await delay(100);
    evidence.observations.releaseSettings = await assertReleaseLabel(page, expectedBuild, {settings:true});
    const still=await snapshot();
    await observe(250,value=>{
      assert.deepEqual(value.renderer.art.atmosphere,still.renderer.art.atmosphere,'Atmosphere advances while paused');
      assert.deepEqual(value.renderer.art.meadow.wind,still.renderer.art.meadow.wind,'Wind advances while paused');
    });
    evidence.observations.atmospherePause={clock:still.renderer.art.atmosphere.time,frozenMs:250,forgeActive:still.renderer.art.atmosphere.forgeActive};
    await click('#fps30');
    await waitState('30 render preference committed', value => !value.saving && value.progress.settings.fps === 30 && value.renderer.fpsLimit === 30);
    await click('#settings-close'); const before = await worldReady();
    const loaded = await reloadWorld();
    await assertReleaseLabel(page, expectedBuild);
    assert.deepEqual(loaded.buildInfo, expectedBuild); assert.equal(loaded.renderer.fpsLimit, 30); assert.equal(loaded.progress.settings.fps, 30);
    assert.deepEqual(loaded.progress.equipment, before.progress.equipment); assert.deepEqual(loaded.progress.items, before.progress.items);
    assert.deepEqual(loaded.progress.rewardedIds, before.progress.rewardedIds); assert.deepEqual(loaded.progress.restoredIds, before.progress.restoredIds);
    assert.deepEqual(loaded.progress.balances, before.progress.balances); samePoint(loaded.player, before.progress.checkpoint.point);
    assertPilotArt(loaded);
    evidence.observations.reload = { settings: loaded.progress.settings, balance: loaded.progress.balances.supplies, ownedItem: loaded.progress.items['spare-staff'], location: point(loaded.player) };
  });

  await stage('reload interrupts a battle safely and the next real encounter still works', async () => {
    const before = await worldReady(); await scoutEncounter('workshop'); const entry = await enterEncounter('workshop');
    const loaded = await reloadWorld();
    assert.equal(loaded.progress.session, null); samePoint(loaded.player, entry); assert.deepEqual(loaded.progress.balances, before.progress.balances);
    assert.deepEqual(loaded.progress.rewardedIds, before.progress.rewardedIds); assert.deepEqual(loaded.progress.restoredIds, before.progress.restoredIds);
    assert.equal(loaded.lastCommit.outcome, 'encounter-interrupted');
    await scoutEncounter('workshop'); const nextEntry = await enterEncounter('workshop'); await click('#retreat');
    await returnFromResult(nextEntry);
    evidence.observations.interruption = { recoveredPoint: point(loaded.player), outcome: loaded.lastCommit.outcome, balance: loaded.progress.balances.supplies, nextRealEnterRetreatReturnPassed: true };
  });

  await stage('portrait battle controls and landscape world controls remain inside the viewport', async () => {
    await page.setViewportSize({ width: 440, height: 956 }); await delay(180); await worldReady();
    evidence.observations.releasePortrait = await assertReleaseLabel(page, expectedBuild);
    const worldPortrait = await visibleBounds(['#joystick', '#collection-open', '#hero-vanguard', '#hero-ranger', '#hero-warden', '#explore', '#workshop-open', '#settings-open']);
    await scoutEncounter('workshop'); const entry = await enterEncounter('workshop');
    const combatPortrait = await visibleBounds(['#joystick', '#hero-vanguard', '#hero-ranger', '#hero-warden', '#ability1', '#ability2', '#ultimate', '#dodge', '#retreat']);
    await screenshot('portrait'); await click('#retreat'); await returnFromResult(entry);
    await page.setViewportSize(evidence.context.viewport); await delay(180); await worldReady();
    const landscape = await visibleBounds(['#joystick', '#collection-open', '#hero-vanguard', '#hero-ranger', '#hero-warden', '#explore', '#workshop-open', '#settings-open']);
    evidence.observations.layouts = { worldPortrait, combatPortrait, landscape };
  });

  const final = await worldReady(); assertClean(); assert.equal(evidence.checks.length, 10);
  assert.equal(final.progress.balances.supplies, 17); assert.equal(final.progress.items['spare-staff'].level, 2);
  assert.equal(final.renderer.canvasCount, 1); assert.equal(final.renderer.actorViews, 1); assert.equal(final.renderer.dynamicBodies, 1); assert.equal(final.renderer.staticBodies, DEFAULT_CONTENT.regions[0].zone.walls.length);
  const rendered = [...actorSamples.values()], playerSamples = rendered.filter(sample => sample.actorId === 'player');
  const playerPoses = new Set(playerSamples.map(sample => sample.pose));
  for (const pose of ['idle', 'walk-a', 'walk-b', 'windup', 'strike', 'cast', 'dodge']) assert.ok(playerPoses.has(pose), 'Actual player rendering never showed ' + pose);
  for (const weaponId of ['blade', 'staff']) for (const mirrored of [false, true]) for (const front of [false, true]) assert.ok(playerSamples.some(sample => sample.weaponId === weaponId && sample.mirrored === mirrored && sample.weaponFront === front), 'Missing actual weapon/mirror/layer combination: ' + JSON.stringify({ weaponId, mirrored, front }));
  const enemies = rendered.filter(sample => sample.actorId !== 'player');
  for (const pose of ['windup', 'strike', 'defeated']) assert.ok(enemies.some(sample => sample.pose === pose), 'Actual enemy rendering never showed ' + pose);
  assert.ok(evidence.observations.liveWarning, 'No live enemy warning was captured during the existing played fights');
  evidence.observations.actorRendering = { snapshots: actorSnapshots, samples: rendered, playerPoses: [...playerPoses].sort(), numericalAttachmentPassed: true, visualReviewRequired: true };
  evidence.final = { phase: final.phase, checkpoint: final.progress.checkpoint, settings: final.progress.settings, restoredIds: final.progress.restoredIds, rewardedIds: final.progress.rewardedIds, items: final.progress.items, balances: final.progress.balances, renderer: final.renderer };
  evidence.status = 'passed';
}

let timeout;
try {
  await Promise.race([run(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('WebKit journey exceeded 240-second hard deadline')), 240000); })]);
} catch (error) {
  evidence.status = 'failed'; evidence.failure = { stage: currentStage, message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : null };
  evidence.lastSnapshot = lastSnapshot;
  if (page) try { await page.screenshot({ path: join(evidenceRoot, 'game-failure.png'), fullPage: false, timeout: 3000 }); evidence.screenshots.push('game-failure.png'); } catch { /* Preserve the causal error if the page itself is unavailable. */ }
  console.error('FAIL ' + currentStage + ': ' + evidence.failure.message); process.exitCode = 1;
} finally {
  clearTimeout(timeout); closing = true;
  try { await endStick(); } catch { /* A crashed browser has no pointer to release. */ }
  try { await browser?.close(); } catch { /* Evidence remains available if shutdown fails. */ }
  evidence.elapsedMs = Date.now() - startedAt; evidence.completedAt = new Date().toISOString();
  if (evidence.status !== 'passed') evidence.actorSamplesAtCompletion = [...actorSamples.values()];
  writeFileSync(join(evidenceRoot, 'game-webkit-smoke.json'), JSON.stringify(evidence) + '\n');
}


