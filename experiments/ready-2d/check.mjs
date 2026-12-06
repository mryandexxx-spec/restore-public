import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {webkit} from '../../game/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const evidence=new URL('./evidence/',import.meta.url);await mkdir(evidence,{recursive:true});
const server=spawn('python',['-m','http.server','4185','--bind','127.0.0.1','--directory',root+'/review'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try{
  for(let i=0;i<30;i++){try{const r=await fetch('http://127.0.0.1:4185/RESTORE-07-ready-2D-probe.html');if(r.ok)break;}catch{}await delay(100);}
  browser=await webkit.launch({headless:true});
  const receipt={kind:'isolated-source-review',physicalIPhone:false,publicMainUnchanged:true,views:[]};
  for(const viewport of [{width:956,height:540},{width:430,height:932}]){
    const context=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:true,recordVideo:viewport.width>600?{dir:root+'/evidence/video',size:viewport}:undefined});
    const page=await context.newPage(),errors=[],failed=[],requests=[];
    page.on('pageerror',e=>errors.push(String(e)));page.on('requestfailed',r=>failed.push(r.url()));page.on('request',r=>requests.push(r.url()));
    await page.goto('http://127.0.0.1:4185/RESTORE-07-ready-2D-probe.html');
    await page.waitForFunction(()=>window.probe?.snapshot().ready,{timeout:30000});
    assert.equal((await page.evaluate(()=>window.probe.snapshot())).phaser,'4.2.1');
    const measured=[];
    if(viewport.width>600){
      for(let i=0;i<40;i++){await delay(1000);const sample=await page.evaluate(()=>window.probe.snapshot());measured.push(sample);if(sample.time>=18.2)break;}
      assert.deepEqual(new Set(measured.map(s=>s.direction)),new Set(['Front','Right_Side','Back','Left_Side']));
      assert.equal(new Set(measured.map(s=>s.action+'/'+s.direction)).size,8,'Walk and Run must each show all four directions');
    }
    await page.selectOption('#action','Walk');await page.selectOption('#direction','Front');
    await delay(190);await page.click('#pause');await delay(80);
    const frozen=await page.evaluate(()=>window.probe.snapshot());await delay(250);
    const again=await page.evaluate(()=>window.probe.snapshot());assert.equal(again.time,frozen.time);assert.equal(again.frame,frozen.frame);assert.deepEqual(again.position,frozen.position);
    await page.click('#step');const stepped=await page.evaluate(()=>window.probe.snapshot());assert.equal(stepped.frame,(frozen.frame+1)%30);
    await page.click('#pause');await page.selectOption('#speed','0.25');
    const start=await page.evaluate(()=>window.probe.snapshot());await delay(800);const slow=await page.evaluate(()=>window.probe.snapshot());
    assert.ok(slow.time-start.time>.12&&slow.time-start.time<.30,`Quarter speed ${slow.time-start.time}`);
    await page.selectOption('#speed','1');await page.selectOption('#action','Attack_1');await page.selectOption('#direction','Right_Side');await delay(1100);
    await page.screenshot({path:root+'/evidence/'+(viewport.width>600?'landscape':'portrait')+'.png'});
    const bounds=await page.evaluate(()=>({w:innerWidth,h:innerHeight,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight,canvas:!!document.querySelector('#game canvas'),storage:localStorage.length,selectAppearance:getComputedStyle(document.getElementById('action')).appearance,bodyText:document.body.innerText,buttons:[...document.querySelectorAll('button,select')].map(e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom};})}));
    assert.equal(bounds.scrollW,bounds.w);assert.equal(bounds.scrollH,bounds.h);assert.ok(bounds.canvas);assert.equal(bounds.storage,0);
    assert.equal(bounds.selectAppearance,'none');
    for(const r of bounds.buttons){assert.ok(r.left>=0&&r.right<=bounds.w&&r.top>=0&&r.bottom<=bounds.h);}
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);assert.equal(requests.filter(u=>!u.startsWith('data:')&&!u.startsWith('http://127.0.0.1:4185/')).length,0);
    receipt.views.push({viewport,errors,failed,layout:{width:bounds.w,height:bounds.h,scrollWidth:bounds.scrollW,scrollHeight:bounds.scrollH},pauseFreeze:true,stepAdvancesOne:true,quarterSpeed:slow.time-start.time,loadedWithoutExternalAssets:true,tourSamples:measured});
    await context.close();
  }
  await writeFile(new URL('checks.json',evidence),JSON.stringify(receipt,null,2));
  console.log(JSON.stringify({pass:true,views:receipt.views.map(v=>v.viewport),videoDirectory:root+'/evidence/video'}));
}finally{await browser?.close();server.kill();}
