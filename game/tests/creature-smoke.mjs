import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,existsSync,statSync,rmSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {waitForControlledBoot} from './controlled-boot.mjs';
import {measureUploads} from './gl-allocation-probe.mjs';
import {beginMotionVideo,finishMotionVideo} from './video-evidence.mjs';

const root=resolve('dist'),mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
let fault='';
const server=createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.replace(/^\/restore-public\/game\//,'')||'index.html',file=resolve(root,name);
 if(!file.startsWith(root+'/')||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404);res.end();return;}
 const data=readFileSync(file),target=name.includes('creature-heads-');
 const send=()=>{if(res.destroyed)return;res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(fault==='corrupt'&&target?Buffer.alloc(data.length,1):data);};
 if(fault==='missing'&&target){res.writeHead(404);res.end();}
 else if(fault==='delay'&&target)setTimeout(send,1200);else send();
});
await new Promise(r=>server.listen(4197,'127.0.0.1',r));
const source=JSON.parse(readFileSync('public/build-info.json'));
const report={schema:1,source,kind:'Isolated real Phaser production reference, native UI; no ordinary attempt/reward commands',cases:[],videos:[],warnings:[]};
mkdirSync('evidence',{recursive:true});
const browser=await chromium.launch(process.env.RESTORE_RESOURCE_BROWSER_PATH?{executablePath:process.env.RESTORE_RESOURCE_BROWSER_PATH}:{});
const context=await browser.newContext({viewport:{width:956,height:540},isMobile:true,hasTouch:true});
await context.addInitScript(measureUploads);
const page=await context.newPage();
page.on('pageerror',e=>report.warnings.push(e.message));
page.on('console',m=>{if(/Texture .*has no frame|Texture.*not found/.test(m.text()))report.warnings.push(m.text());});
const origin='http://127.0.0.1:4197/restore-public/game/';
const snapshot=()=>page.evaluate(()=>window.restoreCreatures?.snapshot());
async function until(label,predicate,timeout=30000){const end=Date.now()+timeout;let s;do{s=await snapshot();if(s?.ready&&!s.loading&&predicate(s))return s;await page.waitForTimeout(30);}while(Date.now()<end);throw Error(label+': '+JSON.stringify(s));}
async function choose(kind,role){if(kind){await page.locator('#'+kind).click();await until('chosen '+kind,s=>s.kind===kind&&!s.error);}if(role){await page.locator('[data-role="'+role+'"]').click();await until('chosen '+role,s=>s.role===role&&!s.error);}}
async function clearHeads(){await page.evaluate(async()=>{for(const name of await caches.keys())if(name.includes('factory-packs')){const cache=await caches.open(name);for(const r of await cache.keys())if(r.url.includes('creature-heads-'))await cache.delete(r);}});}
async function failedChoice(mode){await clearHeads();fault=mode;const before=await snapshot();await page.locator('#dragon').click();await page.waitForFunction(()=>!restoreCreatures.snapshot().loading&&!!restoreCreatures.snapshot().error);const failed=await snapshot();assert.equal(failed.kind,'wolf');assert.deepEqual(failed.resources.resident,before.resources.resident);assert.deepEqual(failed.textures,before.textures);report.cases.push({name:mode+' rejected before replacing current sample',resources:failed.resources,error:failed.error});fault='';}
async function oneHit(id){const before=await snapshot(),count=before.contacts.length;if(before.kind==='dragon')await page.locator('[data-head="'+id+'"]').click();await page.locator('#attack').click();const after=await until('native contact',s=>s.contacts.length>count,18000);assert.equal(after.lastContact.contact,true);return after;}
try{
 // Create ordinary save and install the real shell first, as the in-game link does.
 await page.goto(origin);await waitForControlledBoot(page,65000);await page.waitForFunction(()=>restoreGame.snapshot().ready&&!restoreGame.snapshot().saving);
 const ordinary=await page.evaluate(()=>restoreGame.snapshot().progress);
 await page.locator('#settings-open').click();assert.equal(await page.locator('#creature-samples').getAttribute('href'),'./creatures.html');
 await page.goto(origin+'creatures.html');let s=await until('initial wolf',s=>s.kind==='wolf'&&!s.error);
 assert.equal(s.build.sourceSha,source.sourceSha);report.browser=await browser.version();report.cases.push({name:'cold selected-only wolf',loadMs:s.loadMs,resources:s.resources,gl:await page.evaluate(()=>glSample())});
 const installed=await page.evaluate(async()=>{const result=[];for(const name of await caches.keys())if(name.includes('precache'))for(const r of await(await caches.open(name)).keys())result.push(r.url);return result;});
 assert.equal(installed.some(url=>url.includes('/creatures/creature-')),false);assert.ok(installed.some(url=>new URL(url).pathname.endsWith('/creatures.html')));
 await failedChoice('missing');await failedChoice('corrupt');
 await clearHeads();fault='delay';const before=await snapshot();await page.locator('#dragon').click();await page.locator('#cancel-load').click();await page.waitForTimeout(1500);s=await snapshot();assert.equal(s.loading,false);assert.equal(s.kind,'wolf');assert.deepEqual(s.resources.resident,before.resources.resident);assert.deepEqual(s.textures,before.textures);report.cases.push({name:'cancel delayed load, no late texture',resources:s.resources});fault='';
 await clearHeads();await context.setOffline(true);await page.locator('#dragon').click();await page.waitForFunction(()=>!restoreCreatures.snapshot().loading&&!!restoreCreatures.snapshot().error);s=await snapshot();assert.equal(s.kind,'wolf');assert.deepEqual(s.resources.resident,before.resources.resident);report.cases.push({name:'uncached offline sample refused',resources:s.resources});await context.setOffline(false);
 await page.locator('#release').click();await page.waitForTimeout(100);const releasedBaseline=await page.evaluate(()=>glSample());
 report.releasedBaseline=releasedBaseline;

 for(const [orientation,viewport]of [['landscape',{width:956,height:540}],['portrait',{width:430,height:932}]]){
  await page.setViewportSize(viewport);await choose('wolf','melee');
  await page.locator('#sample-tools summary').click();
  const file='creature-motion-'+orientation+'.webm';rmSync('evidence/'+file,{force:true});
  const video=await beginMotionVideo(page,{name:file,size:viewport});
  await page.locator('[data-pose="walk"]').click();await page.waitForTimeout(1050);await page.locator('#mirror').click();await page.waitForTimeout(1050);s=await snapshot();assert.equal(s.wolf.pose,'walk');assert.equal(s.wolf.mirrored,true);
  await page.locator('[data-pose="attack"]').click();await page.waitForTimeout(750);
  await page.locator('[data-pose="hit"]').click();await page.waitForTimeout(220);
  await page.locator('[data-pose="death"]').click();await page.waitForTimeout(1100);s=await snapshot();assert.equal(s.wolf.frame,39);await page.waitForTimeout(150);assert.equal((await snapshot()).wolf.frame,39);
  await page.screenshot({path:'evidence/creature-wolf-'+orientation+'.jpg',type:'jpeg',quality:76});
  await choose('dragon');await page.locator('[data-pose="attack"]').click();await page.waitForTimeout(1100);await page.locator('#sample-tools summary').click();
  report.videos.push(await finishMotionVideo(video));
  await page.screenshot({path:'evidence/creature-dragon-'+orientation+'.jpg',type:'jpeg',quality:76});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth),false);
  // Every role actually damages every skull. Melee also completes all phases.
  for(const role of ['melee','bow','magic']){
    await choose(null,role);
    for(let id=0;id<3;id++){
      const count=role==='melee'?3:1;
      for(let hit=0;hit<count;hit++)s=await oneHit(id);
      assert.equal(s.boss.hp[id],role==='melee'?0:72);
    }
    assert.ok(s.contacts.every(c=>c.contact));
    if(role==='melee')assert.deepEqual(s.boss.history,[3,2,1,0]);
    report.cases.push({name:orientation+' '+role+' all three skull contacts',boss:s.boss,contacts:s.contacts,resources:s.resources,gl:await page.evaluate(()=>glSample())});
  }
  await page.locator('#pause').click();const paused=await snapshot();await page.waitForTimeout(200);assert.equal((await snapshot()).time,paused.time);await page.locator('#pause').click();
  await page.locator('#release').click();s=await snapshot();assert.equal(s.ready,false);assert.deepEqual(s.resources.resident,[]);assert.deepEqual(s.textures,[]);
  report.cases.push({name:orientation+' explicit release',resources:s.resources,gl:await page.evaluate(()=>glSample())});
  const released=await page.evaluate(()=>glSample());assert.equal(released.live,releasedBaseline.live);assert.equal(released.tracked,releasedBaseline.tracked);
 }
 await choose('dragon','magic');const warm=await snapshot();await context.setOffline(true);await page.reload();s=await until('warm offline wolf',s=>s.kind==='wolf'&&!s.error);await choose('dragon','magic');s=await snapshot();assert.deepEqual(s.resources.resident,warm.resources.resident);report.cases.push({name:'cached packs offline reload and switch',resources:s.resources});
 // Evict the optional pack to prove honest unavailability, then restore online.
 await page.locator('#release').click();await clearHeads();await page.locator('#dragon').click();await page.waitForFunction(()=>!restoreCreatures.snapshot().loading&&!!restoreCreatures.snapshot().error);s=await snapshot();assert.deepEqual(s.resources.resident,[]);report.cases.push({name:'evicted pack offline is recoverable, no fake art',error:s.error});
 await context.setOffline(false);await choose('dragon','magic');await page.locator('#release').click();
 await page.goto(origin);await waitForControlledBoot(page,65000);await page.waitForFunction(()=>restoreGame.snapshot().ready&&!restoreGame.snapshot().saving);const after=await page.evaluate(()=>restoreGame.snapshot().progress);assert.deepEqual(after,ordinary,'Reference changed ordinary durable profile');
 assert.deepEqual(report.warnings,[]);report.passed=true;
 console.log('PASS creature sample: native all roles/heads/phases, both orientations, motion, exact packs, cancel/corruption/offline/eviction/release, ordinary profile preserved');
}catch(error){report.failure=error.message;throw error;}
finally{writeFileSync('evidence/creature-smoke.json',JSON.stringify(report,null,2)+'\n');await context.close();await browser.close();await new Promise(r=>server.close(r));}
