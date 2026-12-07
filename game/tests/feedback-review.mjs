import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { webkit } from 'playwright';
import { assertActorAttachment } from './actor-render-check.mjs';
import { beginMotionVideo, finishMotionVideo } from './video-evidence.mjs';
const out = 'evidence/feedback'; mkdirSync(out,{recursive:true});
const port = 4182, base = `http://127.0.0.1:${port}/restore-public/game/tests/feedback-review.html`;
const server = spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{env:{...process.env,GAME_BUILD_MODE:'demo'},stdio:['ignore','pipe','pipe']});
let log='';server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
const browser = await webkit.launch(), results=[];
const snapshot = page=>page.evaluate(()=>window.cf2Review.snapshot());
const comparisons=new Map();
const frameReceipts=[];let lastFrame=null,failure=null;
async function frame(page,n=1,input) {
  const previous=await snapshot(page),expected=previous.tick+n;
  await page.evaluate(({n,input})=>window.cf2Review.next(n,input),{n,input});
  // A nominal 34 ms wait does not prove that the capped RAF loop drew a frame.
  // Keep the core frozen and wait for its exact tick AND a completed render.
  for(let elapsed=0;elapsed<102;elapsed+=17) {
    await page.clock.runFor(17);const s=await snapshot(page);lastFrame=s;
    assert.equal(s.error,''); assert.equal(s.tick,expected,'Render wait advanced the core');
    if(s.renderedTick===expected&&s.renderer.renderFrames>previous.renderer.renderFrames) {
      frameReceipts.push({tick:expected,previousFrames:previous.renderer.renderFrames,frames:s.renderer.renderFrames,waitMs:elapsed+17});return s;
    }
  }
  assert.fail('Renderer did not draw the requested core tick within 102 ms');
}
try {
  for(let i=0;i<60;i++){try{const r=await fetch(base);if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  for(const [family,action,side,portrait,extra] of [
    ['blade','auto','right',false,''],['blade','ability1','left',true,''],['blade','ultimate','right',false,'&fatal'],
    ['direct','idle','right',false,'&incoming'],
    ['ice','auto','right',true,''],['fire','auto','left',false,''],
    ['fire','ability1','right',false,''],['fire','ultimate','left',true,'&fatal'],
    ['bow','dodge','right',true,'&incoming'],['ice','dodge','left',false,'&incoming'],
  ]) for(const mode of ['before','after']) {
    const context=await browser.newContext({viewport:portrait?{width:430,height:932}:{width:956,height:540},isMobile:true,hasTouch:true,
      reducedMotion:family==='bow'?'reduce':'no-preference'});
    const page=await context.newPage(),errors=[]; await page.clock.install();page.on('pageerror',e=>errors.push(e.message));
    page.on('console',message=>{if(/Texture .*has no frame|Texture.*not found/.test(message.text()))errors.push(message.text());});
    const fps=family==='bow'?30:60;
    await page.goto(`${base}?art=pilot&feedback=${mode}&family=${family}&action=${action}&side=${side}&fps=${fps}${extra}`);
    await page.waitForFunction(()=>window.cf2Review?.snapshot().ready||window.cf2Review?.snapshot().error);
    assert.equal((await snapshot(page)).error,'');
    await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));
    let hit,warning;
    if(action==='dodge') {
      // Capture the real warning first; the dodge is then manually directed away.
      warning=await frame(page,20,{x:0,y:0});
      assert.ok(warning.enemies[0].telegraph);
      if(mode==='after'){assert.ok(warning.renderer.art.feedback.warningCommands>0);assert.ok(warning.renderer.art.feedback.warningDepth>0);await page.screenshot({path:`${out}/${family}-enemy-warning-after.jpg`,type:'jpeg',quality:65});}
      hit=await frame(page,1,{x:1,y:0,dodge:true});
    } else for(let i=0;i<120;i++) {
      const s=await frame(page);
      if(s.effects.some(e=>e.feedback)){hit=s;break;}
    }
    assert.ok(hit,`${family}/${action} never resolved`);
    const rendered=hit.renderer.art.feedback;
    assert.equal(rendered.mode,mode);
    if(mode==='after')assert.ok(rendered.active.length>0,`${family} missed first render`);
    else assert.equal(rendered.active.length,0);
    if(extra.includes('incoming')&&action!=='dodge'&&mode==='after')assert.ok(hit.effects.some(e=>e.sourceId&&e.melee),'Enemy blade has no shared slash');
    // Inspect the readable body of the contact, not only its first simulation tick.
    await page.clock.runFor(85);
    const name=`${family}-${action}-${mode}`;
    const pixels=await page.screenshot({type:'png'}),key=family+'-'+action;
    if(mode==='before') comparisons.set(key,pixels.toString('base64'));
    else {
      const changed=await page.evaluate(async({before,after})=>{
        async function decode(data){const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);return g.getImageData(0,0,c.width,c.height).data;}
        const a=await decode(before),b=await decode(after);let n=0;
        for(let i=0;i<a.length;i+=4) if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>100)n++;
        return n;
      },{before:comparisons.get(key),after:pixels.toString('base64')});
      assert.ok(changed>40,`${key}: effects did not change enough actual screen pixels (${changed})`);
      results.push({pixelComparison:key,changedPixels:changed,threshold:40});
    }

    if(family!=='direct')await page.screenshot({path:`${out}/${name}.jpg`,type:'jpeg',quality:50});
    if(mode==='after' && family==='direct')await page.screenshot({path:`${out}/incoming-red-after.jpg`,type:'jpeg',quality:65});
    if(family==='direct')for(let i=0;i<3;i++){const follow=await frame(page);assertActorAttachment(follow.renderer.art.actors.views.find(v=>v.actorId==='player'));}
    if(mode==='after'&&family==='fire'){
      await page.evaluate(()=>window.cf2Review.pause());await page.clock.runFor(60);await page.evaluate(()=>window.cf2Review.resume());await page.clock.runFor(50);
      assert.equal((await snapshot(page)).renderer.art.feedback.active.length,0,'Pause replayed a contact');
    }
    if(extra.includes('fatal')){await page.clock.runFor(850);assert.equal((await snapshot(page)).renderer.art.feedback.active.length,0,'Frozen result retained a fatal contact');}
    const mechanics={tick:hit.tick,phase:hit.phase,player:hit.player,enemies:hit.enemies,events:hit.events,shots:hit.shots};
    results.push({family,action,side,mode,fps,reduced:family==='bow',mechanics,feedback:rendered,warning,errors});
    if(mode==='after'){
      const a=results.find(r=>r.family===family&&r.action===action&&r.mode==='before');
      assert.deepEqual(mechanics,a.mechanics,'Presentation changed replay');
      await page.evaluate(()=>window.cf2Review.retreat());await page.clock.runFor(50);
      assert.equal((await snapshot(page)).renderer.art.feedback.active.length,0,'Ghost on retreat');
    }
    assert.deepEqual(errors,[]);await context.close();
  }
  const videoContext=await browser.newContext({viewport:{width:956,height:540},isMobile:true,hasTouch:true});
  const videoPage=await videoContext.newPage();
  await videoPage.goto(`${base}?art=pilot&family=blade&feedback=after`);
  await videoPage.waitForFunction(()=>window.cf2Review?.snapshot().ready);
  const video=await beginMotionVideo(videoPage,{name:'cf2-melee',size:{width:956,height:540}});
  await videoPage.evaluate(()=>window.cf2Review.play());await videoPage.waitForTimeout(650);
  results.push({video:await finishMotionVideo(video)});await videoContext.close();
  const source=JSON.parse(readFileSync('public/build-info.json'));
  writeFileSync(`${out}/report.json`,JSON.stringify({source,scope:'Test-only renderer/core fixtures; no persistence. Actual world journey in game/factory smoke.',results},null,2));
  console.log('PASS CF2 matched A/B actual rendering: melee tiers, fatal, fire/ice, reduced-motion 30FPS dodge and telegraph, pause and retreat');
} catch(error) { failure={message:error.message,stack:error.stack};throw error; }
finally {
  const source=JSON.parse(readFileSync('public/build-info.json'));
  writeFileSync(`${out}/report.json`,JSON.stringify({source,scope:'Test-only renderer/core fixtures; no persistence. Actual world journey in game/factory smoke.',results,failure,lastFrame:failure?lastFrame:null,frameReceipts},null,2));
  await browser.close();server.kill();writeFileSync(`${out}/server.log`,log);
}
