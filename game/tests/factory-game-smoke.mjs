import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { webkit } from 'playwright';

const url = new URL(process.env.GAME_BASE_URL || 'http://127.0.0.1:4173/restore-public/game/');
url.searchParams.set('combat', 'factory');
const sha = JSON.parse(readFileSync('public/build-info.json')).pwaBuildId;
const browser = await webkit.launch();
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
  throw Error(label + ': ' + JSON.stringify({ phase: s?.phase, player: s?.player, art: s?.ready && view(s), errors }));
}
async function world() {
  // A new installation navigates once when its active worker takes control.
  // Playwright's page wait follows that navigation before reading game state.
  await page.waitForFunction(() => {
    const s = window.restoreGame?.snapshot();
    return s?.ready || s?.error;
  }, undefined, { timeout: 65000 });
  return until('world', s => s.phase === 'world' && !s.saving && !s.paused);
}
const click = id => page.locator('#' + id).click();
async function approach() {
  const box = await page.locator('#joystick').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  try {
    await page.mouse.move(x + box.width * .32, y + box.width * .16);
    await until('approach the sentinel', s => s.player.x >= 551);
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
      await page.locator('#costume-' + hero).selectOption('scarlet');
      await until('independent outfit', s => !s.saving && view(s)?.outfit === outfit && view(s).item !== item);
      await page.locator('#equipment-' + hero).selectOption(hero === 'ivan' ? 'spare-composite-bow' : 'spare-fire-staff');
      await until('equipped', s => !s.saving && view(s)?.item === item);
      await click('collection-close'); await world();
      await page.reload(); await world();
    }
    await until('both layers', s => view(s)?.outfit === outfit && view(s).item === item);
    await click('explore'); await until('scout', s => s.phase === 'scout');
    await click('enter'); const entry = await until('arena', s => s.phase === 'arena' && !s.saving);
    await approach();
    const flight = await until('visible flight', s => s.projectiles.some(p => p.heroId === hero && p.spec.visual === visual) && view(s)?.clip === (hero === 'ivan' ? 'bow' : 'cast'));
    const hit = await until('enemy damage', s => s.enemies[0]?.hp < entry.enemies[0].hp);
    cases.push({ hero, outfit, item, visual, pose: view(flight), damage: entry.enemies[0].hp - hit.enemies[0].hp });
    if (second) await page.screenshot({path:'evidence/factory-' + hero + '.jpg', type:'jpeg', quality:66});
    await click('retreat'); await until('result', s => s.result?.committed && !s.saving);
    await click('return'); await world();
  }
  const ordinary = new URL(url); ordinary.search = '';
  await page.goto(ordinary.href); const original = await world();
  assert.deepEqual(original.progress.checkpoint.squadIds, ['vanguard','ranger','warden']);
  assert.deepEqual(errors, []);
  console.log('PASS factory heroes in the real world and arena, four weapons, costumes, durable swaps and isolated saves');
} finally {
  writeFileSync('evidence/factory-game.json', JSON.stringify({ sha, cases, errors }, null, 2));
  await browser.close();
}
