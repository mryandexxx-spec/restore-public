import { openHero, chooseEquipment, chooseCostume, openParty, receiveKit } from './ui-actions.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { waitForControlledBoot } from './controlled-boot.mjs';

const url = new URL(process.env.GAME_BASE_URL || 'http://127.0.0.1:4173/restore-public/game/');
url.searchParams.set('combat', 'factory');
const buildId = JSON.parse(readFileSync('public/build-info.json')).pwaBuildId;
// Optional local path points to the same pinned Chromium, not an engine fallback.
const browser = await chromium.launch(process.env.RESTORE_RESOURCE_BROWSER_PATH ? {executablePath:process.env.RESTORE_RESOURCE_BROWSER_PATH} : {});
const context = await browser.newContext({viewport:{width:956,height:540},isMobile:true,hasTouch:true});
const page = await context.newPage(), errors = [], cases = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console',message=>{if(/Texture .*has no frame|Texture.*not found/.test(message.text()))errors.push(message.text());});
const snapshot = () => page.evaluate(() => window.restoreGame?.snapshot());
const until = async (label, predicate) => {
  const end = Date.now()+25000; let s;
  do {
    s = await snapshot();
    if (s?.error) throw Error(label + ': ' + JSON.stringify(s.error));
    if (s?.ready && !s.saving && predicate(s)) {assert.equal(s.buildId,buildId); return s;}
    await page.waitForTimeout(35);
  } while (Date.now()<end);
  throw Error(label+': '+JSON.stringify(s));
};
const resident = s => s.renderer.art.residency.resident;
const cacheEntries = () => page.evaluate(async () => {
  const cache=await caches.open('restore-game-v1-factory-packs');
  return (await cache.keys()).map(request=>new URL(request.url).pathname);
});
const waitCached = async n => {
  await page.waitForFunction(async n => (await (await caches.open('restore-game-v1-factory-packs')).keys()).length>=n,n);
};
try {
  await page.goto(url.href); await waitForControlledBoot(page,65000);
  const initial=await until('selected squad only',s=>resident(s).length===4);
  assert.deepEqual(resident(initial),['factory-ivan-hunter','factory-ivan-prince','factory-yaga-forest','factory-yaga-staff']);
  assert.deepEqual(initial.renderer.art.actors.directLoaded,[]);
  assert.deepEqual(initial.renderer.art.actors.loaded.sort(),['equipment','shadow-guardian']);
  await waitCached(4); assert.equal((await cacheEntries()).length,4);
  const installed = await page.evaluate(async () => {
    const names=(await caches.keys()).filter(name=>name.includes('precache'));
    return (await Promise.all(names.map(async name=>(await (await caches.open(name)).keys()).map(request=>request.url)))).flat();
  });
  assert.equal(installed.some(url=>/\/actors\/factory-/.test(url)),false,'Catalogue images entered install precache');
  cases.push({name:'cold boot selected squad',residency:initial.renderer.art.residency,cached:await cacheEntries()});
  await openParty(page);
  const before=await snapshot();
  await context.setOffline(true);
  await chooseCostume(page, 'ivan', 'scarlet');
  const refused=await until('uncached offline choice refused',s=>s.progress.revision===before.progress.revision && !s.error);
  await page.waitForFunction(()=>document.querySelector('#notice')?.textContent?.includes('Прежний выбор сохранён'));
  assert.deepEqual(refused.progress,before.progress,'Unavailable art changed durable progress');
  assert.deepEqual(resident(refused),resident(before));
  cases.push({name:'uncached offline choice refused before commit',revision:refused.progress.revision,residency:refused.renderer.art.residency});
  await context.setOffline(false);
  await chooseCostume(page, 'ivan', 'scarlet');
  const changed=await until('new outfit resident and old evicted',s=>resident(s).includes('factory-ivan-travel')&&!resident(s).includes('factory-ivan-prince'));
  assert.equal(resident(changed).length,4);
  await chooseEquipment(page, 'ivan', 'spare-composite-bow');
  const equipped=await until('new weapon replaces old layer',s=>resident(s).includes('factory-ivan-birch')&&!resident(s).includes('factory-ivan-hunter'));
  assert.equal(resident(equipped).length,4); await waitCached(6);
  assert.ok(equipped.renderer.art.residency.evictions>=2);
  cases.push({name:'old outfit and weapon released',residency:equipped.renderer.art.residency});
  await openParty(page); await page.locator('[data-ui="member:yaga"]').click();
  const single=await until('removed reserve released',s=>resident(s).length===2);
  assert.deepEqual(resident(single),['factory-ivan-birch','factory-ivan-travel']);
  cases.push({name:'reserve resources released',residency:single.renderer.art.residency});
  await openParty(page); await page.locator('[data-ui="member:yaga"]').click();
  await until('reserve restored',s=>resident(s).length===4);
  await context.setOffline(true);
  await chooseCostume(page, 'ivan', 'forest');
  await until('warm costume works offline',s=>resident(s).includes('factory-ivan-prince'));
  await chooseEquipment(page, 'ivan', 'starter-ivan');
  const warm=await until('warm weapon works offline',s=>resident(s).includes('factory-ivan-hunter'));
  await page.locator('#collection-close').click();
  const confirmed=warm.progress;
  await page.setViewportSize({width:430,height:932}); await page.reload();
  await waitForControlledBoot(page,65000);
  const reopened=await until('prepared squad reopens offline',s=>resident(s).length===4);
  assert.deepEqual(reopened.progress,confirmed);
  assert.ok(reopened.renderer.art.residency.estimatedRgbaBytes<=48*1024*1024);
  assert.equal((await cacheEntries()).length,6,'Unused winter/broom packs were fetched');
  cases.push({name:'equip, remove/readd reserve, offline warm selection and portrait reload',residency:reopened.renderer.art.residency,cached:await cacheEntries()});
  await page.screenshot({path:'evidence/resource-offline-portrait.jpg',type:'jpeg',quality:66});
  assert.deepEqual(errors,[]);
  console.log('PASS optional pack loading, eviction, offline refusal before commit, warm swaps and reload');
} finally {
  writeFileSync('evidence/resource-smoke.json',JSON.stringify({buildId,cases,errors},null,2)+'\n');
  await context.close(); await browser.close();
}
