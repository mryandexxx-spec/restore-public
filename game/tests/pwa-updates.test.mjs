import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {watchUpdates} from '../test-build/pwa-updates.js';
const script=readFileSync(new URL('../public/pwa-updates.js',import.meta.url),'utf8');
async function workerCase({busy=false,legacy=false,failCheckpoint=false,changed=false,outside=false}={}){
 const messages=[],events={},scope='https://game.test/restore-public/game/';let skips=0,enumerations=0;
 function client(id,can=true){return{id,url:scope+'?'+id,postMessage(data,ports){messages.push({id,...data});if(data.type==='RESTORE_UPDATE_PROBE'&&legacy&&id==='b')return;if(!ports)return;ports[0].postMessage({type:'RESTORE_UPDATE_READY',buildId:'new-build',token:data.token,ready:data.type==='RESTORE_UPDATE_PROBE'?can:!failCheckpoint});ports[0].close();}};}
 const a=client('a'),b=client('b',!busy),alien={id:'observer',url:'https://game.test/restore-public/observer.html'};
 const self={location:{origin:'https://game.test'},RESTORE_GAME_BUILD_ID:'new-build',registration:{waiting:{}},clients:{async matchAll(){enumerations++;return[a,b,alien,...(changed&&enumerations>1?[client('c')]:[])];}},async skipWaiting(){skips++;},addEventListener(type,fn){events[type]=fn;}};
 vm.runInNewContext(script,{self,URL,MessageChannel,setTimeout,clearTimeout,crypto});
 let done,reply;events.message({data:{type:'RESTORE_REQUEST_UPDATE',buildId:'new-build'},source:outside?alien:a,ports:[{postMessage:d=>{reply=d;},close(){}}],waitUntil:p=>{done=p;}});
 if(done)await done;
 return{skips,messages,reply};
}
test('candidate activates only after all game windows acknowledge checkpoints; unrelated scopes do not vote',async()=>{
 const r=await workerCase();assert.equal(r.skips,1);assert.equal(r.reply.updating,true);
 assert.equal(r.messages.filter(m=>m.type==='RESTORE_PREPARE_UPDATE').length,2);assert.equal(r.messages.filter(m=>m.type==='RESTORE_UPDATE_COMMIT').length,2);assert.ok(r.messages.every(m=>m.id!=='observer'));
});
test('busy or legacy client vetoes before any cooperating page freezes; no unconditional activation',async()=>{
 for(const c of [{busy:true},{legacy:true},{outside:true}]){const r=await workerCase(c);assert.equal(r.skips,0);assert.equal(r.messages.filter(m=>m.type==='RESTORE_PREPARE_UPDATE').length,0);}
});
test('failed checkpoint or changed client roster cancels every prepared window',async()=>{
 for(const c of [{failCheckpoint:true},{changed:true}]){const r=await workerCase(c);assert.equal(r.skips,0);assert.equal(r.reply.updating,false);assert.equal(r.messages.filter(m=>m.type==='RESTORE_UPDATE_CANCEL').length,2);}
});
function pageFixture({safe=true}={}){
 const sw=new EventTarget(),doc=new EventTarget(),win=new EventTarget(),registration=new EventTarget();doc.hidden=true;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serviceWorker:sw,onLine:false}});globalThis.document=doc;globalThis.window=win;
 const candidate={},old={};registration.waiting=candidate;registration.active=old;registration.installing=null;registration.update=async()=>{};
 let hold=false,releases=0,prepared=0,resolveCheckpoint,reloads=[],unexpected=0;
 const port={replies:[],postMessage(m){this.replies.push(m);},close(){}};
 const host={canPrepare:()=>safe,prepare(){hold=true;prepared++;return new Promise(r=>{resolveCheckpoint=r;});},release(){hold=false;releases++;}};
 const handle=watchUpdates(registration,host,id=>reloads.push(id),()=>unexpected++);
 function send(type,{token='token-a',buildId='new-build',source=candidate}={}){const event=new Event('message');Object.assign(event,{data:{type,token,buildId},source,ports:[port]});sw.dispatchEvent(event);}
 return {send,port,handle,capture:()=>resolveCheckpoint,finish:ready=>resolveCheckpoint(ready),state:()=>({hold,releases,prepared,reloads,unexpected}),change(){registration.active=candidate;registration.waiting=null;sw.dispatchEvent(new Event('controllerchange'));}};
}
const flush=()=>new Promise(r=>setImmediate(r));
test('page probe is side-effect free; checkpoint acknowledgement follows durable completion; controller event order can precede COMMIT message',async()=>{
 const f=pageFixture();try{
  f.send('RESTORE_UPDATE_PROBE');assert.equal(f.port.replies.at(-1).ready,true);assert.equal(f.state().hold,false);
  f.send('RESTORE_PREPARE_UPDATE');assert.equal(f.state().hold,true);assert.equal(f.port.replies.length,1);
  f.finish(true);await flush();assert.equal(f.port.replies.at(-1).ready,true);f.change();assert.deepEqual(f.state().reloads,['new-build']);
 }finally{f.handle.destroy();}
});
test('cancelled or failed checkpoint releases the page and cannot authorize a late reload',async()=>{
 const f=pageFixture();try{f.send('RESTORE_PREPARE_UPDATE');f.send('RESTORE_UPDATE_CANCEL');assert.equal(f.state().hold,false);f.finish(true);await flush();assert.equal(f.port.replies.at(-1).ready,false);f.change();assert.deepEqual(f.state().reloads,[]);assert.equal(f.state().unexpected,1);}finally{f.handle.destroy();}
 const g=pageFixture();try{g.send('RESTORE_PREPARE_UPDATE');g.finish(false);await flush();assert.equal(g.port.replies.at(-1).ready,false);assert.equal(g.state().hold,false);}finally{g.handle.destroy();}
});
test('a message from an unrelated worker cannot freeze, commit or reload the page',async()=>{
 const f=pageFixture();try{f.send('RESTORE_PREPARE_UPDATE',{source:{}});f.send('RESTORE_UPDATE_COMMIT',{source:{}});assert.equal(f.state().prepared,0);assert.equal(f.state().hold,false);}finally{f.handle.destroy();}
});

test('a late cancelled vote cannot clear a newer acknowledged update',async()=>{
 const f=pageFixture();try{
  f.send('RESTORE_PREPARE_UPDATE');const oldFinish=f.capture();
  f.send('RESTORE_UPDATE_CANCEL');
  f.send('RESTORE_PREPARE_UPDATE',{token:'token-b'});f.finish(true);await flush();
  oldFinish(true);await flush();
  // Neither late completion nor stale cancellation can revoke the new vote.
  f.send('RESTORE_UPDATE_CANCEL',{token:'token-a'});f.change();assert.deepEqual(f.state().reloads,['new-build']);
 }finally{f.handle.destroy();}
});
