import {legacyLoadout} from './legacy-loadout.mjs';
import { openHero, chooseEquipment, chooseCostume, openParty, receiveKit } from './ui-actions.mjs';
import {assertReleaseLabel} from './release-check.mjs';
import { waitForControlledBoot } from './controlled-boot.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { webkit } from 'playwright';
import { assertActorArt } from './actor-render-check.mjs';
import { beginMotionVideo, finishMotionVideo } from './video-evidence.mjs';

const source = JSON.parse(readFileSync('public/build-info.json'));
const url = new URL(process.env.GAME_BASE_URL || 'http://127.0.0.1:4173/restore-public/game/');
url.searchParams.set('art', 'pilot'); url.searchParams.set('combat', 'direct');
const report = { schema: 1, source, status: 'running', kind: 'real-game-direct-combat-WebKit', cases: [], shots: [], screenshots: [], errors: [], limitations: ['Physical iPhone, sustained performance and production art acceptance remain open. Burst/fan cancellation and damage budgets are native core tests; this journey checks the real auto/double integration.'] };
mkdirSync('evidence', { recursive: true });
const browser = await webkit.launch({ headless: true, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1' } });
const context = await browser.newContext({ viewport: { width: 956, height: 540 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'ru-RU' });
const page = await context.newPage(); page.setDefaultTimeout(6000);
page.on('pageerror', e => report.errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
page.on('response', r => { if (r.status() >= 400) report.errors.push(r.status() + ' ' + r.url()); });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let last, video = null;
async function snapshot() {
  const v = await page.evaluate(() => window.restoreGame?.snapshot());
  if (!v) return null;
  last = v; assert.equal(v.error, null); assert.equal(v.buildId, source.pwaBuildId);
  if (v.ready) assertActorArt(v);
  return v;
}
async function wait(name, predicate, budget = 12000) {
  const end = Date.now() + budget;
  do { const v = await snapshot(); if (v && predicate(v)) return v; await delay(30); } while (Date.now() < end);
  throw new Error('Timed out: ' + name + '; ' + JSON.stringify({ phase: last?.phase, player: last?.player, pending: last?.pendingAttacks, shots: last?.projectiles }));
}
const settled = () => wait('world', v => v.ready && v.phase === 'world' && !v.saving && !v.paused, 30000);
const click = selector => page.locator(selector).click();
const directPlayer = v => v.renderer.art.actors.views.find(a => a.actorId === 'player');
async function moveTo(target, tolerance = 24) {
  const end = Date.now() + 10000, box = await page.locator('#joystick').boundingBox(); assert.ok(box);
  const cx = box.x + box.width/2, cy = box.y + box.height/2;
  await page.mouse.move(cx, cy); await page.mouse.down();
  try {
    do {
      const v = await snapshot(), dx = target.x-v.player.x, dy = target.y-v.player.y;
      if (Math.hypot(dx,dy) < tolerance) return v;
      const sx=(dx-dy)*.72, sy=(dx+dy)*.36, l=Math.hypot(sx,sy)||1, r=box.width*.34;
      await page.mouse.move(cx+sx/l*r,cy+sy/l*r); await delay(70);
    } while (Date.now()<end);
    throw new Error('Joystick did not reach actual target');
  } finally { await page.mouse.up(); }
}
async function picture(name) {
  const path = 'evidence/direct-' + name + '.jpg'; await page.screenshot({ path, type: 'jpeg', quality: 72 }); report.screenshots.push(path);
}
async function loadout(weapon, costume) {
  await click('#collection-open');
  const wanted=weapon === 'staff' ? 'spare-staff' : 'probe-' + weapon;
  // A costume-only change keeps the already equipped item out of the replacement list.
  if ((await snapshot()).progress.equipment.ranger !== wanted) await chooseEquipment(page, 'ranger', wanted);
  await wait('equipment ACK', v => !v.saving && v.progress.equipment.ranger === (weapon === 'staff' ? 'spare-staff' : 'probe-' + weapon));
  const current=(await snapshot()).progress;
  await chooseCostume(page, 'ranger', costume);
  if((current.costumes?.ranger??'forest')===costume){
    const same=(await snapshot()).progress;
    assert.equal(same.revision,current.revision,'current costume must be a no-op');
    assert.deepEqual(same.costumes,current.costumes);
  }else await wait('costume ACK', v => !v.saving && v.progress.costumes?.ranger === costume);
  await click('#collection-close'); await settled();
}
async function enter() {
  await wait('voluntary encounter', v => v.view.canScout && !v.saving);
  await click('#explore'); await wait('scouting', v => v.phase === 'scout');
  await click('#enter'); await wait('arena', v => v.phase === 'arena' && !v.saving && !v.paused);
  // Keep a real flight corridor. At the old close position the approaching
  // guardian could overlap the release point: contact removed the arrow in the
  // same tick, so polling live flights misdiagnosed a successful hit as no shot.
  await moveTo({x:400,y:380},30);
}
async function retreat() {
  const current = await snapshot(); if(current.phase === 'arena') await click('#retreat');
  const result = await wait('committed encounter result', v=>v.phase==='result' && v.result?.committed && !v.saving);
  await click('#return'); await settled(); return result;
}
try {
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await waitForControlledBoot(page, 30000); await settled();await assertReleaseLabel(page,source);
  await legacyLoadout(page);
  await wait('preserved v2 loadout', v=>!v.saving && v.progress.items['probe-bow'] && v.progress.items['probe-composite-bow'] && v.progress.items['probe-fire-staff']);
  await settled();
  await moveTo({x:400,y:380}); await settled();
  const checkpointRevision=(await snapshot()).progress.revision;
  await click('#hero-ranger');
  await wait('real world checkpoint ACK before reload',v=>!v.saving && v.progress.revision>checkpointRevision && v.progress.checkpoint.point.x>350);
  for (const [i,[weapon,costume]] of [
    ['bow','forest'],['bow','scarlet'],['composite-bow','forest'],['composite-bow','scarlet'],
    ['staff','forest'],['staff','scarlet'],['fire-staff','forest'],['fire-staff','scarlet']
  ].entries()) {
    await page.setViewportSize(i%2 ? {width:430,height:932} : {width:956,height:540});
    await loadout(weapon,costume);
    const saved = (await snapshot()).progress;
    await page.reload({waitUntil:'domcontentloaded'}); await settled();
    const reopened = await snapshot(); assert.equal(reopened.progress.equipment.ranger,saved.equipment.ranger); assert.deepEqual(reopened.progress.costumes,saved.costumes);
    assert.equal(directPlayer(reopened).direct.costume,costume);
    await enter();
    if (i===3) video=await beginMotionVideo(page,{name:'direct-combat-motion',size:{width:956,height:956}});
    const flight = await wait('real ranged flight', v=>v.phase==='arena' && v.projectiles.length>0 && directPlayer(v).direct?.bakedWeapon,10000);
    const view=directPlayer(flight), shot=flight.projectiles[0];
    assert.equal(view.direct.costume,costume); assert.equal(shot.spec.visual,weapon.includes('bow')?'arrow':weapon==='staff'?'ice':'fire');
    assert.equal(view.direct.clip,costume+'-'+(weapon.includes('bow') ? weapon==='composite-bow'?'composite':'bow' : 'cast'));
    const beforeHp=flight.enemies[0].hp;
    // Fight time continues while snapshots and screenshots cross the browser.
    // Cast inside a real enemy windup/cooldown window; an incoming hit is allowed
    // to interrupt a gesture and must not be mistaken for a release regression.
    const skillWindow=await wait('actual uninterrupted first-skill window',v=>{
      const lead=v.view.weapon.windup+.2;
      return v.view.canAbility1 && v.player.pose!=='hit' && v.enemies.every(e=>e.hp<=0 || (e.telegraph ? e.telegraph.remaining>lead : e.attackCooldown>lead));
    },5000);
    report.skillWindows ??= [];report.skillWindows.push({weapon,costume,player:skillWindow.player,enemies:skillWindow.enemies,events:skillWindow.events});
    await page.keyboard.press('1');
    const double=await wait('two actual projectiles of first ability', v=>{const shots=[...v.projectiles,...v.renderer.art.projectiles.contacts.map(c=>c.shot)];return shots.some(a=>shots.some(b=>a.id!==b.id&&a.attackId===b.attackId));},5000);
    report.shots.push({weapon,costume,firstShot:shot,clip:view.direct,double:double.projectiles});
    if ([0,3,4,7].includes(i)) await picture(weapon+'-'+costume);
    const hit=await wait('flight contact changes actual enemy HP',v=>v.phase==='result'||v.enemies[0].hp<beforeHp,6000);
    report.cases.push({weapon,costume,viewport:page.viewportSize(),beforeHp,afterHp:hit.enemies[0].hp,scene:hit.renderer.activeScene,session:hit.progress.session?.id});
    if(video){await delay(2200); report.motion=await finishMotionVideo(video);video=null;}
    const returned=await retreat(); assert.equal(returned.result.kind,'retreat');
    assert.deepEqual(returned.progress.restoredIds,[]); assert.deepEqual(returned.progress.rewardedIds,[]); assert.equal(returned.progress.balances.supplies,0);
  }
  // One ordinary played victory, settlement and replay survive the new renderer.
  await page.setViewportSize({width:956,height:540}); await loadout('bow','scarlet'); await enter();
  const end=Date.now()+35000;
  do {
    const v=await snapshot(); if(v.phase==='result')break;
    for (const [flag,key] of [['canAbility1','1'],['canAbility2','2'],['canUltimate','3']]) if(v.view[flag])await page.keyboard.press(key);
    await delay(110);
  } while(Date.now()<end);
  const victory=await wait('real victory committed',v=>v.phase==='result' && v.result?.committed && !v.saving);
  assert.equal(victory.result.kind,'victory'); assert.deepEqual(victory.progress.rewardedIds,['first-crossing']); assert.deepEqual(victory.progress.restoredIds,['old-bridge']);
  report.victory={result:victory.result,balance:victory.progress.balances,revision:victory.progress.revision};
  await click('#return'); await settled(); await page.reload({waitUntil:'domcontentloaded'}); const final=await settled();
  assert.deepEqual(final.progress.rewardedIds,victory.progress.rewardedIds); assert.deepEqual(final.progress.balances,victory.progress.balances);
  const plainURL=new URL(url.href); plainURL.search=''; await page.goto(plainURL.href,{waitUntil:'domcontentloaded'}); const installed=await settled();
  assert.equal(installed.progress.settings.directClips,true); assert.equal(installed.renderer.art.mode,'pilot'); assert.ok(directPlayer(installed).direct);
  assert.equal(final.progress.costumes.ranger,'scarlet'); assert.equal(final.progress.equipment.ranger,'probe-bow'); assert.deepEqual(report.errors,[]);
  report.status='passed'; console.log('PASS direct clips, 8 loadouts, two orientations, auto/double flights, old progress and real reward');
} catch(e) { report.status='failed'; report.failure=String(e.stack||e); report.lastSnapshot=last; await picture('failure').catch(()=>{}); throw e; }
finally { if(video)report.motion=await finishMotionVideo(video).catch(e=>({error:String(e)})); writeFileSync('evidence/direct-combat.json',JSON.stringify(report,null,2)+'\n'); await context.close(); await browser.close(); }
