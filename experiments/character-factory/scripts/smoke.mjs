import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import assert from 'node:assert/strict';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),repo=path.resolve(root,'../..');
const require=createRequire(path.join(repo,'game/package.json')),{webkit}=require('playwright');
await fs.mkdir(path.join(root,'evidence'),{recursive:true});
const phaser=path.join(repo,'game/node_modules/phaser/dist/phaser.min.js');
await fs.copyFile(phaser,path.join(root,'dist/phaser.min.js'));
await fs.copyFile(path.join(repo,'game/node_modules/phaser/LICENSE.md'),path.join(root,'dist/PHASER-LICENSE.md'));
const server=http.createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://local').pathname),name=pathname==='/'?'index.html':pathname.slice(1);const file=path.resolve(root,'dist',name);if(!file.startsWith(path.join(root,'dist')+path.sep))throw Error('path');const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html':file.endsWith('.mjs')?'text/javascript':file.endsWith('.json')?'application/json':file.endsWith('.png')?'image/png':'application/javascript');res.end(bytes);}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(4179,'127.0.0.1',r));const browser=await webkit.launch({headless:true});const findings=[];
try{
 for(const viewport of [{width:956,height:540},{width:430,height:932}]){
  const context=await browser.newContext({viewport,recordVideo:{dir:path.join(root,'evidence/video'),size:viewport}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('requestfailed',r=>errors.push(r.url()));
  await page.goto('http://127.0.0.1:4179/');await page.waitForFunction(()=>window.__factoryReady,{timeout:30000});
  for(const outfit of ['teal','ochre']){
   await page.selectOption('#outfit',outfit);
   for(const [clip,event] of [['idle',null],['walk',null],['sword','contact'],['bow','release'],['cast','cast']]){
    await page.click('[data-clip="'+clip+'"]');await page.waitForTimeout(clip==='cast'?1160:clip==='bow'?1060:550);
    const state=await page.evaluate(()=>window.__factory);assert.equal(state.clip,clip);assert.equal(state.outfit,outfit);if(event)assert.equal(state.event,event);
    await page.screenshot({path:path.join(root,'evidence',`${viewport.width}-${outfit}-${clip}.png`)});if(outfit==='teal'&&clip==='bow'){await page.click('#ground');await page.screenshot({path:path.join(root,'evidence',`${viewport.width}-accepted-ground.png`)});await page.click('#ground');}
    // Keep recording through recovery, not just up to the event screenshot.
    // This is visual evidence of each whole original action, not an extra test suite.
    await page.waitForTimeout({idle:1500,walk:550,sword:700,bow:600,cast:700}[clip]);
   }
  }
  await page.click('#pause');const t=await page.evaluate(()=>window.__factory.time);await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.__factory.time),t);
  await page.click('#step');assert.ok(await page.evaluate(()=>window.__factory.time)>t);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight),false);assert.equal(errors.length,0,errors.join('\n'));
  findings.push({viewport,status:'PASS',clips:5,outfits:2,errors});await context.close();
 }
 await fs.writeFile(path.join(root,'evidence/smoke.json'),JSON.stringify({status:'PASS',head:process.env.FACTORY_SOURCE_SHA,findings},null,2));
}finally{await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify(findings));
