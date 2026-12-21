import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,existsSync,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {waitForControlledBoot} from './controlled-boot.mjs';

const root=resolve(process.env.RESTORE_REFERENCE_DIST||'dist');
const reproduce=process.env.RESTORE_EXPECT_LEGACY_ENTRY_FAILURE==='1';
assert.ok(!reproduce||!process.env.CI,'The negative baseline mode is local-only');
const source=JSON.parse(readFileSync(root+'/build-info.json'));
const base='/restore-public/game/',origin='http://127.0.0.1:4198'+base;
const legacyId='restore-reference-legacy-before-page';
let legacy=false;
// Test precondition only: a previously installed worker knows root/index but not
// the subsequently introduced reference page. No application source is replaced.
const installer=`<!doctype html><meta charset="utf-8"><p>Legacy controller fixture</p><script>
navigator.serviceWorker.register('${base}sw.js',{scope:'${base}',updateViaCache:'none'}).then(async()=>{
 await navigator.serviceWorker.ready;
 if(!navigator.serviceWorker.controller)location.reload();else window.legacyReady=true;
});</script>`;
const legacyWorker=`const id=${JSON.stringify(legacyId)},html=${JSON.stringify(installer)};
self.addEventListener('message',e=>{if(e.data?.type==='RESTORE_GAME_BUILD'&&e.ports[0]){e.ports[0].postMessage({type:'RESTORE_GAME_BUILD',buildId:id});e.ports[0].close();}});
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'&&['${base}','${base}index.html'].includes(new URL(e.request.url).pathname))e.respondWith(new Response(html,{headers:{'Content-Type':'text/html'}}));});`;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.replace(base,'')||'index.html';
 res.setHeader('Cache-Control','no-store');
 if(legacy&&(name==='sw.js'||name==='index.html')){res.setHeader('Content-Type',name==='sw.js'?'text/javascript':'text/html');res.end(name==='sw.js'?legacyWorker:installer);return;}
 const file=resolve(root,name);
 if(!file.startsWith(root+'/')||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');res.end(readFileSync(file));
});
await new Promise(r=>server.listen(4198,'127.0.0.1',r));
const browser=await chromium.launch(process.env.RESTORE_RESOURCE_BROWSER_PATH?{executablePath:process.env.RESTORE_RESOURCE_BROWSER_PATH}:{});
const context=await browser.newContext({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
await context.addInitScript(()=>{
 const open=indexedDB.open;window.referenceOrdinaryDatabaseOpens=0;
 indexedDB.open=function(name,...args){if(location.pathname.endsWith('/creatures.html')&&name==='restore-game')window.referenceOrdinaryDatabaseOpens++;return open.call(this,name,...args);};
});
let page=await context.newPage();
const report={schema:1,source,kind:'Real browser/direct reference entry under a synthetic legacy controller; no save deletion',cases:[]};
async function dump(){return page.evaluate(async()=>{
 const databases=await indexedDB.databases();if(!databases.some(d=>d.name==='restore-game'))throw Error('Missing ordinary game profile');
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('restore-game');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
 const result={};for(const name of [...db.objectStoreNames])result[name]=await new Promise((ok,no)=>{const r=db.transaction(name,'readonly').objectStore(name).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});db.close();return result;
});}
try{
 await page.goto(origin);await waitForControlledBoot(page,65000);await page.waitForFunction(()=>restoreGame.snapshot().ready&&!restoreGame.snapshot().saving);
 await page.locator('#settings-open').click();await page.locator('#fps30').click();await page.waitForFunction(()=>!restoreGame.snapshot().saving);await page.locator('#about-open').click();await page.locator('#demo-open').click();await page.locator('#mock-grant').click();await page.waitForFunction(()=>!restoreGame.snapshot().saving);
 // Switch only the test installation while no game page is open. IndexedDB is
 // retained; the product never unregisters its worker or clears storage.
 await page.evaluate(async()=>{for(const r of await navigator.serviceWorker.getRegistrations())await r.unregister();});
 await page.close();legacy=true;page=await context.newPage();await page.goto(origin);await page.waitForFunction(()=>window.legacyReady,undefined,{timeout:30000});
 const before=await dump();
 await page.evaluate(id=>sessionStorage.setItem('restore-game-update-reload',id),legacyId);
 legacy=false;
 const started=Date.now();await page.goto(origin+'creatures.html?refresh='+source.appVersion);
 await page.waitForFunction(()=>{const s=window.restoreCreatures?.snapshot();return s?.error||s?.ready;},undefined,{timeout:135000});
 const state=await page.evaluate(()=>restoreCreatures.snapshot());
 if(reproduce){assert.equal(state.ready,false);assert.match(state.error,/Не удалось завершить обновление/);report.status='reproduced';report.error=state.error;}
 else {assert.equal(state.error,null);assert.equal(state.ready,true);assert.equal(state.build.sourceSha,source.sourceSha);assert.equal(state.kind,'wolf');
  const id=await page.evaluate(()=>new Promise((ok,no)=>{const c=new MessageChannel(),t=setTimeout(()=>no(Error('identity timeout')),5000);c.port1.onmessage=e=>{clearTimeout(t);c.port1.close();ok(e.data.buildId);};navigator.serviceWorker.controller.postMessage({type:'RESTORE_GAME_BUILD'},[c.port2]);}));
  assert.equal(id,source.pwaBuildId);report.status='passed';report.controllerBuildId=id;
  assert.equal(await page.evaluate(()=>window.referenceOrdinaryDatabaseOpens),0,'Reference entry opened the ordinary save API');
  assert.equal(new URL(page.url()).search,'','Fresh release link must become the cached canonical URL');
  await page.screenshot({path:'evidence/reference-entry-portrait.jpg',type:'jpeg',quality:76});
  await page.waitForFunction(async()=>{for(const name of await caches.keys())if(name.includes('factory-packs')){const keys=await(await caches.open(name)).keys();if(keys.filter(k=>k.url.includes('/creatures/creature-wolf-')).length===2)return true;}return false;});
  await context.setOffline(true);await page.reload();await page.waitForFunction(()=>window.restoreCreatures?.snapshot().ready,undefined,{timeout:40000});
  assert.equal((await page.evaluate(()=>restoreCreatures.snapshot())).error,null);
  assert.equal(await page.evaluate(()=>window.referenceOrdinaryDatabaseOpens),0,'Offline reference opened the ordinary save API');
  report.cases.push({name:'Canonical reference reopens offline after real update',passed:true});
 }
 assert.deepEqual(await dump(),before,'Reference bootstrap changed ordinary profile/receipts');
 report.cases.push({name:'legacy controller with spent reload guard → direct new reference',elapsedMs:Date.now()-started,result:report.status,ordinaryDatabaseUnchanged:true});
 console.log((reproduce?'REPRODUCED':'PASS')+' direct reference upgrade from legacy controller; ordinary profile unchanged');
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally{mkdirSync('evidence',{recursive:true});writeFileSync('evidence/'+(reproduce?'reference-entry-baseline.json':'reference-update.json'),JSON.stringify(report,null,2)+'\n');await context.close();await browser.close();await new Promise(r=>server.close(r));}
