import {chromiumOptions} from './chromium-options.mjs';
import {chromium,webkit} from 'playwright';
import {waitForControlledBoot} from './controlled-boot.mjs';
import {installSave} from './legacy-loadout.mjs';
import {direct,act,c} from './chapter-fixture.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const path=process.env.RESTORE_UI_EVIDENCE??'evidence/hub';
mkdirSync(path,{recursive:true});
const browser=process.env.RESTORE_HUB_WEBKIT?await webkit.launch():await chromium.launch(chromiumOptions());
const errors=[];
try{
for(const reverse of [false,true]){
 const ctx=await browser.newContext({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const page=await ctx.newPage(),url=process.env.GAME_BASE_URL||'http://127.0.0.1:4173/restore-public/game/';
 page.setDefaultTimeout(18000);
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 const snap=()=>page.evaluate(()=>restoreGame.snapshot());
 const click=async selector=>{console.log(selector);await page.locator(selector).click()};
 const ui=k=>click('[data-ui="'+k+'"]');
 const ack=async()=>{
  const {revision}= (await snap()).progress;
  await ui('confirm');
  await page.waitForFunction(r=>{const s=restoreGame.snapshot();return !s.saving&&!s.error&&s.progress.revision===r+1},revision);
 };
 async function audit(id,all=false){
  for(const [width,height] of all?[[375,667],[667,375],[393,852],[956,440],[440,956]]:[[440,956],[956,440]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(260);
   const failures=await page.evaluate(()=>{
    const list=[],b=document.querySelector('#collection-body');
    if(document.documentElement.scrollHeight>innerHeight+1||b.scrollWidth>b.clientWidth+1)list.push('scroll');
    for(const node of document.querySelectorAll('#collection-panel button,#collection-panel select,#collection-panel input,#collection-panel article')){
     const r=node.getBoundingClientRect();
     if(!r.width)continue;
     if(r.height<43.9||r.width<43.9||r.left<0||r.right>innerWidth+1||node.scrollWidth>node.clientWidth+2||node.closest('.bookfoot,nav,.bookhead')&&(r.bottom>innerHeight+1||r.top<0))list.push([node.outerHTML.slice(0,84),r.toJSON(),node.scrollWidth,node.clientWidth]);
    }
    return list;
   });
   await page.screenshot({path:path+'/'+id+width+'.png'});
   assert.deepEqual(failures,[],id+width+JSON.stringify(failures.slice(0,2)));
  }
 }
 try{
 await page.goto(url);await waitForControlledBoot(page,60000);
 assert.equal((await snap()).error,null);
 const fixture=direct(reverse);
 await installSave(page,fixture);await waitForControlledBoot(page,60000);
 const s=await snap();assert.equal(s.error,null);assert.deepEqual(s.progress.growth,fixture.growth);
 const id=reverse?'dobrynya':'vasilisa';
 await click('#collection-open');if(!reverse)await audit('gallery',true);
 await ui('detail:'+id);
 await ui('view');
 await page.waitForFunction(()=>document.querySelector('.actor-preview.master')?.dataset.ready==='true');
 await audit(id,!reverse);
 await ui('go:join');await ui('join:1');await ui('cancel');
 assert.deepEqual((await snap()).progress.checkpoint,fixture.checkpoint);
 await ui('join:1');await ack();assert.equal((await snap()).progress.checkpoint.squadIds[1],id);
 await ui('go:skills');if(!reverse)await audit('skills');await ui('rank:ability1');if(!reverse)await audit('rank');await ack();
 await ui('go:equipment');if(!reverse)await audit('gear',true);
 const key=fixture.equipment[id];
 await ui('manage:improve');await ui('improve:'+key);await ack();assert.equal((await snap()).progress.items[key].level,2);
 await ui('gear:armor');await ui('manage:craft');await ui('craft:padded-coat');await ack();await ui('pick:made-1');await ack();
 await ui('go:growth');await page.locator('#teach').fill('180');await ui('teach');await ack();
 await click('#hub-back');await click('#hub-back');await ui('go:claims');if(!reverse)await audit('claims');
 await ui('claim:shards-q11-first-s1:'+id);
 assert.equal(await page.locator('#collection-body>h3').textContent(),c.heroes.find(h=>h.id===id).name);
 await ack();
 await page.reload();await waitForControlledBoot(page,60000);await click('#collection-open');await ui('go:claims');
 assert.equal(await page.locator('[data-ui^="claim:shards-q11-first-s1:"]').count(),0);
 for(const [k,item] of [['shards-q11-first-s3',id],['shards-q11-first-s4',id],['q11-first-s3','heavy-blade'],['q11-first-s4','ward-mirror'],['first-wing','skill-knot']]){
  await ui('claim:'+k+':'+item);await ack();
 }
 await ui('go:collection');await ui('detail:'+id);await ui('develop:star');await ui('star');await ack();
 assert.equal((await snap()).progress.growth.book[id].star,2);
 if(!reverse){
  await click('#collection-close');
  const end=direct(),stage=c.encounters.find(e=>e.id==='q11-s1');
  const atS1=act(end,{type:'checkpoint',checkpoint:{...end.checkpoint,point:{x:stage.x,y:stage.y}}});
  await installSave(page,atS1);await waitForControlledBoot(page,60000);
  await click('#explore');await click('#scout-prepare');await ui('detail:vanguard');
  await ui('develop:style');assert.equal(await page.locator('[data-ui="style:1"]').isDisabled(),true);
  await ui('develop:level');await page.locator('#teach').fill('120');await ui('teach');
  await page.evaluate(()=>{
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(value,...keys){
    const req=put.call(this,value,...keys);
    if(this.name==='state'&&value.heroes.vanguard.level===6){
     IDBObjectStore.prototype.put=put;this.transaction.abort();
    }
    return req;
   };
  });
  await ui('confirm');await page.locator('#error-panel').waitFor();
  assert.equal((await snap()).progress.heroes.vanguard.level,5);
  await click('#retry');await page.waitForFunction(()=>!restoreGame.snapshot().saving&&!restoreGame.snapshot().error);
  assert.equal((await snap()).progress.balances.teaching,60);
  await ui('develop:style');await ui('style:1');await ui('cancel');await ui('style:2');await ack();
  await click('#collection-close');
  const ready=await snap();assert.equal(ready.phase,'scout');assert.equal(ready.view.encounter.id,'watch-night');
  assert.equal(ready.progress.growth.book.vanguard.style,2);
  assert.deepEqual(ready.progress.checkpoint.point,atS1.checkpoint.point);
  await click('#practice-open');
  await page.locator('#practice-stage').selectOption('q11-s1');
  await page.locator('#practice-goal').selectOption('absorb');
  await page.locator('#practice-team>div:first-child select:nth-child(3)').selectOption('1');
  await click('#practice-start');await page.waitForFunction(()=>restoreGame.snapshot().phase==='arena'&&!restoreGame.snapshot().saving);
  await click('#ability2');
  await page.waitForFunction(()=>document.querySelector('#practice-mark').textContent.includes('выполнено'));
  await click('#retreat');await click('#practice-exit');
  await page.waitForFunction(()=>restoreGame.snapshot().phase==='world'&&!restoreGame.snapshot().saving);
  assert.deepEqual((await snap()).progress,ready.progress);
  console.log('verified scout, storage abort and retry, style, full temporary isolation and absorption');
 }
 assert.deepEqual(errors,[]);
 console.log('verified',id);
 }catch(e){console.error((await snap())?.error);await page.screenshot({path:path+'/failure.png'});throw e}
 await ctx.close();
}
}finally{await browser.close()}
