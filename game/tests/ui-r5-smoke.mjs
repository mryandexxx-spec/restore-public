import {legacyLoadout} from './legacy-loadout.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {webkit} from 'playwright';
import {waitForControlledBoot} from './controlled-boot.mjs';
import {showRosterModels,openHero,openParty,chooseEquipment,chooseCostume,uiSettled} from './ui-actions.mjs';
const source=JSON.parse(readFileSync('public/build-info.json'));
const report={schema:1,kind:'R5 real state and transaction UI',source,checks:[],captures:[],errors:[],limits:'WebKit emulation, not physical iPhone or sustained performance'};
mkdirSync('evidence',{recursive:true});
const browser=await webkit.launch(),context=await browser.newContext({viewport:{width:440,height:956},isMobile:true,hasTouch:true}),page=await context.newPage();
const end=Date.now()+150000;
page.on('pageerror',e=>report.errors.push(e.message));
await context.addInitScript(()=>{
  // Test-only browser storage fault: abort a genuine result write once. This
  // never seeds progress or manufactures a result/receipt/reward.
  const interval=window.setInterval;
  window.setInterval=function(callback,ms,...args){if(ms===10000)window.__ordinaryCheckpoint=callback;return interval(callback,ms,...args);};
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,...args){
    const request=put.call(this,value,...args);
    if(this.name==='state'&&window.__abortUIResult&&window.restoreGame?.snapshot().phase==='result'){
      window.__abortUIResult=false;this.transaction.abort();
    }
    return request;
  };
});
const snap=()=>page.evaluate(()=>window.restoreGame?.snapshot());
async function until(label,fn,allowError=false){let s;do{s=await snap();if(s?.error&&!allowError)throw Error(label+': '+JSON.stringify(s.error));if(s?.ready&&fn(s))return s;await page.waitForTimeout(35);}while(Date.now()<end);throw Error(label+' timeout');}
async function audit(name){
  await page.evaluate(async()=>{for(const image of document.images)if(image.getClientRects().length)await image.decode();});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('#collection-body [data-actor-preview]')).filter(node=>{const r=node.getBoundingClientRect(),b=node.closest('.bookbody').getBoundingClientRect();return r.bottom>b.top&&r.top<b.bottom;}).every(node=>node.dataset.ready==='true'));
  const result=await page.evaluate(()=>{
    const scope=Array.from(document.querySelectorAll('.cover')).filter(n=>!n.hidden&&!n.inert).at(-1)||document.getElementById('app');
    const controls=Array.from(scope.querySelectorAll('button:not(:disabled),select:not(:disabled)')).filter(el=>el.getClientRects().length&&el.getBoundingClientRect().bottom>0&&el.getBoundingClientRect().top<innerHeight);
    const bad=controls.flatMap(el=>{const r=el.getBoundingClientRect(),scroll=el.closest('.bookbody');if(scroll){const b=scroll.getBoundingClientRect();if(r.top<b.top||r.bottom>b.bottom)return [];}
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return r.width<43.5||r.height<43.5||r.x<0||r.right>innerWidth+.5||r.top<0||r.bottom>innerHeight+.5||!el.contains(hit)?[{id:el.id,ui:el.dataset.ui,r:r.toJSON(),hit:hit?.outerHTML.slice(0,100)}]:[];});
    const body=scope.querySelector('.bookbody');
    return {viewport:[innerWidth,innerHeight],root:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],scroll:[scrollX,scrollY],bad,body:body?{width:body.clientWidth,scrollWidth:body.scrollWidth}:null,controls:controls.length};
  });
  assert.deepEqual(result.root,result.viewport,name+' root scroll');assert.deepEqual(result.scroll,[0,0]);assert.deepEqual(result.bad,[],name+' controls');
  if(result.body)assert.ok(result.body.scrollWidth<=result.body.width+1,name+' horizontal overflow');
  report.checks.push({name,...result});
  const path='evidence/ui-r5-'+name+'.jpg';await page.screenshot({path,type:'jpeg',quality:68});report.captures.push(path);
}
async function both(name){for(const [o,v]of Object.entries({portrait:{width:440,height:956},landscape:{width:956,height:440}})){await page.setViewportSize(v);await page.waitForTimeout(120);await audit(name+'-'+o);}}
async function move(target){const box=await page.locator('#joystick').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;await page.mouse.move(x,y);await page.mouse.down();try{const deadline=Date.now()+12000;do{const s=await snap(),dx=target.x-s.player.x,dy=target.y-s.player.y;if(Math.hypot(dx,dy)<20)return;const sx=(dx-dy)*.72,sy=(dx+dy)*.36,l=Math.hypot(sx,sy)||1;await page.mouse.move(x+sx/l*box.width*.34,y+sy/l*box.width*.34);await page.waitForTimeout(60);}while(Date.now()<deadline);throw Error('real joystick travel timeout');}finally{await page.mouse.up();}}
try{
 await page.goto(process.env.GAME_BASE_URL||'http://127.0.0.1:4173/restore-public/game/');await waitForControlledBoot(page,65000);await legacyLoadout(page);const initial=await until('world',s=>s.phase==='world'&&!s.saving&&!s.paused);assert.equal(initial.buildId,source.pwaBuildId);await both('map');
 assert.equal(await page.locator('#objective-toggle').getAttribute('aria-expanded'),'false');
 const progressBeforeGoal=(await snap()).progress;
 await page.locator('#objective-toggle').click();assert.equal(await page.locator('#objective-detail').isVisible(),true);
 await page.locator('#objective-toggle').click();assert.equal(await page.locator('#objective-detail').isHidden(),true);
 assert.deepEqual((await snap()).progress,progressBeforeGoal,'goal disclosure changed gameplay');
 await page.setViewportSize({width:375,height:812});await audit('map-small-phone');
 const compact=await page.evaluate(()=>({hero:document.querySelector('.hero-button').getBoundingClientRect().height,explore:document.getElementById('explore').getBoundingClientRect().toJSON(),goal:document.getElementById('journey').getBoundingClientRect().toJSON()}));
 assert.ok(compact.hero<=52);assert.ok(compact.explore.width>=200&&compact.explore.height>=56);assert.ok(compact.goal.height<=46);
 report.checks.push({name:'compact HUD, collapsed goal and broad scout target',...compact});
 await page.locator('#collection-open').click();await both('collection');
 assert.equal(await page.locator('#roster .likeness').count(),Object.keys(initial.progress.heroes).length);
 await showRosterModels(page);
 const rosterModel=page.locator('#roster [data-hero="vanguard"] .actor-preview');
 await page.waitForFunction(()=>document.querySelector('#roster [data-hero="vanguard"] .actor-preview')?.dataset.ready==='true',undefined,{timeout:6000});
 assert.equal(await rosterModel.getAttribute('data-item'),initial.progress.equipment.vanguard);
 assert.ok(await rosterModel.locator('canvas').evaluate(canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((n,i)=>i%4===3&&n>0)));
 assert.equal(await page.locator('#roster img').count(),0,'game view substituted a portrait');
 assert.equal(await page.locator('#roster [data-actor-preview]').count(),Object.keys(initial.progress.heroes).length);
 await both('collection-actors');
 const residencyBefore=(await snap()).renderer.art.residency;
 await openHero(page,'ivan');await both('hero');await page.locator('[data-ui="view"]').click();await both('hero-actor');
 const model=page.locator('.actor-preview.master');
 await page.waitForFunction(()=>document.querySelector('.actor-preview.master')?.dataset.ready==='true');
 const initialModel=await model.locator('canvas').evaluate(canvas=>canvas.toDataURL());
 assert.equal(await model.getAttribute('data-outfit'),'forest');assert.deepEqual((await snap()).renderer.art.residency,residencyBefore,'UI preview changed Phaser residency');
 await page.locator('[data-ui="go:equipment"]').click();await until('kit ACK',s=>!s.saving&&!!s.progress.items['probe-composite-bow']);await page.locator('[data-ui="pick:probe-composite-bow"]').click();const beforeCancel=await snap();await both('equipment');
 await page.locator('[data-ui="cancel"]').click();assert.deepEqual((await snap()).progress,beforeCancel.progress,'cancel changed save');
 await chooseEquipment(page,'ivan','probe-composite-bow');const equipped=await until('equipment commit',s=>!s.saving&&s.progress.equipment.ivan==='probe-composite-bow');assert.equal(Object.values(equipped.progress.equipment).filter(x=>x==='probe-composite-bow').length,1);
 await openHero(page,'ivan');await page.locator('[data-ui="go:wardrobe"]').click();
 const saved=(await snap()).progress;
 await context.setOffline(true);
 await page.locator('[data-ui="look:scarlet"]').click();
 await page.locator('.dressing [data-ready="error"]').waitFor();
 assert.equal(await page.locator('[data-ui="apply-look"]').isDisabled(),true);
 assert.deepEqual((await snap()).progress,saved);
 await context.setOffline(false);await page.locator('[data-ui="retry-look"]').click();
 await page.locator('.dressing [data-ready="true"][data-outfit="scarlet"]').waitFor();
 assert.deepEqual((await snap()).progress,saved);
 await both('wardrobe');await page.locator('#hub-back').click();
 assert.deepEqual((await snap()).progress,saved);
 await chooseCostume(page,'ivan','scarlet');await until('costume ACK',s=>!s.saving&&s.progress.costumes.ivan==='scarlet');
 await page.waitForFunction(()=>{const n=document.querySelector('.actor-preview.master');return n?.dataset.ready==='true'&&n.dataset.outfit==='scarlet';});
 assert.equal(await model.getAttribute('data-item'),'probe-composite-bow');
 assert.notEqual(await model.locator('canvas').evaluate(canvas=>canvas.toDataURL()),initialModel,'costume/item preview pixels unchanged');
 await page.evaluate(()=>window.__closedPreview=document.querySelector('.actor-preview.master'));
 await page.locator('#collection-close').click();const closedFrame=await page.evaluate(()=>window.__closedPreview.dataset.frame);await page.waitForTimeout(140);assert.equal(await page.evaluate(()=>window.__closedPreview.dataset.frame),closedFrame,'closed preview kept animating');
 assert.equal(await page.evaluate(()=>window.__closedPreview.querySelector('canvas').width),0,'closed preview retained its pixel buffer');
 report.checks.push({name:'real actor, confirmed outfit/item, selected-only Phaser residency and released preview timer'});
 await openParty(page);await both('squad');
 await page.locator('[data-ui="remove:ranger"]').click();await page.locator('#action-confirm').click();await until('remove ACK',s=>!s.saving&&!s.progress.checkpoint.squadIds.includes('ranger'));
 await page.locator('[data-ui="member:ivan"]').click();await page.locator('#action-confirm').click();await until('add ACK',s=>!s.saving&&s.progress.checkpoint.squadIds.includes('ivan'));
 await page.locator('[data-ui="active:ivan"]').click();await page.locator('#action-confirm').click();await until('active ACK',s=>!s.saving&&s.player.heroId==='ivan');
 await page.locator('#collection-close').click();await move({x:400,y:380});await until('proximity',s=>s.view.canScout&&!s.saving);
 await page.locator('#collection-open').click();
 await page.evaluate(()=>document.getElementById('collection-close').addEventListener('pointerdown',()=>{window.__ordinaryCheckpoint();window.__closeCheckpointAtDown=restoreGame.snapshot().saving;},{once:true}));
 const closeBox=await page.locator('#collection-close').boundingBox();assert.ok(closeBox);
 // One native tap: the successful ACK can hide the close target before a
 // locator's post-action stability retry. Never retry this timing regression.
 await page.mouse.click(closeBox.x+closeBox.width/2,closeBox.y+closeBox.height/2);await until('native close across checkpoint ACK',s=>!s.saving&&!s.paused);
 assert.equal(await page.evaluate(()=>window.__closeCheckpointAtDown),true);assert.equal(await page.locator('#collection-panel').isHidden(),true);report.checks.push({name:'one native close tap during ordinary checkpoint ACK'});
 await page.locator('#explore').click({position:{x:8,y:8}});const scout=await until('scout',s=>s.phase==='scout');await both('scout');
 await page.locator('#scout-prepare').click();await page.locator('#collection-close').click();const returned=await snap();assert.equal(returned.phase,'scout');assert.equal(returned.view.encounter.id,scout.view.encounter.id);assert.deepEqual(returned.player,scout.player);
 await page.locator('#enter').click();await until('arena',s=>s.phase==='arena'&&!s.saving);await both('battle');
 // Rotation cancels a held real joystick pointer; no stuck motion after resize.
 const stick=await page.locator('#joystick').boundingBox();await page.mouse.move(stick.x+stick.width*.75,stick.y+stick.height/2);await page.mouse.down();await until('held movement',s=>s.controls.pointerActive);await page.setViewportSize({width:440,height:956});await page.mouse.up();await until('rotation input cleared',s=>!s.controls.pointerActive&&!s.controls.aiming);
 await page.evaluate(()=>{window.__abortUIResult=true;});const balance=(await snap()).progress.balances;
 await page.locator('#retreat').click();const failed=await until('real aborted result',s=>s.error?.code==='storage'&&!s.saving,true);assert.equal(failed.result.committed,false);assert.equal(await page.locator('#return').isEnabled(),false);await audit('result-storage-error');
 const opBefore=failed.lastCommit;await page.locator('#retry').click();const done=await until('same pending result retry',s=>!s.error&&!s.saving&&s.result?.committed);assert.deepEqual(done.progress.balances,balance);assert.notDeepEqual(done.lastCommit,opBefore);await both('result');
 await page.locator('#return').click();const world=await until('return',s=>s.phase==='world'&&!s.saving);const confirmed=world.progress;await page.reload();await waitForControlledBoot(page,65000);const reopened=await until('reload',s=>s.phase==='world'&&!s.saving);assert.deepEqual(reopened.progress,confirmed,'reload changed confirmed progress');
 assert.deepEqual(report.errors,[]);report.status='passed';console.log('PASS R5 eight live screens, both layouts, cancel/ACK, mixed squad, caller return, rotation, storage abort/retry and reload');
}catch(e){report.status='failed';report.failure=String(e.stack||e);report.last=await snap().catch(()=>null);await page.screenshot({path:'evidence/ui-r5-failure.jpg',type:'jpeg',quality:70}).catch(()=>{});throw e;}
finally{writeFileSync('evidence/ui-r5.json',JSON.stringify(report,null,2));await browser.close();}
