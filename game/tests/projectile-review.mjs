import {webkit} from 'playwright';
import assert from 'node:assert/strict';
import{writeFileSync,mkdirSync}from'node:fs';
const root=process.env.CF_REVIEW_OUT||'evidence/projectile-replay';mkdirSync(root,{recursive:true});
const browser=await webkit.launch();const results=[];
try{
 for(const mode of ['before','after'])for(const [weapon,side,size] of [
 ['bow','right',{width:956,height:540}],['composite-bow','left',{width:430,height:932}],
 ['staff','right',{width:956,height:540}],['fire-staff','left',{width:430,height:932}],
 ]){
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1});const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:4173/restore-public/game/tests/projectile-review.html?combat=factory&feel=${mode}&weapon=${weapon}&side=${side}`);
  await page.waitForFunction(()=>window.cfReview?.snapshot().ready||window.cfReview?.snapshot().error);
  let snap=await page.evaluate(()=>window.cfReview.snapshot());assert.equal(snap.error,'');
  for(let i=0;i<70&&!snap.shots.length;i++){
   await page.evaluate(()=>window.cfReview.next());await page.waitForTimeout(20);snap=await page.evaluate(()=>window.cfReview.snapshot());
  }
  assert.ok(snap.shots.length);assert.equal(snap.renderer.art.projectiles.mode,mode);
  const release=snap;await page.screenshot({path:`${root}/${mode}-${weapon}-release.png`});
  await page.evaluate(()=>window.cfReview.next(12));await page.waitForTimeout(40);
  const flight=await page.evaluate(()=>window.cfReview.snapshot());await page.screenshot({path:`${root}/${mode}-${weapon}-flight.png`});
  let contact;for(let i=0;i<100;i++){
   await page.evaluate(()=>window.cfReview.next());await page.waitForTimeout(18);snap=await page.evaluate(()=>window.cfReview.snapshot());
   if(snap.effects.some(e=>e.projectile)){contact=snap;break;}
  }
  assert.ok(contact);await page.screenshot({path:`${root}/${mode}-${weapon}-contact.png`});
  results.push({mode,weapon,side,size,release,flight,contact,errors});assert.deepEqual(errors,[]);
  await context.close();
 }
 for(const weapon of ['bow','composite-bow','staff','fire-staff']){
  const a=results.find(r=>r.weapon===weapon&&r.mode==='before'),b=results.find(r=>r.weapon===weapon&&r.mode==='after');
  for(const key of ['release','flight','contact'])for(const field of ['tick','player','shots','enemies'])assert.deepEqual(a[key][field],b[key][field],`${weapon} ${key} ${field}`);
 }
 writeFileSync(root+'/trace.json',JSON.stringify(results));console.log('PASS identical fixed-tick A/B replays through real renderer: four weapons, mirrored views and both orientations');
}finally{await browser.close();}
