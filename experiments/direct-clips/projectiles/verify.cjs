const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const root=__dirname,fromGame=createRequire(path.resolve(root,'../../../game/package.json')),{webkit}=fromGame('playwright');
const assert=(ok,msg)=>{if(!ok)throw new Error(msg);};
(async()=>{
 const evidence=path.join(root,'evidence');fs.mkdirSync(evidence,{recursive:true});const browser=await webkit.launch({headless:true}),checks=[];
 for(const viewport of [{width:956,height:540},{width:430,height:932}]){
  const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:true,hasTouch:true}),page=await context.newPage(),errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await page.goto('file://'+path.join(root,'RESTORE-07-projectiles.html'));await page.waitForFunction(()=>window.SHOT_LAB?.view.ready);await page.click('#pause');
  const layout=await page.evaluate(()=>({x:document.documentElement.scrollWidth>innerWidth,y:document.documentElement.scrollHeight>innerHeight,canvas:document.querySelector('canvas').getBoundingClientRect().toJSON()}));assert(!layout.x&&!layout.y&&layout.canvas.width>0,'Root overflow or missing canvas');
  const outside=await page.evaluate(()=>{SHOT_LAB.set({attackRange:150,distance:340});return SHOT_LAB.advance(3);});assert(outside.released===0,'Fired outside acquisition range');
  const single=await page.evaluate(()=>{SHOT_LAB.set({type:'arrow',attackRange:420,distance:300,auto:false});SHOT_LAB.sim.begin();return SHOT_LAB.advance(2);});assert(single.hits===1&&single.damage===20,'Arrow did not apply contact damage');
  const before=await page.evaluate(()=>{SHOT_LAB.set({type:'fire',auto:false});SHOT_LAB.sim.begin();return SHOT_LAB.advance(1.05);});assert(before.released===1&&before.hits===0,'Damage was predetermined before contact');
  const fire=await page.evaluate(()=>SHOT_LAB.advance(1));assert(fire.hits===1,'Magic did not hit');
  const wall=await page.evaluate(()=>{SHOT_LAB.set({wall:true,type:'arrow',auto:false});SHOT_LAB.sim.begin();return SHOT_LAB.advance(2);});assert(wall.blocked===1&&wall.hits===0,'Wall did not intercept');
  const triple=await page.evaluate(()=>{SHOT_LAB.set({wall:false,count:3,pattern:'parallel',auto:false});SHOT_LAB.sim.begin();return SHOT_LAB.advance(2);});assert(triple.released===3&&triple.hits===3,'Triple failed');
  const burst=await page.evaluate(()=>{SHOT_LAB.set({count:3,pattern:'burst',auto:false});SHOT_LAB.sim.begin();return SHOT_LAB.advance(6);});assert(burst.released===3,'Burst failed');
  await page.selectOption('#pattern','fan');await page.click('#moving');await page.click('#targets');await page.click('#mirror');await page.click('#speed');
  assert(await page.evaluate(()=>SHOT_LAB.view.speed)===.25,'Speed failed');
  const pauseTime=await page.evaluate(()=>SHOT_LAB.sim.time);await page.waitForTimeout(120);assert(await page.evaluate(()=>SHOT_LAB.sim.time)===pauseTime,'Pause advanced simulation');
  await page.evaluate(()=>{SHOT_LAB.set({type:'arrow',count:3,pattern:'fan',auto:false,wall:false,moving:false,many:true});SHOT_LAB.sim.begin();SHOT_LAB.advance(1.15);});
  await page.screenshot({path:path.join(evidence,'fan-'+viewport.width+'.png')});
  await page.click('[data-type="ice"]');await page.evaluate(()=>{SHOT_LAB.set({type:'ice',count:2,pattern:'parallel',auto:false,distance:350});SHOT_LAB.sim.begin();SHOT_LAB.advance(1.2);});
  await page.screenshot({path:path.join(evidence,'ice-'+viewport.width+'.png')});
  assert(!errors.length&&!requests.length,'Page error or external dependency');checks.push({viewport,layout,arrow:true,fire:true,triple:true,burst:true,wall:true,acquisition:true,controls:true,errors,requests});await context.close();
 }
 const context=await browser.newContext({viewport:{width:956,height:540},deviceScaleFactor:1,recordVideo:{dir:path.join(evidence,'recording'),size:{width:956,height:540}}}),page=await context.newPage();
 await page.goto('file://'+path.join(root,'RESTORE-07-projectiles.html'));await page.waitForFunction(()=>window.SHOT_LAB?.view.ready);
 // Continuous browser recording, with visible UI controls for every selection.
 await page.waitForTimeout(2600);await page.selectOption('#pattern','triple');await page.click('#reset');await page.waitForTimeout(3100);
 await page.selectOption('#pattern','fan');await page.click('#targets');await page.click('#reset');await page.waitForTimeout(3100);
 await page.click('[data-type="fire"]');await page.click('#moving');await page.click('#reset');await page.waitForTimeout(3300);
 await page.click('#wall');await page.click('#reset');await page.waitForTimeout(3100);
 await page.click('#wall');await page.click('#moving');await page.click('#targets');await page.selectOption('#pattern','burst');await page.click('[data-type="ice"]');await page.click('#reset');await page.waitForTimeout(6200);
 const video=page.video();await context.close();fs.copyFileSync(await video.path(),path.join(evidence,'projectiles.webm'));fs.rmSync(path.join(evidence,'recording'),{recursive:true,force:true});await browser.close();
 const result={source:process.env.GITHUB_SHA??'local',method:'actual WebKit from existing game lockfile; standalone Canvas2D screening',gameIntegration:false,physicalIPhone:false,checks};fs.writeFileSync(path.join(evidence,'browser.json'),JSON.stringify(result,null,2));
 const files=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())walk(f);else files.push({file:path.relative(root,f),bytes:fs.statSync(f).size});}}walk(evidence);files.push({file:'RESTORE-07-projectiles.html',bytes:fs.statSync(path.join(root,'RESTORE-07-projectiles.html')).size});const bytes=files.reduce((s,f)=>s+f.bytes,0);assert(bytes<25000000,'Review artifact over25MB');fs.writeFileSync(path.join(evidence,'artifact-size.json'),JSON.stringify({bytes,files},null,2));console.log(JSON.stringify({checks:'PASS',viewports:checks.length,artifactBytes:bytes}));
})().catch(e=>{console.error(e);process.exit(1);});
