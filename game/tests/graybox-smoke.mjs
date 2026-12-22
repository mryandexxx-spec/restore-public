import {chromiumOptions} from './chromium-options.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {headPose} from '../test-build/gorynych.js';
import {WORLD_MAP,ADVENTURE_MAP,pathPoints,mapZone,sessionGates} from '../test-build/graybox-layout.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {DEFAULT_CONTENT,getWorldZone} from '../test-build/content.js';
import {scenes} from '../test-build/story.js';
import {itinerary} from '../test-build/cartography.js';
import {navigationPath} from '../test-build/map-navigation.js';
import {measureUploads} from './gl-allocation-probe.mjs';
import {waitForControlledBoot} from './controlled-boot.mjs';
import {openParty,openHero} from './ui-actions.mjs';
import {armNativeSwap,finishNativeSwap,swapIdentity,validateNativeSwap,validateKitSwapTrace,validateSwapReadiness,validateCheckpointSwapGate,REQUIRED_KIT_SWAP_LIMIT_MS} from './ci-browser-proof.mjs';
const selectedOrder=process.env.RESTORE_GRAYBOX_ORDER || '';
assert.ok(['','S3-S4','S4-S3'].includes(selectedOrder),'Unknown graybox order');
const orders=selectedOrder?[selectedOrder]:['S3-S4','S4-S3'];
const prefix='evidence/q11-'+(selectedOrder?selectedOrder.toLowerCase()+'-':'');
const reportPath='evidence/q11-graybox'+(selectedOrder?'-'+selectedOrder.toLowerCase():'')+'.json';
const build=JSON.parse(readFileSync('public/build-info.json'));
const content=grayboxContent(DEFAULT_CONTENT),rows=[],errors=[],swapEvidence=[],readinessEvidence=[],started=Date.now();
let checkpointProbe=null;
const browser=await chromium.launch(chromiumOptions(process.env.RESTORE_RESOURCE_BROWSER_PATH?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]));
let page,context,last,tacticalProbed=false,faultInjected=false,allowTacticalProbe=true;
// Keep the original route budget intact. The added boss journey includes a
// separate cold resume and full three-phase battle on software WebGL.
let lairStart=0,lairElapsed=0;
const snap=async()=>{last=await page.evaluate(()=>window.restoreGame?.snapshot());assert.equal(last?.error,null);if(last?.ready)assert.equal(last.buildId,build.pwaBuildId);if(lairStart)assert.ok(Date.now()-lairStart<240000,'S6 journey deadline');else assert.ok(Date.now()-started-lairElapsed<560000,'Graybox smoke deadline');return last;};
const until=async(label,check,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){const s=await snap();if(s?.ready&&!s.saving&&check(s))return s;await page.waitForTimeout(70);}throw Error(label+': '+JSON.stringify(last));};
async function record(name,extra={}){const s=await snap();rows.push({name,elapsedMs:Date.now()-started,phase:s.phase,regionId:s.regionId,player:{x:s.player.x,y:s.player.y},restored:s.progress.restoredIds,visited:s.visitedPlaces,gl:await page.evaluate(()=>window.glSample()),sections:s.renderer.art.sections,textureCount:s.renderer.textureCount,...extra});console.log('PASS '+name);}
async function capture(name){
 const layout=await page.evaluate(()=>({viewport:[innerWidth,innerHeight],root:[document.documentElement.scrollWidth,document.documentElement.scrollHeight]}));assert.deepEqual(layout.root,layout.viewport,'Root scroll '+name);
 if((await snap()).phase==='arena'&&!(await page.locator('#map-panel').isVisible())){
  const overlaps=await page.evaluate(()=>{
   const rect=id=>document.getElementById(id).getBoundingClientRect();
   const issues=[];
   for(const action of ['retreat','route-compass','mini-dock','head-choice']){
    const a=rect(action);
    if(!a.width)continue;
    if(a.height<43.5||a.width<43.5||a.right>innerWidth+.5||a.left<-.5)issues.push([action,a.toJSON()]);
    for(const text of ['practice-mark','battle-name','combat-note','priority','foe-signs']){
     const b=rect(text);
     if(b.width&&Math.min(a.right,b.right)>Math.max(a.left,b.left)+.5&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+.5)issues.push([action,text,a.toJSON(),b.toJSON()]);
    }
   }
   return issues;
  });
  assert.deepEqual(overlaps,[],name+' combat labels');
  const hit=await page.locator('#retreat').evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});assert.ok(hit,'Navigation covers retreat '+name);
 }

 await page.screenshot({path:prefix+name+'.jpg',type:'jpeg',quality:68});}
async function stop(){await page.mouse.up();}
async function move(to,allowResult=false,useSkills=true){
 const box=await page.locator('#joystick').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();let previous=null,stuck=0;
 try{for(let i=0;i<500;i++){
  const s=await snap();if(allowResult&&s.phase==='result')return;assert.ok(['world','arena'].includes(s.phase),'Unexpected result during travel');
  const dx=to.x-s.player.x,dy=to.y-s.player.y,distance=Math.hypot(dx,dy);if(distance<32)return;
  if(previous&&Math.hypot(previous.x-s.player.x,previous.y-s.player.y)<.2)stuck++;else stuck=0;
  assert.ok(stuck<18,'Blocked route to '+JSON.stringify(to));previous=s.player;
  const sx=(dx-dy)*.72,sy=(dx+dy)*.36,length=Math.hypot(sx,sy)||1;
  await page.mouse.move(x+sx/length*box.width*.36,y+sy/length*box.width*.36);
  if(s.phase==='arena'&&useSkills){await page.keyboard.press('1');await page.keyboard.press('2');if(s.view.canUltimate)await page.keyboard.press('3');}
  await page.waitForTimeout(Math.min(180,Math.max(45,distance/(s.phase==='world'?260:175)*650)));
 }throw Error('Travel iteration cap');}finally{await stop();}
}
async function goWorld(id){
 const s=await snap(),to=WORLD_MAP.places.find(p=>p.id===id);const zone=getWorldZone(content,WORLD_MAP.id,s.progress.restoredIds),points=itinerary(WORLD_MAP,zone.walls,s.player,scenes[to.encounterId]?.approach??to);
 assert.ok(points.length,'World destination unreachable '+id);for(const point of points)await move(point);
}
async function enter(id){await until('entry settled',s=>s.phase==='world');await page.locator('#explore').click();await until('scout correct',s=>s.phase==='scout'&&s.view.encounter.id===id);
 const t=Date.now();await page.locator('#enter').click();await until('arena ready',s=>s.phase==='arena'&&s.renderer.activeScene==='game-arena');await record('enter '+id,{transitionMs:Date.now()-t});}
// Once armed, send exactly one ordinary mouse click at the verified visible
// target. Never force a disabled locator, dispatch synthetic DOM events, or
// retry a sent input. An unresolved native call fails the check.
async function sendPreparedSwap(prepared,expected,target,limitMs,scope){
 const attempt={scope,expected,target,marker:prepared.marker,preflight:prepared.observation,point:prepared.point,api:'pending'};
 swapEvidence.push(attempt);
 const start=performance.now();let timer;
 assert.ok(Number.isFinite(limitMs)&&limitMs>0,'No native input budget remains');
 try{
  await Promise.race([page.mouse.click(prepared.point.x,prepared.point.y),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native mouse dispatch deadline')),limitMs);})]);
  attempt.api='resolved';
 }catch(error){attempt.api='rejected';attempt.error=String(error);throw error;}
 finally{clearTimeout(timer);attempt.apiElapsedMs=Math.ceil(performance.now()-start);attempt.trace=await finishNativeSwap(page);}
 return attempt;
}
async function fight(source=false){
 const end=Date.now()+55000;while(Date.now()<end){const s=await snap();if(s.phase==='result'){assert.equal(s.result.kind,'victory');return;}
  const orientation=page.viewportSize().width<600?'portrait':'landscape';
  if(!wolfCaptures.has(orientation)&&s.enemies.some(e=>e.definitionId==='volkolak'&&e.hp>0&&Math.hypot(e.x-s.player.x,e.y-s.player.y)<450)){await capture('wolf-'+orientation);wolfCaptures.add(orientation);}
  const target=source?s.enemies.find(e=>e.id.endsWith(':source')):s.enemies.find(e=>e.hp>0);
  if(!target){
   if(s.view.encounter.id==='watch')assert.ok([1,2].includes(s.view.wave.current)&&s.view.wave.total===3);
   else if(s.view.encounter.id.startsWith('watch-'))assert.equal(s.view.wave.total,2);
   else assert.equal(s.view.wave?.current,1);await page.waitForTimeout(70);continue;}
  if(Math.hypot(target.x-s.player.x,target.y-s.player.y)>80)await move({x:target.x-65,y:target.y},true);
  await page.keyboard.press('1');await page.keyboard.press('2');if(s.view.canUltimate)await page.keyboard.press('3');
  // A released shot may win while these native skill inputs are dispatched.
  // Re-read the phase before swapping; result screens intentionally disable it.
  const current=await snap();if(current.phase==='result'){assert.equal(current.result.kind,'victory');return;}
  if(current.player.hp<32&&current.view.canSwap){
   const alive=current.progress.checkpoint.squadIds.find(id=>id!==current.player.heroId&&current.heroHp[id]>0);
   if(alive){
    const expected=swapIdentity(current),prepared=await armNativeSwap(page,{expected,target:alive,urgent:true});
    if(prepared.status==='result'){
      assert.equal(prepared.result.kind,'victory');assert.equal(prepared.result.encounterId,expected.encounterId);return;
    }
    readinessEvidence.push({scope:'urgent',...prepared});
    if(validateSwapReadiness(prepared,expected,alive,true)){
      const limit=Math.min(1000,end-Date.now());assert.ok(limit>0,'Combat deadline before native input');
      const attempt=await sendPreparedSwap(prepared,expected,alive,limit,'urgent');
      const after=await snap();assert.ok(Date.now()<=end,'Combat deadline after native input');
      if(after.phase==='result'){
        assert.equal(after.result.kind,'victory');assert.equal(after.result.encounterId,expected.encounterId);
        attempt.outcome='victory';return;
      }
      attempt.proof=validateNativeSwap(attempt.trace,attempt.marker,expected,alive);
      assert.deepEqual(swapIdentity(after),{...expected,hero:alive});
      attempt.outcome='verified-delivery';console.log('PASS urgent ready native swap '+JSON.stringify(attempt.proof));
    }else{
      assert.equal(prepared.status,'deferred');
      assert.ok(['saving','cooldown','hp-recovered','target-dead'].includes(prepared.reason));
      // No action has been sent. A later eligible decision belongs to the
      // ongoing real fight, not a retry of an attempted click.
    }
   }
  }
  await page.waitForTimeout(160);
 }throw Error('Combat deadline');
}
const wolfCaptures=new Set();
async function returnWorld(){
 const won=await until('result committed',s=>s.result?.committed);
 const hero=won.result.firstClear&&({'q11-s3':'dobrynya','q11-s4':'vasilisa'})[won.result.encounterId];
 if(hero){
  await page.locator('#meet').click();
  assert.equal(await page.locator('.scene img.likeness').count(),1);
  await page.locator('[data-ui="view"]').click();
  await page.waitForFunction(hero=>document.querySelector('.actor-preview.master')?.dataset.actorPreview===hero&&document.querySelector('.actor-preview.master')?.dataset.ready==='true',hero,{timeout:15000});
  const opened=await snap();assert.equal(opened.phase,'world');
  assert.equal(opened.progress.heroes[hero].level,4);
  assert.deepEqual(opened.progress.rewardedIds,won.progress.rewardedIds);
  assert.deepEqual(opened.progress.checkpoint,won.progress.checkpoint);
  assert.deepEqual(opened.progress.balances,won.progress.balances);
  await page.locator('#hub-back').click();await page.locator('#result-panel').waitFor();
  assert.deepEqual((await snap()).progress,opened.progress);
  await page.locator('#return').click();
  await until('hero closed',s=>s.phase==='world'&&!s.paused);await record('confirmed recruit '+hero);return;
 }
 await page.locator('#return').waitFor({state:'visible'});const t=Date.now();await page.locator('#return').click();await until('world returned',s=>s.phase==='world'&&s.renderer.activeScene==='game-world');await record('return world',{transitionMs:Date.now()-t});}
async function repeat(place,id,gain,card='activity'){
 await goWorld(place);
 const before=await until('ready for another outing',s=>s.phase==='world'&&s.view.canScout);
 const cycle=performance.now(),site=before.view.encounter.id,mode=id.startsWith('watch')?'Дозор':'Охота';
 assert.equal(await page.locator('#explore').textContent(),'Разведать · '+mode);
 await page.locator('#explore').click();
 await until('default activity preview',s=>s.phase==='scout'&&s.view.encounter.id===(card==='alternative'?'watch-forest':id));
 if(card==='alternative'){
   await page.locator('#alternative').click();
   await until('chosen alternate task',s=>s.phase==='scout'&&s.view.encounter.id===id);
 }
 assert.equal(await page.locator('#'+card).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#'+card).textContent(),({'hunt-woods':'Одноглазое','hunt-river':'Пересвист','hunt-trail':'Звериная тропа','watch-forest':'Лесная напасть','watch-night':'Ночной налёт','watch-smoke':'Дым над дорогой'})[id]+' · 2 энергии · +'+gain+' прип.');
 await page.locator('#ordinary-repeat').click();
 await until('ordinary preview',s=>s.phase==='scout'&&s.view.encounter.id===site);
 assert.equal(await page.locator('#ordinary-repeat').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#enter').textContent(),'Исследовать повторно · 2 энергии');
 assert.match(await page.locator('#scout-reward').textContent(),/без награды/);
 if(id==='hunt-woods'){
   await context.setOffline(true);
   await page.locator('#decline').click();
   const left=await until('cancel offline',s=>s.phase==='world');
   assert.deepEqual(left.progress.balances,before.progress.balances);
   assert.deepEqual(left.progress.attemptLedger,before.progress.attemptLedger);
   await page.locator('#explore').click();
   await until('reopened offline',s=>s.phase==='scout'&&s.view.encounter.id===id);
   await context.setOffline(false);
 }else await page.locator('#'+card).click();
 await until('repeat preview',s=>s.phase==='scout'&&s.view.encounter.id===id);
 assert.ok(await page.locator('#enter').isDisabled());
 const selectedAt=performance.now();
 await page.locator('#recipient').selectOption('vasilisa');
 assert.equal(await page.locator('#enter').textContent(),mode+' · 2 энергии');
 const watch=id.startsWith('watch'),material=watch?'обучение +15 · знания +2 · материалы +1':'обучение +20 · знания +1 · материалы +2';
 const preview=await page.locator('#scout-reward').textContent();
 assert.equal(preview,'За победу · +'+gain+(watch?' припаса':' припасов')+' · '+material+' · каждому в отряде +'+(watch?25:35)+' опыта · '+(watch?2:3)+' фрагм. выбранному герою.');
 await capture(id);const sentAt=performance.now();
 await page.locator('#enter').click();
 const started=await until('new outing',s=>s.phase==='arena'&&s.progress.session?.encounterId===id);assert.equal(started.progress.session.target,'vasilisa');
 await fight();
 const paid=await until('committed outing',s=>s.result?.committed);
 const resultAt=performance.now();
 const receipt=await page.locator('#result-reward').textContent();
 const next=await page.locator('#result-next').textContent();
 assert.ok(receipt.startsWith('Получено сейчас · '+gain+(watch?' припаса':' припасов')+' · '+material+' · '),receipt);
 assert.ok(receipt.includes('Василиса +'+(watch?2:3)+' фрагм. · Потрачено энергии 2'),receipt);
 assert.equal(next,'Доступно дальше · '+({'hunt-woods':'Охота · Пересвист','hunt-river':'Охота · Звериная тропа','hunt-trail':'Охота · Одноглазое','watch-forest':'Дозор · Ночной налёт','watch-night':'Дозор · Лесная напасть','watch-smoke':'Дозор · Лесная напасть'})[id]);
 await returnWorld();
 const after=await snap();
 assert.equal(after.progress.balances.supplies,before.progress.balances.supplies+gain);
 assert.equal(after.progress.growth.book.vasilisa.fragments,before.progress.growth.book.vasilisa.fragments+(watch?2:3));
 assert.deepEqual(after.progress.restoredIds,before.progress.restoredIds);
 assert.deepEqual(after.progress.rewardedIds,before.progress.rewardedIds);
 assert.deepEqual(after.progress.items,before.progress.items);
 await record('activity settled '+id,{audio:after.audio,receipt,next,
  cycleMs:performance.now()-cycle,scoutAndDecisionMs:selectedAt-cycle,recipientAndCaptureMs:sentAt-selectedAt,entryThroughAckMs:resultAt-sentAt,
  simulatedTicks:paid.tick,cancelReopen:id==='hunt-woods',spent:paid.progress.attemptLedger[started.progress.session.id].spent});
}
async function yard(){
 await goWorld('yard');
 const before=await until('yard available',s=>s.view.canScout);
 assert.ok(before.progress.heroes.dobrynya&&before.progress.heroes.vasilisa);
 await openParty(page);
 for(const [slot,hero] of [[1,'dobrynya'],[2,'vasilisa']]){
  await page.locator('[data-ui="slot:'+slot+'"]').click();
  await page.locator('[data-ui="assign:'+hero+'"]').click();await page.locator('#action-confirm').click();
  await until('earned hero '+hero,s=>s.progress.checkpoint.squadIds[slot]===hero);
 }
 await page.locator('#collection-close').click();
 await until('party ready',s=>s.phase==='world'&&!s.paused);
 await lead('vanguard');
 await enter('q11-s5');
 await capture('yard-battle');await fight();
 const won=await until('smith rescued',s=>s.result?.committed);
 assert.equal(won.result.kind,'victory');
 assert.equal(won.progress.balances.supplies,before.progress.balances.supplies+10);
 assert.equal(won.progress.rewardedIds.filter(x=>x==='q11-first-s5').length,1);
 assert.ok(won.enemies.some(e=>e.definitionId==='likho'&&!e.hp));
 await returnWorld();
 await until('workshop available',s=>s.view.canUpgrade);
 await page.locator('#workshop-open').click();
 const id=won.progress.equipment.vanguard;
 await capture('workshop');
 await page.locator('#upgrade-'+id).click();await page.locator('#action-confirm').click();
 const paid=await until('upgrade saved',s=>s.progress.items[id].level===2);
 assert.equal(paid.progress.balances.supplies,won.progress.balances.supplies-4);
 assert.equal(paid.progress.balances.craft,won.progress.balances.craft-2);
 await page.locator('#collection-close').click();
 await page.locator('#map-open').click();
 assert.match(await page.locator('#map-hint').textContent(),/6\/6/);
 assert.match(await page.locator('#map-places [data-place=yard]').textContent(),/Мастерская открыта/);
 await capture('restored-map');await page.locator('#map-close').click();
 await record('S5 rescued smith and paid upgrade',{audio:won.audio,squad:won.progress.checkpoint.squadIds});
 await page.reload();await waitForControlledBoot(page,65000);
 const back=await until('paid upgrade retained',s=>s.phase==='world'&&s.view.canUpgrade);
 assert.deepEqual(back.progress.items,paid.progress.items);
 assert.equal(back.progress.balances.supplies,paid.progress.balances.supplies);
}
async function referenceSquad(){
 await openParty(page);
 for(const [slot,hero] of [[1,'ivan'],[2,'yaga']]){
  await page.locator('[data-ui="slot:'+slot+'"]').click();await page.locator('[data-ui="assign:'+hero+'"]').click();await page.locator('#action-confirm').click();
  await until('reference squad '+hero,s=>s.progress.checkpoint.squadIds[slot]===hero);
 }
 await openHero(page,'ivan');await page.locator('[data-ui="go:skills"]').click();assert.match(await page.locator('.hub article').textContent(),/Прицельный выстрел/);assert.match(await page.locator('.hub article').textContent(),/Ускользающая стрела/);
 await page.locator('#collection-close').click();await until('reference squad committed',s=>s.phase==='world'&&!s.paused);
}
async function swapTo(hero){
 const began=performance.now(),elapsed=()=>Math.ceil(performance.now()-began);
 const remaining=()=>{const left=REQUIRED_KIT_SWAP_LIMIT_MS-elapsed();assert.ok(left>0,'Kit readiness deadline');return left;};
 let prepared,expected;
 do{
   const current=await until('kit swap ready',s=>s.phase==='arena'&&!s.paused&&s.view.canSwap&&s.view.cooldowns.swap===0,remaining());
   expected=swapIdentity(current);
   prepared=await armNativeSwap(page,{expected,target:hero,urgent:false});
   readinessEvidence.push({scope:'required-kit-swap',...prepared});
   assert.notEqual(prepared.status,'result','Kit battle ended before required input');
   if(!validateSwapReadiness(prepared,expected,hero,false))await page.waitForTimeout(Math.min(70,remaining()));
 }while(prepared.status==='deferred');
 assert.equal(prepared.status,'armed');
 const attempt=await sendPreparedSwap(prepared,expected,hero,remaining(),'required-kit-swap');
 attempt.windowMs=REQUIRED_KIT_SWAP_LIMIT_MS;
 attempt.proof=validateKitSwapTrace(attempt.trace,attempt.marker,expected,hero);
 const after=await until('active '+hero,s=>s.player.heroId===hero,remaining());
 assert.deepEqual(swapIdentity(after),{...expected,hero});
 attempt.elapsedMs=elapsed();assert.ok(attempt.elapsedMs<=REQUIRED_KIT_SWAP_LIMIT_MS);
 attempt.outcome='verified-delivery';console.log('PASS required kit native swap '+JSON.stringify(attempt.proof));
}
async function probeRealCheckpointSwapGate(){
 const before=await snap();assert.equal(before.player.heroId,'yaga');
 await page.evaluate(()=>{window.__holdMapCheckpoint=true;});
 try{
   // Reuse the existing real IDB transaction keep-alive mechanism from the
   // map ACK test. No seeded state, changed clock, fake receipt or input.
   await page.waitForFunction(()=>{
     const s=window.restoreGame?.snapshot();
     return window.__mapCheckpointHeld&&s?.saving&&s.phase==='arena'&&!s.paused&&s.view.canSwap;
   },null,{timeout:10000});
   const held=await snap(),expected=swapIdentity(held);
   assert.deepEqual(expected,swapIdentity(before));
   const observed=await armNativeSwap(page,{expected,target:'vanguard',urgent:false});
   assert.equal(observed.status,'deferred');assert.equal(observed.reason,'saving');
   assert.equal(observed.observation.buttonDisabled,true);
   assert.equal(observed.observation.canSwap,true);
   assert.equal(await page.evaluate(()=>!!window.__ciNativeSwap),false,'Blocked input must not arm or dispatch');
   checkpointProbe={held:observed,session:expected,noObserverArmed:true,released:false};
 }finally{await page.evaluate(()=>{window.__holdMapCheckpoint=false;});}
 const ack=await until('real checkpoint ACK before kit input',s=>s.phase==='arena'&&!s.paused&&s.view.canSwap&&s.player.heroId==='yaga');
 assert.deepEqual(swapIdentity(ack),swapIdentity(before));
 checkpointProbe.released=true;checkpointProbe.ackTick=ack.progress.session.attempt.resume.tick;
 validateCheckpointSwapGate(checkpointProbe,swapIdentity(before));
 await record('real checkpoint blocks swap preflight without input then ACK releases',{checkpointProbe});
}
async function referenceRetreat(){
 const before=await snap(),session=before.progress.session.id;
 const hold=before.player.heroId==='ivan';
 if(hold)await page.evaluate(()=>{window.__holdMapCheckpoint=true;});
 try{
  if(hold)await page.waitForFunction(()=>window.__mapCheckpointHeld&&window.restoreGame.snapshot().saving,null,{timeout:10000});
  await page.locator('#retreat').click();
  if(hold){
   const intent=await snap();
   assert.ok(intent.saving&&intent.result?.kind==='retreat'&&!intent.result.committed);
   assert.equal(intent.progress.session.id,session);
  }
 }finally{if(hold)await page.evaluate(()=>{window.__holdMapCheckpoint=false;window.__mapCheckpointHeld=false;});}
 const done=await until('reference retreat committed',s=>s.result?.kind==='retreat'&&s.result.committed);
 assert.equal(done.progress.attemptLedger[session].spent,done.progress.attemptLedger[session].cost);
 assert.deepEqual(done.progress.restoredIds,before.progress.restoredIds);assert.deepEqual(done.progress.rewardedIds,before.progress.rewardedIds);
 await returnWorld();
}
async function lead(hero){await until('world leader ready',s=>s.phase==='world');await page.locator('#hero-'+hero).click();await until('world leader '+hero,s=>s.progress.checkpoint.activeHeroId===hero);}
async function probeKits(){
 await page.locator('#ability2').click();await until('real personal shield',s=>s.heroCombat.vanguard.shield?.hp===30);await record('vanguard real shield');
 await referenceRetreat();await lead('ivan');await enter('q11-s1');
 // Start at the real spawn, at ranged distance. Do not walk into the enemy's
 // strike before testing a released projectile; interruptions retain their tests.
 // Preflight both centres before starting the combo. One native press each,
 // without waiting for layout stability during a live interrupt window.
 const points=await page.evaluate(()=>['ability1','ability2'].map(id=>{
  const button=document.getElementById(id),r=button.getBoundingClientRect();
  const x=r.left+r.width/2,y=r.top+r.height/2;
  if(button.disabled||!button.contains(document.elementFromPoint(x,y)))throw Error('Unavailable skill '+id);
  return [x,y];
 }));
 await page.mouse.click(...points[0]);
 const marked=await until('released arrows actually mark',s=>s.enemies.some(e=>e.hp>0&&e.status?.markUntil>s.tick));
 const victim=marked.enemies.find(e=>e.hp>0&&e.status?.markUntil>marked.tick);
 assert.equal(marked.player.heroId,'ivan');
 assert.ok(marked.view.canAbility2);
 await page.mouse.click(...points[1]);
 await until('precision consumes existing mark at contact',s=>s.enemies.some(e=>e.id===victim.id&&e.hp<victim.hp&&e.status?.markUntil===0));
 await record('Ivan real mark and precision reaction');
 await referenceRetreat();await lead('yaga');await enter('q11-s1');
 await probeRealCheckpointSwapGate();
 // The ACK can arrive inside the first claw wind-up. Cast once during
 // recovery, when the same gesture isn't interrupted by that contact.
 const ready=await until('upyr recovery for circle',s=>s.player.heroId==='yaga'&&s.view.canAbility2&&
  s.enemies.some(e=>e.hp>0&&e.definitionId==='upyr'&&e.cycle.recovery&&!e.telegraph&&e.attackCooldown>.55));
 const point=await page.locator('#ability2').evaluate(button=>{
  const r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  if(button.disabled||!button.contains(document.elementFromPoint(x,y)))throw Error('Circle unavailable');
  return [x,y];
 });
 await page.mouse.click(...point);
 await until('real placed circle',s=>s.tactics.zones.some(z=>z.owner==='yaga'));
 await swapTo('vanguard');await until('circle survives real swap',s=>s.tactics.zones.some(z=>z.owner==='yaga'));
 await record('Yaga real circle retains original owner after swap',{preCastTick:ready.tick});tacticalProbed=true;
}
async function shortStage(stage,place){await goWorld(place);await enter('q11-'+stage);if(stage==='s1'){const entry=await snap();assert.equal(entry.view.wave.current,1);assert.equal(entry.renderer.art.creatureResidency.resident.length,3);}if(stage==='s1'&&allowTacticalProbe&&!tacticalProbed&&last.progress.checkpoint.squadIds.includes('ivan'))await probeKits();await move({x:630,y:380},true);await fight();if(stage==='s1'){const complete=await snap();assert.equal(complete.view.wave.current,2);assert.ok(complete.enemies.some(e=>e.definitionId==='volkolak'&&e.hp===0));}await returnWorld();await until('encounter packs released',s=>!s.renderer.art.creatureResidency?.resident.length);}
async function mapDuringCheckpoint(){
 await page.evaluate(()=>{window.__holdMapCheckpoint=true;});
 try{
  await page.waitForFunction(()=>window.__mapCheckpointHeld&&window.restoreGame?.snapshot().saving,null,{timeout:10000});
  assert.equal(await page.locator('#map-open').isEnabled(),true,'Read-only map blocked by background save');
  await page.locator('#map-open').click();await page.locator('#map-panel').waitFor({state:'visible'});
  assert.equal(await page.locator('#map-places [data-place=secret]').count(),1,'Discovered secret missing from map');
  const held=await snap();assert.ok(held.saving&&held.paused);await page.waitForTimeout(140);assert.equal((await snap()).tick,held.tick,'Map must pause actual combat');
 }finally{await page.evaluate(()=>{window.__holdMapCheckpoint=false;});}
 await until('checkpoint ACK with map open',s=>s.paused);await record('read-only map and discovered secret survive delayed battle ACK');
 await page.locator('#map-close').click();await until('map returns to real battle',s=>s.phase==='arena'&&!s.paused);
}
async function lair(order){
 await goWorld('lair');
 // The first download of optional art needs a connection, including after a cold map reload.
 await context.setOffline(false);
 await enter('q11-s6');
 await page.waitForTimeout(380);
 const s=await snap(),session=s.progress.session.id;
 assert.deepEqual(s.renderer.art.creatureResidency.resident,['creature-body','creature-heads-a']);
 assert.equal(s.enemies.length,3);
 assert.equal(s.view.maxBossHp,s.enemies.reduce((n,e)=>n+e.maxHp,0));
 const {scrollX,scrollY,zoom}=s.renderer.art.camera,{width,height}=page.viewportSize();
 const head=s.enemies[0],{point}=headPose(head);
 await page.touchscreen.tap((point.x-scrollX-width/2)*zoom+width/2,(point.y-scrollY-height/2)*zoom+height/2);
 await until('native head selection',v=>v.view.manualTargetId===head.id);
 await capture('lair-'+order);
 await until('S6 checkpoint with target',v=>v.progress.session.attempt.resume.targetId===head.id);
 await context.setOffline(true);await page.reload();await waitForControlledBoot(page,65000);
 const back=await until('resume S6 offline',v=>v.phase==='arena'&&v.paused&&v.renderer.activeScene==='game-arena');
 assert.equal(back.progress.session.id,session);
 assert.equal(back.view.manualTargetId,head.id);
 assert.deepEqual(back.enemies,back.progress.session.attempt.resume.enemies);
 assert.deepEqual(back.tactics.dragon,back.progress.session.attempt.resume.tactics.dragon);
 await page.locator('#resume').click();await until('resume S6 action',v=>!v.paused);

 const seen=new Set(),end=Date.now()+155000;
 while(Date.now()<end){
   const current=await snap();
   if(current.phase==='result')break;
   const living=current.enemies.filter(e=>e.hp>0);
   if(!seen.has(living.length)){
     seen.add(living.length);
     await capture('heads-'+living.length+'-'+order);
   }
   const target=living[0],tell=living.find(e=>e.telegraph)?.telegraph;
   if(tell&&tell.remaining<.22&&current.view.dodgeCharges>0){
     await page.keyboard.press('Space');await page.waitForTimeout(240);continue;
   }
   if(Math.hypot(target.x-current.player.x,target.y-current.player.y)>130){
     await move({x:target.x-90,y:target.y},true);continue;
   }
   await page.keyboard.press('1');await page.keyboard.press('2');
   if(current.view.canUltimate)await page.keyboard.press('3');
   await page.waitForTimeout(120);
 }
 assert.equal((await snap()).result?.kind,'victory');
 const won=await until('three heads settled',v=>v.result?.committed);
 assert.ok(won.enemies.every(e=>!e.hp&&!e.telegraph));assert.equal(won.view.bossHp,0);
 assert.equal(won.progress.attemptLedger[session].status,'settled');
 assert.equal(won.progress.rewardedIds.filter(id=>id==='q11-first-s6').length,1);
 assert.ok(won.progress.restoredIds.includes('q11-r6'));
 assert.equal(won.audio.status,'running');
 assert.ok(['fireball','breath','lunge'].some(move=>won.audio.counts[move]>0),'Missing live dragon warning');
 assert.ok(won.audio.peakEffects<=6);
 assert.equal(await page.locator('#result-title').textContent(),'Лесоречье свободно');
 assert.match(await page.locator('#resident').textContent(),/Степан/);
 assert.match(await page.locator('#result-reward').textContent(),/24 припаса.*обучение \+80.*знания \+5.*материалы \+6/);
 await record('S6 offline victory '+order,{session,audio:won.audio});
 await returnWorld();await until('lair packs released',v=>!v.renderer.art.creatureResidency?.resident.length);
 await page.reload();await waitForControlledBoot(page,65000);
 await until('pass saved',v=>v.phase==='world'&&v.progress.restoredIds.includes('q11-r6'));
 assert.equal(await page.locator('#objective').textContent(),'Свободный перевал');
 await capture('free-pass-'+order);
}
async function adventure(route){
 await goWorld('thicket');await enter('q11-s4');const before=await snap(),returnPoint=before.progress.session.checkpoint.point;
 assert.equal(before.renderer.art.sections.mapId,ADVENTURE_MAP.id);assert.ok(before.renderer.art.sections.resident<=16);assert.equal(before.renderer.art.creatureResidency.resident.length,5);assert.equal(before.enemies.find(e=>e.id.endsWith(':source')).kind,'object');
 await page.locator('#map-open').click();assert.equal(await page.locator('#map-places [data-place=secret]').count(),0,'Undiscovered secret leaked on map');await capture('adventure-map-'+route);await page.locator('#map-close').click();
 const pathIds=route==='upper'?['entry-fork','upper-a','upper-b','upper-c','last-a','last-b']:route==='lower'?['entry-fork','lower-a','lower-b','ruins-path','ruins-path','lower-c','last-a','last-b']:['entry-fork','middle-a','secret-path','secret-path','middle-b','last-a','last-b'];
 let reverse=false,reloaded=false;
 for(const id of pathIds){const path=ADVENTURE_MAP.paths.find(p=>p.id===id),points=pathPoints(ADVENTURE_MAP,path);if(id==='secret-path'||id==='ruins-path'){if(reverse)points.reverse();reverse=!reverse;}
  for(const p of points.slice(1))await move(p);
  if(route==='middle'&&id==='middle-b')await mapDuringCheckpoint();
  if(route==='upper'&&!reloaded&&id==='entry-fork'){
   const ack=await until('durable attempt checkpoint',s=>s.progress.session?.attempt?.resume.tick>0);
   const held=ack.progress.attemptLedger[ack.progress.session.id];assert.equal(held.status,'reserved');
   await context.setOffline(true);await page.reload();await waitForControlledBoot(page,65000);
   const resumed=await until('same attempt reopened offline and paused',s=>s.phase==='arena'&&s.paused&&s.renderer.activeScene==='game-arena',30000);
   assert.equal(resumed.progress.session.id,ack.progress.session.id);assert.notEqual(resumed.progress.session.attempt.runId,ack.progress.session.attempt.runId);
   assert.deepEqual(resumed.progress.attemptLedger[ack.progress.session.id],held);
   const durable=resumed.progress.session.attempt.resume;assert.ok(durable.tick>=ack.progress.session.attempt.resume.tick);
   assert.deepEqual(resumed.heroHp,durable.heroHp);assert.deepEqual(resumed.visitedPlaces,durable.visitedPlaces);
   assert.ok(Math.hypot(resumed.player.x-durable.player.x,resumed.player.y-durable.player.y)<1);
   await record('same S4 attempt resumed offline',{sessionId:ack.progress.session.id,tick:durable.tick});
   if(!faultInjected){
    // Deliberate storage-fault injection, NOT a debug win or normal app closure.
    // The following route is replayed with ordinary input after recovery.
    faultInjected=true;await context.setOffline(false);
    const prior=await snap(),sessionId=prior.progress.session.id;
    await page.evaluate(async()=>{
     const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('restore-game');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     await new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite'),st=tx.objectStore('state'),r=st.get('current');
      r.onsuccess=()=>{const save=r.result;save.session.attempt.resume.player.x=-500;st.put(save,'current');};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();
    });
    await page.reload();await waitForControlledBoot(page,65000);
    const recovered=await until('confirmed fault returned once to world',s=>s.phase==='world'&&s.progress.attemptLedger?.[sessionId]?.status==='released');
    assert.equal(recovered.progress.session,null);assert.equal(recovered.progress.balances.energy,prior.progress.balances.energy+held.cost);
    for(const key of ['heroes','items','equipment','rewardedIds','restoredIds','checkpoint'])assert.deepEqual(recovered.progress[key],prior.progress[key]);
    assert.equal(await page.locator('#notice').textContent(),'Повреждённую точку боя восстановить нельзя. Резерв энергии возвращён один раз; постоянный прогресс сохранён.');
    await page.reload();await waitForControlledBoot(page,65000);const again=await until('fault reload stays released',s=>s.phase==='world');
    assert.equal(again.progress.balances.energy,recovered.progress.balances.energy);assert.deepEqual(again.progress.attemptLedger,recovered.progress.attemptLedger);
    await record('injected unrecoverable checkpoint released reserve exactly once');return adventure(route);
   }
   await context.setOffline(false);await page.locator('#resume').click();await until('resume released',s=>!s.paused);reloaded=true;
  }
 }
 if(route==='middle'){await page.locator('#map-open').click();await page.locator('#map-panel').waitFor({state:'visible'});assert.equal(await page.locator('#map-places [data-place=secret]').count(),1,'Discovered secret missing from map');await page.locator('#map-close').click();}
 await capture('source-'+route);await fight(true);await until('source result',s=>s.result?.committed);
 const completed=await snap();assert.ok(completed.enemies.some(e=>e.hp>0),'Optional enemies unexpectedly all required');await record('S4 '+route+' source victory',{aliveOptional:completed.enemies.filter(e=>e.hp>0).length});
 await returnWorld();const back=await snap();assert.ok(Math.hypot(back.player.x-returnPoint.x,back.player.y-returnPoint.y)<1);
 assert.equal(back.renderer.art.sections.mapId,WORLD_MAP.id);assert.ok(back.renderer.art.mapSurfaceKeys.every(key=>key.includes(WORLD_MAP.id)));assert.equal(back.renderer.art.sections.keys.some(key=>key.includes(ADVENTURE_MAP.id)),false);
}
try{
 mkdirSync('evidence',{recursive:true});
 for(const order of orders){
  // The tactical kit and corrupt-checkpoint cases belong to the forward order.
  // Each independently runnable order retains its original real input and fresh profile.
  allowTacticalProbe=order==='S3-S4'; tacticalProbed=false; faultInjected=false;checkpointProbe=null;
  context=await browser.newContext({viewport:{width:956,height:440},isMobile:true,hasTouch:true});await context.addInitScript(measureUploads);
  await context.addInitScript(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(value,...rest){
    const request=put.call(this,value,...rest);
    if(this.name==='state'&&value?.session?.attempt&&window.__holdMapCheckpoint&&!window.__mapCheckpointHeld){
     window.__mapCheckpointHeld=true;const tx=this.transaction;
     // Extend the real transaction with reads; do not mutate gameplay or fake ACK.
     const keep=()=>{if(!window.__holdMapCheckpoint)return;const r=tx.objectStore('control').get('current');r.onsuccess=keep;};keep();
    }
    return request;
   };
  });page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const t=Date.now();await page.goto(process.env.GAME_BASE_URL||'http://127.0.0.1:4173/restore-public/game/');await waitForControlledBoot(page,65000);await until('legacy world ready',s=>s.phase==='world');await record('cold legacy '+order,{coldMs:Date.now()-t});
  await page.locator('#map-open').click();assert.match(await page.locator('#map-hint').textContent(),/Начните с Околицы/);const travel=Date.now();await page.locator('#map-travel').click();await until('new world ready',s=>s.regionId===WORLD_MAP.id&&s.renderer.art.sections?.mapId===WORLD_MAP.id);await record('travel new world '+order,{transitionMs:Date.now()-travel});
  await capture('world-landscape');await page.setViewportSize({width:430,height:932});await page.waitForTimeout(300);await capture('world-portrait');
  await page.locator('#map-open').click();await capture('world-map-portrait');assert.match(await page.locator('#map-hint').textContent(),/0\/6/);await page.locator('#map-close').click();
  if(order==='S3-S4')await page.setViewportSize({width:956,height:440});
  if(order==='S3-S4')await referenceSquad();
  await shortStage('s1','outskirts');
  if(order==='S3-S4'){
   await goWorld('bath');await enter('q11-s2');assert.equal(last.enemies.find(e=>e.id.endsWith(':source')).kind,'object');await fight(true);await until('S2 target result committed',s=>s.result?.committed);await record('S2 real source objective');await returnWorld();
   await shortStage('s3','barricade');await adventure('upper');await adventure('lower');}
  else{await adventure('middle');await shortStage('s3','barricade');}
  await goWorld('lair');assert.equal(await page.locator('#objective').textContent(),'Путь к логову открыт');await record('final physically reached '+order);assert.ok(last.progress.restoredIds.includes('q11-r3')&&last.progress.restoredIds.includes('q11-r4'));assert.equal(last.progress.restoredIds.includes('q11-r2'),order==='S3-S4');assert.equal(last.progress.restoredIds.includes('q11-r5'),false);
  await capture('final-'+order);await context.setOffline(true);await page.reload();await waitForControlledBoot(page,65000);await until('offline map checkpoint',s=>s.regionId===WORLD_MAP.id);await record('offline durable map '+order);
  lairStart=Date.now();await lair(order);lairElapsed+=Date.now()-lairStart;lairStart=0;
  assert.match(await page.locator('#route-compass').textContent(),/Перевал свободен/);
  if(order==='S3-S4'){
   await context.setOffline(false);
   await yard();
  }
  if(order==='S4-S3'){
   await context.setOffline(false);
   await repeat('barricade','hunt-woods',5);
   await repeat('barricade','hunt-river',5);
   await repeat('barricade','hunt-trail',6);
   await repeat('outskirts','watch-night',4);
   // The optional bath was skipped. Meet Bannik through the newly rotated card.
   await repeat('outskirts','watch-smoke',4,'alternative');
   await repeat('outskirts','watch-forest',4);
   await context.setOffline(true);
   await page.reload();await waitForControlledBoot(page,65000);
   const completed=await until('activities persist offline',s=>s.phase==='world');
   assert.equal(Object.keys(completed.progress.guide).length,9);
   assert.equal(completed.progress.guide.dragon,1);
   assert.equal(completed.progress.guide.likho,2);
   assert.equal(completed.progress.rewardedIds.filter(x=>x==='q11-root-cache').length,1);
   assert.equal(completed.progress.guide.solovey,2);
  }
  await page.locator('#guide-open').click();
  await page.locator('#leaf-dragon').click();
  assert.match(await page.locator('#guide-detail').textContent(),/Горыныч.*· 1/);
  if(order==='S4-S3')assert.equal(await page.locator('#guide-grid .unseen').count(),0);
  await capture('guide-'+order);await page.locator('#guide-close').click();
  const saved=await snap();await goWorld('village');await page.locator('#map-open').click();
  // The map stays readable during the ordinary 10 s checkpoint. Travel is a
  // separate write and cannot overlap it. Observe the stationary point's ACK
  // before the one native click. Never force a save or retry a sent action.
  const arrived=await until('village position saved with map open',s=>{
   const cp=s.progress.checkpoint;
   return s.phase==='world'&&s.paused&&!s.controls.pointerActive&&s.controls.keys===0&&
    s.regionId===WORLD_MAP.id&&cp.regionId===s.regionId&&cp.activeHeroId===s.player.heroId&&
    cp.point.x===s.player.x&&cp.point.y===s.player.y;
  },12000);
  assert.ok(Math.hypot(arrived.player.x-WORLD_MAP.spawn.x,arrived.player.y-WORLD_MAP.spawn.y)<230);
  const t2=Date.now();await page.locator('#map-travel').click();
  await until('legacy returned and sections freed',s=>s.regionId==='borderland'&&!s.renderer.art.sections);
  await record('all map sections freed '+order,{transitionMs:Date.now()-t2,villageRevision:arrived.progress.revision});
  await page.locator('#map-open').click();
  assert.equal(await page.locator('#map-places [data-place]').count(),0);
  assert.match(await page.locator('#map-hint').textContent(),/Перевал свободен/);
  await capture('valley-return-'+order);
  await page.locator('#map-close').click();await until('valley resumed',s=>!s.paused);
  assert.deepEqual(last.renderer.art.mapSurfaceKeys,[]);assert.deepEqual(last.progress.restoredIds,saved.progress.restoredIds);assert.deepEqual(last.progress.heroes,saved.progress.heroes);await context.close();
 }
 assert.deepEqual(errors,[]);writeFileSync(reportPath,JSON.stringify({status:'passed',source:build,orders,elapsedMs:Date.now()-started,rows,errors,swapEvidence,readinessEvidence,checkpointProbe,limitations:'Native browser input and headless WebGL; not physical iPhone, sustained FPS, heat, battery. Scoped chapter objectives and integrated creature asset lifetime; no production tuning or physical device result.'},null,2));
} catch(error){writeFileSync(reportPath,JSON.stringify({status:'failed',source:build,orders,error:String(error),rows,errors,swapEvidence,readinessEvidence,checkpointProbe,last},null,2));if(page)await capture('failure').catch(()=>{});throw error;}
finally{await browser.close();}
