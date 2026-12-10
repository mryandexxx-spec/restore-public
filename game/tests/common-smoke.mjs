// Mandatory short native-input journey. All observations are read-only;
// no test-only game commands, state injection, artificial wins or clock changes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { webkit } from 'playwright';
import { chooseEquipment } from './ui-actions.mjs';
import { waitForControlledBoot } from './controlled-boot.mjs';
import { assertReleaseLabel } from './release-check.mjs';
import { cancelledPreview } from './preview-requests.mjs';
import { DEFAULT_CONTENT } from '../test-build/content.js';
import { commonCaseIds } from '../scripts/ci-shards.mjs';

const source=JSON.parse(readFileSync('public/build-info.json','utf8'));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
assert.equal(source.sourceSha,git('rev-parse','HEAD'));
assert.equal(source.sourceTree,git('rev-parse','HEAD^{tree}'));
if(process.env.GAME_SOURCE_SHA)assert.equal(source.sourceSha,process.env.GAME_SOURCE_SHA);
if(process.env.GAME_BASE_SHA)assert.equal(source.baseSha,process.env.GAME_BASE_SHA);
const base=new URL(process.env.GAME_BASE_URL||'http://127.0.0.1:4173/restore-public/game/');
assert.equal(base.pathname,'/restore-public/game/');
mkdirSync('evidence',{recursive:true});
const started=Date.now(),deadline=started+120000;
const report={schema:1,kind:'mandatory-common-native-input',status:'running',source,checks:[],screenshots:[],
  errors:[],observations:{},limits:'Real WebKit input and read-only state, fresh isolated profile, actual victory and durable reopen. Not physical iPhone or all long-journey contracts.'};
let browser,context,page,last,held=false,closing=false,navigationUntil=0,stage='initialization';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const point=v=>({x:v.x,y:v.y});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const samePoint=(a,b)=>assert.ok(distance(a,b)<=.1,'Return/reopen point changed');
function clean(){assert.deepEqual(report.errors,[],'Unexpected browser/network/navigation error');}
async function snap(){
  assert.ok(Date.now()<deadline,'Common smoke deadline at '+stage);clean();
  let s;
  try{s=await page.evaluate(()=>window.restoreGame?.snapshot()??null);}
  catch(error){if(Date.now()<=navigationUntil&&/execution context|context was destroyed|navigation|target closed/i.test(String(error)))return null;throw error;}
  if(!s){assert.ok(Date.now()<=navigationUntil,'Snapshot disappeared outside expected navigation');return null;}
  last=s;assert.equal(s.error,null,'Application error');
  if(s.ready){assert.equal(s.buildId,source.pwaBuildId);assert.equal(s.renderer?.contextLost,false);}
  return s;
}
async function wait(name,fn,ms=10000){
  const end=Math.min(deadline,Date.now()+ms);
  do{const s=await snap();if(s&&fn(s))return s;await delay(65);}while(Date.now()<end);
  throw Error('Timed out '+name+' phase='+last?.phase+' point='+JSON.stringify(last?.player)+' saving='+last?.saving);
}
const world=ms=>wait('ordinary world',s=>s.ready&&s.phase==='world'&&!s.saving&&!s.paused&&s.renderer?.activeScene==='game-world'&&s.renderer.canvasCount===1&&s.renderer.dynamicBodies===1,ms);
async function click(id){await page.locator(id).click({timeout:6000});}
async function check(id,fn){
  stage=id;const at=Date.now();assert.equal(commonCaseIds[report.checks.length],id);
  await fn();clean();report.checks.push({id,status:'passed',elapsedMs:Date.now()-at});console.log('PASS common '+id);
}
async function picture(name){
  const file='common-'+name+'.jpg';await page.screenshot({path:'evidence/'+file,type:'jpeg',quality:72,timeout:5000});
  report.screenshots.push(file);
}
async function layout(selectors){
  const viewport=page.viewportSize();
  const bounds=await page.evaluate(ids=>({root:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
    controls:ids.map(id=>{const el=document.querySelector(id),r=el?.getBoundingClientRect();return {id,visible:!!(el&&r?.width&&r?.height&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none'),x:r?.x,y:r?.y,w:r?.width,h:r?.height};})}),selectors);
  assert.deepEqual(bounds.root,[viewport.width,viewport.height],'Root scroll');
  for(const c of bounds.controls)assert.ok(c.visible&&c.x>=-1&&c.y>=-1&&c.x+c.w<=viewport.width+1&&c.y+c.h<=viewport.height+1,'Control outside viewport '+JSON.stringify(c));
  return {viewport,...bounds};
}
async function stop(){if(held){await page.mouse.up();held=false;}}
async function move(target){
  const box=await page.locator('#joystick').boundingBox();assert.ok(box&&box.width>0);
  const x=box.x+box.width/2,y=box.y+box.height/2,end=Date.now()+10000;
  await page.mouse.move(x,y);await page.mouse.down();held=true;
  try{
    do{
      const s=await snap();assert.ok(s);assert.equal(s.phase,'world');assert.equal(s.paused,false);
      const dx=target.x-s.player.x,dy=target.y-s.player.y,remaining=Math.hypot(dx,dy);
      if(remaining<=7)return point(s.player);
      const sx=.72*(dx-dy),sy=.36*(dx+dy),length=Math.hypot(sx,sy)||1,strength=Math.min(1,remaining/28);
      await page.mouse.move(x+sx/length*box.width*.4*strength,y+sy/length*box.width*.4*strength);
      await delay(65);
    }while(Date.now()<end);
    throw Error('Native joystick did not reach crossing');
  }finally{await stop();}
}
async function scout(){
  await wait('available crossing',s=>s.phase==='world'&&!s.saving&&!s.paused&&s.view.canScout&&s.view.encounter?.id==='crossing');
  await click('#explore');
  return wait('voluntary scout',s=>s.phase==='scout'&&!s.saving&&s.view.encounter?.id==='crossing');
}
function progressEqual(a,b,keys){for(const key of keys)assert.deepEqual(a[key],b[key],'Durable '+key+' changed');}
let baseline,entry,won,returned,timeout;
async function run(){
  browser=await webkit.launch({headless:true,timeout:30000,env:{...process.env,LIBGL_ALWAYS_SOFTWARE:'1'}});
  report.browser={engine:'webkit',version:browser.version()};
  context=await browser.newContext({viewport:{width:956,height:440},deviceScaleFactor:1,isMobile:true,hasTouch:true,locale:'ru-RU',colorScheme:'dark',reducedMotion:'reduce'});
  page=await context.newPage();page.setDefaultTimeout(6000);
  page.on('console',m=>{if(!closing&&m.type()==='error')report.errors.push('console: '+m.text());});
  page.on('pageerror',e=>{if(!closing)report.errors.push('page: '+e.message);});
  page.on('crash',()=>{if(!closing)report.errors.push('WebKit page crashed');});
  page.on('framenavigated',frame=>{
    if(closing||frame!==page.mainFrame()||frame.url()==='about:blank')return;
    if(Date.now()>navigationUntil||frame.url()!==base.href)report.errors.push('unexpected navigation: '+frame.url());
  });
  page.on('response',r=>{if(!closing&&r.status()>=400)report.errors.push('HTTP '+r.status()+': '+r.url());});
  page.on('requestfailed',request=>{
    if(closing||cancelledPreview(request))return;
    const failure=request.failure()?.errorText||'unknown';
    if(Date.now()<=navigationUntil&&request.isNavigationRequest()&&request.url()===base.href&&/abort|cancel/i.test(failure))return;
    report.errors.push('request failed '+failure+': '+request.url());
  });
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(/^https?:$/.test(url.protocol)&&url.origin!==base.origin){
      report.errors.push('remote request: '+url.href);await route.abort('blockedbyclient');return;
    }
    await route.continue();
  });
  await check('controlled-boot',async()=>{
    navigationUntil=Date.now()+35000;
    await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:25000});
    await waitForControlledBoot(page,30000);baseline=await world(30000);navigationUntil=0;
    assert.deepEqual(baseline.buildInfo,source);assert.ok(baseline.renderer.physicsSteps>0);assert.ok(baseline.renderer.renderFrames>0);
    assert.equal(baseline.renderer.staticBodies,DEFAULT_CONTENT.regions[0].zone.walls.length+1);
    assert.equal(baseline.progress.session,null);assert.equal(baseline.progress.balances.supplies,0);
    assert.deepEqual(baseline.progress.rewardedIds,[]);assert.deepEqual(baseline.progress.restoredIds,[]);
    const controller=await page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL);
    assert.equal(controller,new URL('sw.js',base).href);
    report.observations.boot={controller,release:await assertReleaseLabel(page,source),
      layout:await layout(['#joystick','#collection-open','#hero-vanguard','#settings-open'])};
    await picture('boot');
  });
  await check('owned-staff',async()=>{
    await chooseEquipment(page,'vanguard','spare-staff');
    const equipped=await wait('staff saved',s=>!s.saving&&s.progress.equipment.vanguard==='spare-staff'&&s.player.weaponId==='staff');
    assert.equal(equipped.progress.equipment.ranger,'starter-ranger');
    await click('#collection-close');await world();
    report.observations.equipment={item:equipped.progress.equipment.vanguard,weapon:equipped.player.weaponId};
  });
  await check('scout-decline',async()=>{
    await move({x:452,y:380});const before=await world();
    await scout();await click('#decline');const after=await world();
    samePoint(after.player,before.player);assert.equal(after.progress.session,null);
    progressEqual(after.progress,before.progress,['balances','rewardedIds','restoredIds','equipment','items']);
    report.observations.decline={voluntary:true,unchanged:true,point:point(after.player)};
  });
  await check('native-enter',async()=>{
    const scouted=await scout();entry=point(scouted.player);await click('#enter');
    const arena=await wait('saved arena',s=>s.phase==='arena'&&s.ready&&!s.saving&&!s.paused&&s.progress.session&&s.renderer?.activeScene==='game-arena'&&s.renderer.dynamicBodies===s.enemies.length+1);
    assert.equal(arena.progress.session.encounterId,'crossing');samePoint(arena.progress.session.checkpoint.point,entry);
    assert.equal(arena.renderer.art.arena,arena.view.encounter.arenaId);
    report.observations.entry={encounter:arena.progress.session.encounterId,point:entry,layout:await layout(['#joystick','#ability1','#ability2','#ultimate','#dodge','#retreat'])};
  });
  await check('real-fight-victory',async()=>{
    let actions=0,sawHit=false,sawAuto=false,previous=null,physicsStart=null;
    const end=Date.now()+35000;
    do{
      const s=await snap();assert.ok(s);
      if(s.phase==='result')break;
      assert.equal(s.phase,'arena');assert.equal(s.paused,false);
      physicsStart??=s.renderer.physicsSteps;
      const hp=s.enemies.reduce((n,e)=>n+e.hp,0);
      if(previous!==null&&hp<previous)sawHit=true;
      previous=hp;if(s.view.cooldowns.auto>0)sawAuto=true;
      for(const [flag,key] of [['canAbility1','1'],['canAbility2','2'],['canUltimate','3']])
        if(s.view[flag]){await page.keyboard.press(key);actions++;}
      await delay(130);
    }while(Date.now()<end);
    won=await wait('real committed victory',s=>s.phase==='result'&&s.result?.committed&&!s.saving,6000);
    assert.equal(won.result.kind,'victory');assert.equal(won.result.encounterId,'crossing');assert.equal(won.result.firstClear,true);
    assert.ok(actions>0&&sawHit&&sawAuto&&won.renderer.physicsSteps>physicsStart,'Actual input/hit/auto/physics proof missing');
    assert.equal(won.progress.session,null);assert.equal(won.progress.balances.supplies,8);
    assert.deepEqual(won.progress.rewardedIds,['first-crossing']);assert.deepEqual(won.progress.restoredIds,['old-bridge']);
    assert.match(await page.locator('#result-reward').textContent(),/8 припасов/);
    report.observations.combat={actions,sawHit,sawAuto,physicsAdvanced:true,firstClear:true,kind:'victory',encounter:'crossing',supplies:8,rewardedIds:won.progress.rewardedIds,restoredIds:won.progress.restoredIds};
    await picture('victory');
  });
  await check('return-restoration',async()=>{
    await wait('enabled return',s=>s.phase==='result'&&s.result?.committed&&!s.saving&&s.view.canReturn);
    await click('#return');returned=await world();samePoint(returned.player,entry);
    assert.equal(returned.progress.session,null);assert.equal(returned.renderer.staticBodies,DEFAULT_CONTENT.regions[0].zone.walls.length);
    progressEqual(returned.progress,won.progress,['balances','rewardedIds','restoredIds','equipment','items','heroes']);
    report.observations.return={samePoint:true,restoredBridge:true,point:point(returned.player)};
  });
  await check('durable-reopen',async()=>{
    navigationUntil=Date.now()+25000;
    await page.reload({waitUntil:'domcontentloaded',timeout:20000});await waitForControlledBoot(page,23000);
    const loaded=await world(23000);navigationUntil=0;
    assert.deepEqual(loaded.buildInfo,source);assert.equal(loaded.progress.session,null);
    progressEqual(loaded.progress,returned.progress,['balances','rewardedIds','restoredIds','equipment','items','heroes','settings']);
    samePoint(loaded.player,returned.progress.checkpoint.point);
    await page.setViewportSize({width:440,height:956});await delay(180);await world();
    report.observations.reopen={sameProfile:true,progressEqual:true,point:point(loaded.player),
      release:await assertReleaseLabel(page,source),layout:await layout(['#joystick','#collection-open','#hero-vanguard','#settings-open'])};
    await picture('reopen');
  });
  assert.deepEqual(report.checks.map(x=>x.id),commonCaseIds);clean();report.status='passed';
}
try{
  await Promise.race([run(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Common smoke exceeded 120-second deadline')),120000);})]);
}catch(error){
  report.status='failed';report.failure={stage,message:String(error),stack:error?.stack};report.last=last;
  console.error('FAIL common '+stage+': '+String(error));process.exitCode=1;
  if(page)try{await picture('failure');}catch{}
}finally{
  clearTimeout(timeout);closing=true;try{await stop();}catch{}try{await browser?.close();}catch{}
  report.elapsedMs=Date.now()-started;writeFileSync('evidence/common-smoke.json',JSON.stringify(report,null,2)+'\n');
}
