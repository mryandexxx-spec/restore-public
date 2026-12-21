import {chromium,webkit} from 'playwright';
import {waitForControlledBoot} from './controlled-boot.mjs';
import {installSave} from './legacy-loadout.mjs';
import {direct} from './chapter-fixture.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const path=process.env.RESTORE_UI_EVIDENCE??'evidence/hub';
mkdirSync(path,{recursive:true});
const browser=process.env.RESTORE_HUB_WEBKIT?await webkit.launch():await chromium.launch({executablePath:process.env.RESTORE_RESOURCE_BROWSER_PATH});
const errors=[];
try{
for(const reverse of [false,true]){
 const ctx=await browser.newContext({viewport:{width:440,height:956},hasTouch:true,isMobile:true});
 const page=await ctx.newPage(),url=process.env.GAME_BASE_URL||'http://127.0.0.1:4173/restore-public/game/';
 page.setDefaultTimeout(7500);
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
 await page.waitForFunction(()=>document.querySelector('.actor-preview.master')?.dataset.ready==='true');
 await audit(id,!reverse);
 await ui('go:join');await ui('join:1');await ui('cancel');
 assert.deepEqual((await snap()).progress.checkpoint,fixture.checkpoint);
 await ui('join:1');await ack();assert.equal((await snap()).progress.checkpoint.squadIds[1],id);
 await ui('go:skills');if(!reverse)await audit('skills');await ui('rank:ability1');if(!reverse)await audit('rank');await ack();
 await ui('go:equipment');if(!reverse)await audit('gear',true);
 const key=fixture.equipment[id];
 await ui('improve:'+key);await ack();assert.equal((await snap()).progress.items[key].level,2);
 await ui('gear:armor');await ui('craft:padded-coat');await ack();await ui('pick:made-1');await ack();
 await ui('go:hero');await page.locator('#teach').fill('180');await ui('teach');await ack();
 await ui('back');await ui('go:claims');if(!reverse)await audit('claims');
 await ui('claim:shards-q11-first-s1:'+id);await ack();
 await page.reload();await waitForControlledBoot(page,60000);await click('#collection-open');await ui('go:claims');
 assert.equal(await page.locator('[data-ui^="claim:shards-q11-first-s1:"]').count(),0);
 for(const [k,item] of [['shards-q11-first-s3',id],['shards-q11-first-s4',id],['q11-first-s3','heavy-blade'],['q11-first-s4','ward-mirror'],['first-wing','skill-knot']]){
  await ui('claim:'+k+':'+item);await ack();
 }
 await ui('go:collection');await ui('detail:'+id);await ui('star');await ack();
 assert.equal((await snap()).progress.growth.book[id].star,2);
 assert.deepEqual(errors,[]);
 console.log('verified',id);
 }catch(e){console.error((await snap())?.error);await page.screenshot({path:path+'/failure.png'});throw e}
 await ctx.close();
}
}finally{await browser.close()}
