import { openHero, chooseEquipment, chooseCostume, openParty, receiveKit } from './ui-actions.mjs';
import {assertReleaseLabel} from './release-check.mjs';
import {webkit} from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {waitForControlledBoot} from './controlled-boot.mjs';
const base=process.env.GAME_BASE_URL||'http://127.0.0.1:4173/restore-public/game/';
const browser=await webkit.launch(),context=await browser.newContext({viewport:{width:430,height:932},isMobile:true,hasTouch:true}),page=await context.newPage();
const source=JSON.parse(readFileSync('public/build-info.json')),sha=source.pwaBuildId,report={sourceSha:sha,checks:[],errors:[]};
page.on('pageerror',e=>report.errors.push(e.message));
const snapshot=()=>page.evaluate(()=>window.restoreGame?.snapshot());
async function until(label,fn,ms=20000){const end=Date.now()+ms;let s;do{s=await snapshot();if(s?.error)throw Error(JSON.stringify(s.error));if(s?.ready&&!s.saving&&fn(s))return s;await page.waitForTimeout(40);}while(Date.now()<end);throw Error(label+': '+JSON.stringify(s));}
async function moveTo(target){const box=await page.locator('#joystick').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;await page.mouse.move(x,y);await page.mouse.down();const end=Date.now()+10000;try{while(Date.now()<end){const s=await snapshot(),dx=target.x-s.player.x,dy=target.y-s.player.y;if(Math.hypot(dx,dy)<22)return;const sx=(dx-dy)*.72,sy=(dx+dy)*.36,l=Math.hypot(sx,sy)||1;await page.mouse.move(x+sx/l*box.width*.34,y+sy/l*box.width*.34);await page.waitForTimeout(60);}throw Error('move timeout');}finally{await page.mouse.up();}}
const view=s=>s.renderer.art.actors.views.find(a=>a.actorId==='player');
try{
 await page.goto(base);await waitForControlledBoot(page,65000);const initial=await until('ordinary world',s=>s.phase==='world');assert.equal(initial.buildId,sha);report.version=await assertReleaseLabel(page,source);assert.equal(Object.keys(initial.progress.heroes).length,5);
 await openParty(page);
 for(const id of ['vanguard','ranger']){await page.locator(`[data-hero="${id}"]`).getByRole('button',{name:'Убрать',exact:true}).click();await page.locator('#action-confirm').click();await until('removed '+id,s=>!s.progress.checkpoint.squadIds.includes(id));}
 for(const id of ['ivan','yaga']){await page.locator(`[data-hero="${id}"]`).getByRole('button',{name:'Взять в отряд',exact:true}).click();await page.locator('#action-confirm').click();await until('added '+id,s=>s.progress.checkpoint.squadIds.includes(id));}
 await page.locator('#collection-close').click();await page.locator('#hero-ivan').click();let s=await until('factory renderer in mixed party',s=>view(s)?.factory?.hero==='ivan');
 assert.deepEqual(s.progress.checkpoint.squadIds,['warden','ivan','yaga']);assert.equal(s.renderer.art.residency.resident.length,4);report.checks.push('mixed party, selected-only four Factory layers, per-actor renderer');
 await moveTo({x:400,y:380});await until('scout approach',s=>s.view.canScout);await page.locator('#explore').click();await until('scout',s=>s.phase==='scout');await page.locator('#enter').click();await until('arena',s=>s.phase==='arena');
 // Observe from the real arena spawn before advancing into close contact. The
 // enemy naturally approaches ranged reach, leaving an observable full flight;
 // walking first could consume every early arrow while this test awaited travel.
 s=await until('Ivan arrow in real mixed battle',s=>s.projectiles.some(p=>p.heroId==='ivan'));assert.equal(view(s).factory.hero,'ivan');
 await page.locator('#hero-yaga').click();s=await until('Yaga mixed swap',s=>s.player.heroId==='yaga'&&view(s)?.factory?.hero==='yaga');assert.equal(view(s).factory.hero,'yaga');assert.ok(s.view.weapon.emitter);await until('Yaga cast',s=>s.projectiles.some(p=>p.heroId==='yaga'));

 // CF3 rides the existing real journey: no state seeding or duplicate battle.
 const impulseBefore=s.renderer.art.camera.impulse.triggered;
 await page.locator('#ability1').click();
 s=await until('confirmed strong contact camera accent',s=>s.renderer.art.camera.impulse.triggered>impulseBefore);
 assert.ok(s.audio.counts['ice-release']>0);assert.ok(s.audio.peakEffects<=6);
 report.checks.push({audio:s.audio,camera:s.renderer.art.camera});
 await page.emulateMedia({reducedMotion:'reduce'});
 const count=s.renderer.art.camera.impulse.triggered;
 await page.waitForTimeout(240);s=await snapshot();assert.equal(s.renderer.art.camera.impulse.triggered,count);assert.deepEqual(s.renderer.art.camera.impulse.offset,{x:0,y:0});
 // The settings modal stops sources immediately; muted battle keeps silent.
 await page.locator('#settings-open').click();s=await snapshot();assert.equal(s.audio.activeMusic,0);assert.equal(s.audio.activeEffects,0);
 await assertReleaseLabel(page,source,{settings:true});
 await page.locator('#fps30').click();await until('mixed arena at30FPS',s=>s.progress.settings.fps===30&&s.renderer.fpsLimit===30);
 await page.locator('#sound').click();await until('sound saved off',s=>!s.progress.settings.sound);
 await page.locator('#settings-close').click();const silent=(await snapshot()).audio.played;
 await page.waitForTimeout(450);s=await snapshot();assert.equal(s.audio.played,silent);assert.equal(s.audio.activeEffects,0);
 await page.locator('#settings-open').click();await page.locator('#sound').click();await until('sound saved on',s=>s.progress.settings.sound);await page.locator('#settings-close').click();
 await until('gesture resumes audio',s=>s.audio.status==='running');
 await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
 s=await snapshot();assert.equal(s.paused,true);assert.equal(s.audio.activeEffects,0);assert.equal(s.audio.activeMusic,0);
 const pausedTick=s.clock.steps;await page.waitForTimeout(650);const frozen=await snapshot();
 assert.equal(frozen.clock.steps,pausedTick);assert.equal(frozen.audio.activeEffects,0);assert.equal(frozen.audio.activeMusic,0);assert.equal(frozen.renderer.art.feedback.active.length,0);assert.deepEqual(frozen.renderer.art.camera.impulse.offset,{x:0,y:0});
 report.checks.push({pauseCleanup:{tick:pausedTick,observedMs:650,feedback:frozen.renderer.art.feedback,audio:frozen.audio},fps:frozen.renderer.fpsLimit});
 await page.locator('#resume').click();
 s=await until('explicit resume',s=>!s.paused&&s.audio.status==='running');assert.ok(s.audio.activeMusic<=1);
 report.checks.push('CF3 strong contact, reduced motion, settings mute, paused sources and gesture resume');
 await page.screenshot({path:'evidence/mixed-yaga.jpg',type:'jpeg',quality:65});
 await page.locator('#hero-warden').click();s=await until('old hero mixed swap',s=>s.player.heroId==='warden'&&view(s)&&!view(s).factory);assert.ok(!view(s).factory);assert.equal(s.view.weapon.kind,'blade');assert.equal(s.view.weapon.range,105);report.checks.push('real arrow/cast/swap to old melee hero; melee reach unchanged');
 await page.locator('#settings-open').click();await page.locator('#fps60').click();await until('mixed arena at60FPS',s=>s.progress.settings.fps===60&&s.renderer.fpsLimit===60);await page.locator('#settings-close').click();
 await page.locator('#retreat').click();await until('committed retreat',s=>s.result?.committed);await page.locator('#return').click();await until('world return',s=>s.phase==='world');await page.reload();await waitForControlledBoot(page,65000);s=await until('mixed reload',s=>s.phase==='world');assert.deepEqual(s.progress.checkpoint.squadIds,['warden','ivan','yaga']);assert.equal(s.progress.balances.supplies,initial.progress.balances.supplies);assert.deepEqual(s.progress.rewardedIds,initial.progress.rewardedIds);
 await context.setOffline(true);await page.reload();await waitForControlledBoot(page,30000);s=await until('mixed offline reopen',s=>s.phase==='world');assert.deepEqual(s.progress.checkpoint.squadIds,['warden','ivan','yaga']);assert.equal(s.renderer.art.residency.resident.length,4);await assertReleaseLabel(page,source);report.checks.push('same ordinary save, no free rewards, mixed reload and offline reopen');assert.deepEqual(report.errors,[]);report.status='passed';console.log('PASS unified five heroes, mixed battle renderers/timing, selected-only resources, same-save reload and offline');
}catch(e){report.status='failed';report.failure=String(e.stack||e);report.last=await snapshot().catch(()=>null);await page.screenshot({path:'evidence/mixed-failure.jpg',type:'jpeg',quality:65}).catch(()=>{});throw e;}finally{writeFileSync('evidence/mixed-roster.json',JSON.stringify(report,null,2));await browser.close();}
