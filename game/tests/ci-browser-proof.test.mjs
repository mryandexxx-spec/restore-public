import test from 'node:test';
import assert from 'node:assert/strict';
import {validateNativeSwap,validateOfflineReopen} from './ci-browser-proof.mjs';

const expected={buildId:'build',sessionId:'session',encounterId:'q11-s1',attemptRunId:'run',hero:'vanguard'};
const target='ivan',marker={timeOrigin:1000,armedAt:200};
const before={...expected,ready:true,phase:'arena',paused:false,saving:false,error:null,canSwap:true,cooldown:0,hp:24,tick:1188,
  events:[{id:61,tick:1164,type:'hit',sourceId:'player'}]};
const after={...before,hero:target,hp:100,canSwap:false,cooldown:.5,
  events:[...before.events,{id:62,tick:1188,type:'swap',sourceId:'player'}]};
const input=(type,edge,at,more={})=>({type,edge,at,hero:target,trusted:true,eventTime:300,disabled:false,pressed:'false',...more});
const validTrace=()=>({...marker,events:[
  input('pointerdown','capture',280),input('pointerup','capture',300),
  input('click','capture',301,{state:structuredClone(before)}),
  input('click','after-handler',303,{pressed:'true',disabled:true,state:structuredClone(after)}),
]});
test('native timeout may be reconciled only by exact timely synchronous swap evidence',()=>{
  assert.deepEqual(validateNativeSwap(validTrace(),marker,expected,target),{eventId:62,tick:1188,hero:'ivan',handlerElapsedMs:103});
  for(const corrupt of [
    x=>x.events.pop(),x=>x.events.push(x.events[2]),x=>x.events[2].trusted=false,
    x=>x.events[2].hero='yaga',x=>x.events[2].disabled=true,x=>x.events[3].pressed='false',
    x=>x.events[3].eventTime++,x=>x.events[3].at=1201,x=>x.events[1].at=210,
    x=>x.timeOrigin++,x=>x.armedAt--,
  ]){const trace=validTrace();corrupt(trace);assert.throws(()=>validateNativeSwap(trace,marker,expected,target));}
});
test('native proof rejects stale session, wrong hero, missing/duplicate event or non-synchronous state',()=>{
  for(const corrupt of [
    x=>x.sessionId='other',x=>x.attemptRunId='other',x=>x.buildId='stale',x=>x.encounterId='other',
    x=>x.hero='yaga',x=>x.cooldown=0,x=>x.hp=0,x=>x.tick++,x=>x.phase='world',x=>x.error='runtime',
    x=>x.events.pop(),x=>x.events.push({id:63,tick:1188,type:'swap',sourceId:'player'}),
    x=>x.events[1].type='attack',x=>x.events[1].tick++,
  ]){const trace=validTrace();corrupt(trace.events[3].state);assert.throws(()=>validateNativeSwap(trace,marker,expected,target));}
  const blocked=validTrace();blocked.events[2].state.saving=true;
  assert.throws(()=>validateNativeSwap(blocked,marker,expected,target));
});
const offlineExpected={buildId:'build:candidate-a',scope:'http://127.0.0.1:1234/restore-public/game/',profile:{balances:{supplies:8},settings:{fps:30}}};
const validOffline=()=>({originClosed:true,requestsBefore:121,requestsAfter:121,uncachedFailed:true,
  responseStatus:200,fromServiceWorker:true,beforeTimeOrigin:1000,afterTimeOrigin:5000,navigationMs:3669,totalMs:6174,
  ready:true,phase:'world',error:null,saving:false,buildId:offlineExpected.buildId,
  workers:{activeId:offlineExpected.buildId,controllerId:offlineExpected.buildId,activeState:'activated',scope:offlineExpected.scope},
  profile:structuredClone(offlineExpected.profile),document:{online:true}});
test('offline reopen retains both time bounds, fresh document, real origin outage and exact durable owner',()=>{
  validateOfflineReopen(validOffline(),offlineExpected);
  for(const corrupt of [
    x=>x.originClosed=false,x=>x.requestsAfter++,x=>x.uncachedFailed=false,x=>x.fromServiceWorker=false,
    x=>x.responseStatus=503,x=>x.afterTimeOrigin=x.beforeTimeOrigin,x=>x.navigationMs=5001,x=>x.totalMs=25001,
    x=>x.totalMs=100,x=>x.ready=false,x=>x.saving=true,x=>x.error='worker',x=>x.phase='loading',
    x=>x.buildId='stale',x=>x.workers.activeId='stale',x=>x.workers.controllerId='stale',
    x=>x.workers.activeState='activating',x=>x.workers.scope='wrong',x=>x.profile.balances.supplies=0,
  ]){const proof=validOffline();corrupt(proof);assert.throws(()=>validateOfflineReopen(proof,offlineExpected));}
});
