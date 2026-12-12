import test from 'node:test';
import assert from 'node:assert/strict';
import {validateNativeSwap,validateKitSwapTrace,validateSwapReadiness,validateCheckpointSwapGate,REQUIRED_KIT_SWAP_LIMIT_MS,validateOfflineReopen,validatePwaReport,pwaStageNames,validateRequiredKitSwap} from './ci-browser-proof.mjs';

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
  navigationTargetMs:5000,readyLimitMs:25000,artVerified:true,
  ready:true,phase:'world',error:null,saving:false,buildId:offlineExpected.buildId,
  workers:{activeId:offlineExpected.buildId,controllerId:offlineExpected.buildId,activeState:'activated',scope:offlineExpected.scope},
  profile:structuredClone(offlineExpected.profile),document:{timeOrigin:5000,online:true,readyState:'complete',
    game:{ready:true,phase:'world',error:null,saving:false,buildId:offlineExpected.buildId},
    navigation:{type:'reload',responseStart:3.2,responseEnd:9.9,workerStart:.5,domInteractive:3566.3,domContentLoadedEventStart:3666.3,domContentLoadedEventEnd:3667.5}}});
test('offline reopen retains hard total, fresh document, real origin outage and exact durable owner',()=>{
  assert.equal(validateOfflineReopen(validOffline(),offlineExpected).status,'target-met');
  for(const corrupt of [
    x=>x.originClosed=false,x=>x.requestsAfter++,x=>x.uncachedFailed=false,x=>x.fromServiceWorker=false,
    x=>x.responseStatus=503,x=>x.afterTimeOrigin=x.beforeTimeOrigin,x=>x.navigationMs=25001,x=>x.totalMs=25001,
    x=>x.totalMs=100,x=>x.ready=false,x=>x.saving=true,x=>x.error='worker',x=>x.phase='loading',
    x=>x.buildId='stale',x=>x.workers.activeId='stale',x=>x.workers.controllerId='stale',
    x=>x.workers.activeState='activating',x=>x.workers.scope='wrong',x=>x.profile.balances.supplies=0,
    x=>x.artVerified=false,x=>x.readyLimitMs=30000,x=>x.navigationTargetMs=6000,x=>delete x.document,
    x=>x.document.game.ready=false,x=>x.document.game.buildId='stale',x=>x.document.timeOrigin++,
    x=>x.document.navigation.type='navigate',x=>x.document.navigation.domContentLoadedEventStart=0,
    x=>x.document.navigation.domContentLoadedEventEnd=0,x=>x.document.navigation.domContentLoadedEventEnd=7000,
  ]){const proof=validOffline();corrupt(proof);assert.throws(()=>validateOfflineReopen(proof,offlineExpected));}
});

test('5s performance miss is explicit, never a false functional failure or a hidden pass',()=>{
  const slower=validOffline();
  slower.navigationMs=5600;slower.totalMs=8700;
  Object.assign(slower.document.navigation,{domInteractive:5560.4,domContentLoadedEventStart:5580,domContentLoadedEventEnd:5582});
  const result=validateOfflineReopen(slower,offlineExpected);
  assert.equal(result.status,'target-missed');assert.equal(result.documentTargetMet,false);assert.equal(result.apiTargetMet,false);
  assert.equal(result.targetMs,5000);assert.equal(result.functionalLimitMs,25000);assert.equal(result.totalMs,8700);
  const apiDelay=validOffline();apiDelay.navigationMs=5200;
  const delay=validateOfflineReopen(apiDelay,offlineExpected);
  assert.equal(delay.status,'target-missed');assert.equal(delay.documentTargetMet,true);assert.equal(delay.apiTargetMet,false);
  const late=structuredClone(slower);late.totalMs=25001;assert.throws(()=>validateOfflineReopen(late,offlineExpected));
  const notReady=structuredClone(slower);notReady.document.game.ready=false;assert.throws(()=>validateOfflineReopen(notReady,offlineExpected));
});
test('aggregate requires actual complete same-attempt PWA evidence and truthful performance classification',()=>{
  const identity={sourceSha:'build',sourceTree:'tree',baseSha:'base',baseTree:'base-tree',runId:'12',runAttempt:'1'};
  const proof=validOffline();proof.outcome='passed';
  proof.performance=validateOfflineReopen(proof,offlineExpected);
  const report={schema:1,kind:'real-Chromium-game-service-worker-smoke',outcome:'passed',source:identity,
    baseURL:offlineExpected.scope,checks:pwaStageNames.map(name=>({name,outcome:'passed',elapsedMs:1})),pageErrors:[],
    secondOfflineProof:proof,secondUpdate:{automatic:true,offlineAfterSecondUpdate:true,originUnavailable:true,
      uncachedNegative:true,navigationFromServiceWorker:true,offlineReadyMs:proof.totalMs,offlineReadyMaximumMs:25000,
      profile:structuredClone(proof.profile),workers:structuredClone(proof.workers),performance:structuredClone(proof.performance)}};
  assert.deepEqual(validatePwaReport(report,identity),proof.performance);
  for(const change of [
    x=>x.checks.pop(),x=>x.checks.push(x.checks[0]),x=>x.checks[0].outcome='skipped',x=>x.source.runAttempt='2',
    x=>x.outcome='failed',x=>x.pageErrors.push('error'),x=>x.secondOfflineProof.outcome='failed',
    x=>x.secondOfflineProof.document.game.ready=false,x=>x.secondUpdate.profile.balances.supplies=0,
    x=>x.secondUpdate.performance.status='target-missed',x=>delete x.secondOfflineProof.performance,
    x=>x.secondUpdate.offlineReadyMs++,x=>x.secondUpdate.originUnavailable=false,x=>x.baseURL='https://example.invalid/',
    x=>x.baseURL='http://127.0.0.1:65536/restore-public/game/',x=>x.baseURL='http://127.0.0.1:1234/restore-public/game/?x',
  ]){const bad=structuredClone(report);change(bad);assert.throws(()=>validatePwaReport(bad,identity));}
});

test('required forward kit swap has one genuine exact trace and cannot be omitted',()=>{
  const ex={...expected,hero:'yaga'},to='vanguard',trace=validTrace();
  for(const e of trace.events)e.hero=to;
  trace.events[2].state={...trace.events[2].state,hero:'yaga'};
  trace.events[3].state={...trace.events[3].state,hero:to};
  trace.events[0].eventTime=270;
  const preflight={tick:296,checkpointTick:181,saving:false,paused:false,hero:'yaga',hp:99,targetHp:120,
    canSwap:true,cooldown:0,buttonDisabled:false,buttonPressed:'false'};
  const item={scope:'required-kit-swap',expected:ex,target:to,marker,trace,api:'resolved',outcome:'verified-delivery',
    preflight,point:{x:418,y:397},apiElapsedMs:80,windowMs:REQUIRED_KIT_SWAP_LIMIT_MS,elapsedMs:200,
    proof:validateKitSwapTrace(trace,marker,ex,to)};
  const checkpointProbe={session:ex,held:{status:'deferred',reason:'saving',observation:{...preflight,tick:199,
    checkpointTick:0,saving:true,buttonDisabled:true}},noObserverArmed:true,released:true,ackTick:181};
  const report={swapEvidence:[item],checkpointProbe},identity={sourceSha:ex.buildId};
  assert.equal(validateRequiredKitSwap(report,identity).status,'passed');
  for(const mutate of [x=>x.swapEvidence=[],x=>x.swapEvidence.push(x.swapEvidence[0]),x=>x.swapEvidence[0].target='ivan',
    x=>x.swapEvidence[0].proof.eventId++,x=>x.swapEvidence[0].expected.buildId='stale',
    x=>x.swapEvidence[0].api='rejected',x=>x.swapEvidence[0].elapsedMs=20001,
    x=>x.swapEvidence[0].windowMs=30000,x=>x.swapEvidence[0].trace.events=[],
    x=>x.swapEvidence[0].preflight.saving=true,x=>x.swapEvidence[0].preflight.buttonDisabled=true,
    x=>x.swapEvidence[0].apiElapsedMs=201,x=>x.checkpointProbe.noObserverArmed=false,x=>x.checkpointProbe.ackTick=0,
    x=>x.checkpointProbe.held.observation.buttonDisabled=false,x=>x.checkpointProbe.session.attemptRunId='wrong',
    x=>x.checkpointProbe.held.marker=marker,x=>x.checkpointProbe.released=false]){
    const bad=structuredClone(report);mutate(bad);assert.throws(()=>validateRequiredKitSwap(bad,identity));
  }
});

test('scheduled kit readiness is distinct from native delivery and cannot waive combat timeout',()=>{
  const trace=validTrace();
  trace.events[0].eventTime=270;
  for(const e of trace.events){e.at+=1400;e.eventTime+=1400;}
  const checked=validateKitSwapTrace(trace,marker,expected,target);
  assert.deepEqual(checked,{eventId:62,tick:1188,hero:'ivan',handlerElapsedMs:33,preparationElapsedMs:1470,totalElapsedMs:1503});
  // The actual low-HP combat rule must still reject the very same late
  // observer-to-handler trace. The scheduled-probe exception is not shared.
  assert.throws(()=>validateNativeSwap(trace,marker,expected,target));
  for(const corrupt of [
    x=>x.events=[],x=>x.events.pop(),x=>x.events.push(x.events[3]),
    x=>x.events[0].eventTime=x.armedAt-1,x=>x.events[0].eventTime=x.events[0].at+1,
    x=>x.events[1].eventTime=x.events[0].eventTime-1,
    x=>x.events[3].at=x.events[0].eventTime+1001,
    x=>{for(const e of x.events){e.at+=20000;e.eventTime+=20000;}},
  ]){const bad=structuredClone(trace);corrupt(bad);assert.throws(()=>validateKitSwapTrace(bad,marker,expected,target));}
});

test('native preflight permits zero-input deferral only for positively observed game gates',()=>{
  const ready={status:'armed',marker,point:{x:418,y:397},observation:{tick:296,checkpointTick:181,saving:false,
    paused:false,hero:'vanguard',hp:24,targetHp:100,canSwap:true,cooldown:0,buttonDisabled:false,buttonPressed:'false'}};
  assert.equal(validateSwapReadiness(ready,expected,target,true),true);
  const deferred=(reason,fields)=>({status:'deferred',reason,observation:{...ready.observation,...fields}});
  const allowed=[deferred('saving',{saving:true,buttonDisabled:true}),deferred('cooldown',{canSwap:false,cooldown:.1}),
    deferred('hp-recovered',{hp:32}),deferred('target-dead',{targetHp:0})];
  for(const p of allowed)assert.equal(validateSwapReadiness(p,expected,target,true),false);
  for(const p of [deferred('saving',{}),deferred('saving',{saving:true,buttonDisabled:false}),deferred('cooldown',{}),
    deferred('hp-recovered',{}),deferred('target-dead',{}),deferred('ui-disabled',{buttonDisabled:true}),
    {...allowed[0],marker}, {...allowed[0],point:{x:1,y:1}}])
    assert.throws(()=>validateSwapReadiness(p,expected,target,true));
  for(const alter of [
    p=>p.observation.buttonDisabled=true,p=>p.observation.saving=true,p=>p.observation.paused=true,
    p=>p.observation.targetHp=0,p=>p.observation.hp=32,p=>p.observation.hero='yaga',p=>p.observation.canSwap=false,
    p=>p.observation.checkpointTick=297,p=>p.point.x=-1,p=>delete p.marker,
  ]){const bad=structuredClone(ready);alter(bad);assert.throws(()=>validateSwapReadiness(bad,expected,target,true));}
});
