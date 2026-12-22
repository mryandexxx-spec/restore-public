import {chromiumOptions} from './chromium-options.mjs';
import { openHero, chooseEquipment, chooseCostume, openParty, receiveKit } from './ui-actions.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';

// Serve the exact dist. Only two requests in this fresh test profile are faulted:
// one HTTP failure and another image that finishes after the selection refuses.
let fault = false;
const faulted = new Set();
const root = resolve('dist');
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html',
  '.json':'application/json', '.webp':'image/webp', '.svg':'image/svg+xml',
  '.png':'image/png', '.webmanifest':'application/manifest+json' };
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname.replace(/^\/restore-public\/game\//, '') || 'index.html';
  const file = resolve(root, path);
  if (!file.startsWith(root + '/') || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404); response.end(); return;
  }
  const body = readFileSync(file);
  const send = () => {
    if (response.destroyed) return;
    response.writeHead(200, { 'Content-Type':mime[extname(file)] || 'text/plain', 'Cache-Control':'no-store' });
    response.end(body);
  };
  if (fault && path.includes('factory-yaga-staff-')) { faulted.add('missing'); response.writeHead(404); response.end(); }
  else if (fault && path.includes('factory-yaga-forest-')) { faulted.add('delayed'); setTimeout(send, 1200); }
  else send();
});
await new Promise(ready => server.listen(4196, '127.0.0.1', ready));
const browser = await chromium.launch(chromiumOptions());
const context = await browser.newContext({ viewport:{width:956,height:540}, isMobile:true, hasTouch:true });
const page = await context.newPage(), warnings = [];
const report = { schema:1, source:JSON.parse(readFileSync('public/build-info.json')),
  kind:'Real client: missing layer and delayed layer, selection unchanged, complete retry' };
page.on('pageerror', error => warnings.push(error.message));
page.on('console', message => {
  if (/Texture .*has no frame|Texture.*not found/.test(message.text())) warnings.push(message.text());
});
async function until(predicate) {
  await page.waitForFunction(predicate, undefined, {timeout:30000});
  const value = await page.evaluate(() => window.restoreGame.snapshot());
  assert.equal(value.error, null); assert.equal(value.buildId, report.source.pwaBuildId); return value;
}
const member = () => page.locator('.roster-card[data-hero="yaga"] button.quiet');
try {
  await page.goto('http://127.0.0.1:4196/restore-public/game/?combat=factory');
  await until(() => window.restoreGame?.snapshot().ready && !window.restoreGame.snapshot().saving);
  await openParty(page); await member().click();
  const before = await until(() => !window.restoreGame.snapshot().saving &&
    window.restoreGame.snapshot().renderer.art.residency.resident.length === 2);
  // The visible reserve card reads the same optional files as preparation.
  // Let it finish before evicting them so its cache writes cannot undo the fault.
  await member().scrollIntoViewIfNeeded();
  await until(() => document.querySelector('.roster-card[data-hero="yaga"] [data-actor-preview]')?.dataset.ready === 'true');
  fault = true;
  await page.evaluate(async () => {
    const cache = await caches.open('restore-game-v1-factory-packs');
    for (const request of await cache.keys()) if (/factory-yaga-(forest|staff)-/.test(request.url)) await cache.delete(request);
  });
  await member().click();
  await until(() => !window.restoreGame.snapshot().saving &&
    document.querySelector('#notice').textContent.includes('Прежний выбор сохранён'));
  assert.deepEqual([...faulted].sort(), ['delayed','missing']);
  await page.waitForTimeout(1700);
  const late = await page.evaluate(() => window.restoreGame.snapshot());
  report.refused = { beforeTextures:before.renderer.textureCount, afterLateTextures:late.renderer.textureCount,
    residency:late.renderer.art.residency, revision:late.progress.revision };
  assert.equal(late.renderer.textureCount, before.renderer.textureCount, 'Cancelled image completed late and leaked a texture');
  assert.deepEqual(late.progress, before.progress, 'Failed preparation changed durable progress');
  fault = false; await member().click();
  const recovered = await until(() => !window.restoreGame.snapshot().saving &&
    window.restoreGame.snapshot().renderer.art.residency.resident.length === 4);
  await page.locator('#collection-close').click(); await page.locator('#hero-yaga').click();
  const active = await until(() => !window.restoreGame.snapshot().saving &&
    window.restoreGame.snapshot().renderer.art.actors.views.some(view => view.factory?.hero === 'yaga'));
  assert.deepEqual(warnings, []);
  report.recovered = { residency:recovered.renderer.art.residency, activeHero:active.progress.checkpoint.activeHeroId };
  report.passed = true;
  console.log('PASS cancellation aborts pending XHR/decoding, preserves progress, prevents late textures and permits complete retry');
} catch (error) { report.failure = error.message; throw error; }
finally {
  report.faulted = [...faulted].sort();
  report.warnings = warnings;
  writeFileSync('evidence/resource-cancellation.json', JSON.stringify(report, null, 2) + '\n');
  await context.close(); await browser.close(); await new Promise(done => server.close(done));
}
