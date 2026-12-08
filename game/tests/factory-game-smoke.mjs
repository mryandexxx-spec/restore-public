import { openHero, chooseEquipment, chooseCostume, openParty, receiveKit } from './ui-actions.mjs';
import {assertReleaseLabel} from './release-check.mjs';
import {beginMotionVideo,finishMotionVideo} from './video-evidence.mjs';
import { waitForControlledBoot } from './controlled-boot.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { webkit } from 'playwright';

const url = new URL(process.env.GAME_BASE_URL || 'http://127.0.0.1:4173/restore-public/game/');
url.searchParams.set('combat', 'factory');
const source = JSON.parse(readFileSync('public/build-info.json')), sha = source.pwaBuildId;
const browser = await webkit.launch();
for (const mode of ['before','after']) {
url.searchParams.set('feel',mode);
const context = await browser.newContext({ viewport: { width: 956, height: 540 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [], cases = [];
page.on('pageerror', e => errors.push(e.message));
const view = s => s.renderer.art.actors.views.find(actor => actor.actorId === 'player')?.factory;
async function until(label, predicate, timeout = 15000) {
  const end = Date.now() + timeout;
  let s;
  do {
    s = await page.evaluate(() => window.restoreGame?.snapshot());
    if (s?.error) throw Error(JSON.stringify(s.error));
    if (s?.ready && predicate(s)) { assert.equal(s.buildId, sha); return s; }
    await page.waitForTimeout(45);
  } while (Date.now() < end);
  throw Error(label + ': ' + JSON.stringify({ phase: s?.phase, player: s?.player, art: s?.ready && view(s), enemies:s?.enemies, projectiles:s?.projectiles, pending:s?.pendingAttacks, audio:s?.audio, errors }));
}
async function world() {
  await waitForControlledBoot(page, 65000);
  const s=await until('world', s => s.phase === 'world' && !s.saving && !s.paused);await assertReleaseLabel(page,source);return s;
}
const click = id => page.locator('#' + id).click();
async function approach() {
  const box = await page.locator('#joystick').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  try {
    await page.mouse.move(x + box.width * .32, y + box.width * .16);
    // Stay far enough from the visible body to observe flight before contact.
    // The corrected hurt silhouette can consume a close cast in its release tick.
    await until('approach the sentinel at ranged distance', s => s.player.x >= 400);
  } finally { await page.mouse.up(); }
}
try {
  await page.goto(url.href); const initial = await world();
  assert.deepEqual(initial.progress.checkpoint.squadIds, ['ivan', 'yaga']);
  assert.equal(view(initial).hero, 'ivan'); assert.equal(view(initial).item, 'hunter');
  for (const [hero, second, outfit, item, visual] of [
    ['ivan', false, 'prince', 'hunter', 'arrow'], ['yaga', false, 'forest', 'staff', 'ice'],
    ['ivan', true, 'travel', 'birch', 'arrow'], ['yaga', true, 'winter', 'broom', 'fire'],
  ]) {
    await page.setViewportSize(hero === 'ivan' ? {width:956,height:540} : {width:430,height:932});
    await click('hero-' + hero);
    await until('world swap', s => !s.saving && view(s)?.hero === hero);
    if (second) {
      await click('collection-open');
      await chooseCostume(page,hero,'scarlet');
      await until('independent outfit', s => !s.saving && view(s)?.outfit === outfit && view(s).item !== item);
      await chooseEquipment(page,hero,hero === 'ivan' ? 'spare-composite-bow' : 'spare-fire-staff');
      await until('equipped', s => !s.saving && view(s)?.item === item);
      await click('collection-close'); await world();
      await page.reload(); await world();
    }
    await until('both layers', s => view(s)?.outfit === outfit && view(s).item === item);
    await click('explore'); await until('scout', s => s.phase === 'scout');
    await click('enter'); const entry = await until('arena', s => s.phase === 'arena' && !s.saving);
    const record = mode === 'after' && second && hero === 'yaga';
    // Start before approaching: waiting for a later windup let the mobile
    // enemy close to the visible hurt body before we began observing flight.
    const video = record ? await beginMotionVideo(page,{name:'projectile-'+mode,size:{width:430,height:932}}) : null;
    await approach();
    const flight = await until('visible flight', s => s.projectiles.some(p => p.heroId === hero && p.spec.visual === visual) && view(s)?.clip === (hero === 'ivan' ? 'bow' : 'cast'));
    const presentation=flight.renderer.art.projectiles;
    assert.equal(presentation.mode,mode);
    if(mode==='after'){
      assert.equal(presentation.active,flight.projectiles.length);
      for(const point of presentation.shots)assert.ok([point.x,point.y,point.dx,point.dy].every(Number.isFinite));
    }
    const hit = await until('enemy damage', s => s.enemies[0]?.hp < entry.enemies[0].hp);
    const soundKind=visual==='arrow'?'bow-release':visual==='ice'?'ice-release':'fire-release';
    const audible=await until('actual '+soundKind,s=>s.audio?.status==='running'&&s.audio.counts[soundKind]>0);
    assert.ok(audible.audio.peakEffects<=6);cases.push({audio:audible.audio});
    if(video){await page.waitForTimeout(250);cases.push({video:await finishMotionVideo(video)});}
    cases.push({ mode,presentation, hero, outfit, item, visual, pose: view(flight), damage: entry.enemies[0].hp - hit.enemies[0].hp });
    if (second) await page.screenshot({path:'evidence/factory-' + mode + '-' + hero + '.jpg', type:'jpeg', quality:66});
    await click('retreat'); await until('result', s => s.result?.committed && !s.saving);
    await click('return'); const returned=await world();
    assert.equal(returned.renderer.art.projectiles.active,0);
    assert.equal(returned.renderer.art.projectiles.contacts.length,0);
  }
  const ordinary = new URL(url); ordinary.search = '';
  await page.goto(ordinary.href); const original = await world();
  assert.deepEqual(original.progress.checkpoint.squadIds, ['vanguard','ranger','warden']);
  assert.deepEqual(errors, []);
  console.log('PASS factory heroes in the real world and arena, four weapons, costumes, durable swaps and isolated saves');
} finally {
  writeFileSync('evidence/factory-game-'+mode+'.json', JSON.stringify({ sha, cases, errors }, null, 2));
  await context.close();
}

}
await browser.close();
await import('./mixed-roster-smoke.mjs');
await import('./feedback-review.mjs');
