// Read-only browser proof helpers. Neither a locator timeout nor a connectivity
// hint is positive evidence of an applied game command or an offline launch.
import assert from 'node:assert/strict';

export function swapIdentity(s) {
  return {buildId:s.buildId,sessionId:s.progress.session?.id,encounterId:s.progress.session?.encounterId,
    attemptRunId:s.progress.session?.attempt?.runId,hero:s.player.heroId};
}

// Capture a single actual pointer/click sequence, before and after the
// existing production handler. No dispatchEvent, injected gameplay action,
// mutation of a save, or second click. Observer is removed on every exit.
export async function armNativeSwap(page,request) {
  return page.evaluate(request=>{
    if(window.__ciNativeSwap)throw Error('Previous swap observer still armed');
    const events=[],controller=new AbortController();
    const compact=()=>{
      const s=window.restoreGame.snapshot(),session=s.progress.session;
      return {ready:s.ready,buildId:s.buildId,sessionId:session?.id??null,encounterId:session?.encounterId??null,
        attemptRunId:session?.attempt?.runId??null,phase:s.phase,hero:s.player.heroId,hp:s.player.hp,
        saving:s.saving,paused:s.paused,error:s.error,canSwap:s.view.canSwap,cooldown:s.view.cooldowns.swap,
        tick:s.tick,events:s.events.map(e=>({id:e.id,tick:e.tick,type:e.type,sourceId:e.sourceId}))};
    };
    // Atomically read the ordinary app and its actual clickable target before
    // arming. A blocked observation dispatches ZERO input and is not a swap.
    const s=window.restoreGame.snapshot(),{expected,target,urgent}=request;
    if(s.buildId!==expected.buildId||s.error||!s.ready)throw Error('Wrong or unavailable game at input preflight');
    if(s.phase==='result')return {status:'result',result:s.result};
    const session=s.progress.session;
    if(s.phase!=='arena'||session?.id!==expected.sessionId||session?.encounterId!==expected.encounterId||
       session?.attempt?.runId!==expected.attemptRunId||s.player.heroId!==expected.hero)
      throw Error('Battle changed before arming native swap');
    const button=document.getElementById('hero-'+target);
    if(!(button instanceof HTMLButtonElement)||button.dataset.hero!==target||target===s.player.heroId||
       !s.progress.checkpoint.squadIds.includes(target))throw Error('Wrong native hero button');
    const observation={tick:s.tick,checkpointTick:session.attempt.resume.tick,saving:s.saving,paused:s.paused,
      hero:s.player.heroId,hp:s.player.hp,targetHp:s.heroHp[target],canSwap:s.view.canSwap,
      cooldown:s.view.cooldowns.swap,buttonDisabled:button.disabled,buttonPressed:button.getAttribute('aria-pressed')};
    const defer=reason=>({status:'deferred',reason,observation});
    if(s.paused)throw Error('Unexpected paused battle before native input');
    if(s.saving){if(!button.disabled)throw Error('Save did not gate the native hero button');return defer('saving');}
    if(!s.view.canSwap||s.view.cooldowns.swap!==0)return defer('cooldown');
    if(urgent&&s.player.hp>=32)return defer('hp-recovered');
    if(!(s.heroHp[target]>0))return defer('target-dead');
    if(button.disabled)throw Error('Enabled game swap has an unexpectedly disabled native button');
    if(button.getAttribute('aria-pressed')!=='false')throw Error('Wrong active button before input');
    const rect=button.getBoundingClientRect(),style=getComputedStyle(button);
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    if(!(rect.width>0&&rect.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&
         style.visibility==='visible'&&style.display!=='none'&&style.pointerEvents!=='none'&&
         button.contains(document.elementFromPoint(x,y))))
      throw Error('Native button center is not a visible hit target');
    const trace={timeOrigin:performance.timeOrigin,armedAt:0,events};
    const record=(e,edge)=>{
      const button=e.target instanceof Element?e.target.closest('button[id^="hero-"]'):null;
      if(!button)return;
      const observation={type:e.type,edge,hero:button.id.slice(5),trusted:e.isTrusted,
        at:performance.now(),eventTime:e.timeStamp,disabled:button.disabled,pressed:button.getAttribute('aria-pressed')};
      if(e.type==='click')observation.state=compact();
      events.push(observation);
    };
    for(const name of ['pointerdown','pointerup','click'])
      document.addEventListener(name,e=>record(e,'capture'),{capture:true,signal:controller.signal});
    window.addEventListener('click',e=>record(e,'after-handler'),{signal:controller.signal});
    window.__ciNativeSwap={trace,controller};
    trace.armedAt=performance.now();
    return {status:'armed',marker:{timeOrigin:trace.timeOrigin,armedAt:trace.armedAt},point:{x,y},observation};
  },request);
}
export async function finishNativeSwap(page) {
  return page.evaluate(()=>{
    const record=window.__ciNativeSwap;
    if(!record)throw Error('Missing native swap observer');
    record.controller.abort();delete window.__ciNativeSwap;
    return record.trace;
  });
}

// This is deliberately stricter than accepting any successful locator promise.
// A protocol timeout may be reconciled ONLY by one trusted, intended click and
// the synchronous swap event/hero change in the same battle within the existing
// 1000ms native-delivery bound. It never certifies the rest of the fight.
function validateSwapTrace(trace,marker,expected,target,limitMs,measureFromPointerDown) {
  assert.ok(expected.sessionId&&expected.encounterId&&expected.attemptRunId,'Expected exact live battle');
  assert.equal(trace.timeOrigin,marker.timeOrigin,'Wrong document');
  assert.equal(trace.armedAt,marker.armedAt,'Stale observer');
  assert.notEqual(expected.hero,target,'Target is already active');
  assert.deepEqual(trace.events.map(e=>[e.type,e.edge]),[
    ['pointerdown','capture'],['pointerup','capture'],['click','capture'],['click','after-handler'],
  ],'Missing or duplicate native input');
  let previous=trace.armedAt;
  for(const event of trace.events){
    assert.equal(event.hero,target,'Wrong native target');assert.equal(event.trusted,true,'Untrusted input');
    assert.ok(Number.isFinite(event.at)&&event.at>=previous,'Out-of-order native input');previous=event.at;
  }
  const [, ,captured,completed]=trace.events,a=captured.state,b=completed.state;
  assert.equal(captured.eventTime,completed.eventTime,'Not the same click event');
  assert.equal(captured.disabled,false,'Click on disabled hero');
  assert.equal(captured.pressed,'false');assert.equal(completed.pressed,'true');
  // Required-kit proof measures actual browser input delivery; the conditional
  // low-HP combat branch still includes all time since the observer was armed.
  const down=trace.events[0],start=measureFromPointerDown?down.eventTime:trace.armedAt;
  if(measureFromPointerDown){
    assert.ok(Number.isFinite(start)&&start>=trace.armedAt&&start<=down.at,'Invalid native pointerdown timestamp');
    let prior=start;
    for(const e of trace.events){
      assert.ok(Number.isFinite(e.eventTime)&&e.eventTime>=prior&&e.eventTime<=e.at,'Invalid input event timestamp');
      prior=e.eventTime;
    }
  }
  assert.ok(completed.at-start<=limitMs,'Native handler did not complete inside original delivery budget');
  for(const s of [a,b]){
    assert.equal(s.ready,true);assert.equal(s.error,null);assert.equal(s.phase,'arena');assert.equal(s.paused,false);
    for(const key of ['buildId','sessionId','encounterId','attemptRunId'])assert.equal(s[key],expected[key],'Wrong battle '+key);
  }
  assert.equal(a.hero,expected.hero);assert.equal(a.saving,false);assert.equal(a.canSwap,true);assert.equal(a.cooldown,0);
  assert.equal(b.hero,target);assert.ok(b.hp>0&&b.cooldown>0,'Hero change not applied');
  assert.equal(b.tick,a.tick,'Not the synchronous production handler result');
  const latest=Math.max(0,...a.events.map(e=>e.id)),fresh=b.events.filter(e=>e.id>latest);
  assert.equal(fresh.length,1,'Missing or additional gameplay event during click');
  assert.deepEqual({type:fresh[0].type,tick:fresh[0].tick,sourceId:fresh[0].sourceId},{type:'swap',tick:a.tick,sourceId:'player'});
  return {eventId:fresh[0].id,tick:fresh[0].tick,hero:target,handlerElapsedMs:completed.at-start};
}
export function validateNativeSwap(trace,marker,expected,target,limitMs=1000){
  return validateSwapTrace(trace,marker,expected,target,limitMs,false);
}
export const REQUIRED_KIT_SWAP_LIMIT_MS=20000;
export function validateKitSwapTrace(trace,marker,expected,target){
  const checked=validateSwapTrace(trace,marker,expected,target,1000,true);
  const preparationElapsedMs=trace.events[0].eventTime-trace.armedAt;
  const totalElapsedMs=trace.events[3].at-trace.armedAt;
  assert.ok(totalElapsedMs<=REQUIRED_KIT_SWAP_LIMIT_MS,'Required kit swap exceeded readiness window');
  return {...checked,preparationElapsedMs,totalElapsedMs};
}

// Owner-approved separation: the real 25s end-to-end offline gate stays
// hard. The former 5s intermediate browser milestone is a measured target,
// never silently discarded and never a substitute for functional readiness.
export const OFFLINE_READY_LIMIT_MS=25000;
export const OFFLINE_DOCUMENT_TARGET_MS=5000;
export function offlinePerformance(proof) {
  const d=proof.document,n=d?.navigation;
  assert.ok(d&&n,'Missing actual navigation timing');
  assert.equal(d.timeOrigin,proof.afterTimeOrigin,'Timing belongs to another document');
  assert.equal(n.type,'reload','Not a measured reload');
  assert.ok(['interactive','complete'].includes(d.readyState),'Document did not complete parsing');
  const times=[n.responseStart,n.responseEnd,n.domInteractive,n.domContentLoadedEventStart,n.domContentLoadedEventEnd];
  assert.ok(times.every((ms,i)=>Number.isFinite(ms)&&ms>=0&&(i===0||ms>=times[i-1])),'Invalid navigation milestones');
  assert.ok(n.domContentLoadedEventStart>0&&n.domContentLoadedEventEnd>0,'Missing completed DOMContentLoaded event');
  assert.ok(Number.isFinite(n.workerStart)&&n.workerStart>=0&&n.workerStart<=n.responseEnd,'Invalid worker timing');
  assert.ok(n.domContentLoadedEventEnd<=proof.totalMs,'Browser milestone exceeds whole measured proof');
  const documentMs=n.domContentLoadedEventStart,apiMs=proof.navigationMs;
  const documentTargetMet=documentMs<=OFFLINE_DOCUMENT_TARGET_MS,apiTargetMet=apiMs<=OFFLINE_DOCUMENT_TARGET_MS;
  return {schema:1,policy:'functional-hard-performance-observed',status:documentTargetMet&&apiTargetMet?'target-met':'target-missed',
    targetMs:OFFLINE_DOCUMENT_TARGET_MS,documentMs,apiMs,documentTargetMet,apiTargetMet,
    responseEndMs:n.responseEnd,domInteractiveMs:n.domInteractive,domContentLoadedEndMs:n.domContentLoadedEventEnd,
    totalMs:proof.totalMs,functionalLimitMs:OFFLINE_READY_LIMIT_MS};
}
export function validateOfflineReopen(proof,expected) {
  assert.equal(proof.originClosed,true,'Origin still available');
  assert.equal(proof.requestsAfter,proof.requestsBefore,'Offline navigation reached the origin');
  assert.equal(proof.uncachedFailed,true,'Uncached request succeeded');
  assert.equal(proof.responseStatus,200);assert.equal(proof.fromServiceWorker,true,'Wrong navigation source');
  assert.ok(Number.isFinite(proof.beforeTimeOrigin)&&Number.isFinite(proof.afterTimeOrigin));
  assert.ok(proof.afterTimeOrigin>proof.beforeTimeOrigin,'Not a fresh document');
  assert.equal(proof.navigationTargetMs,OFFLINE_DOCUMENT_TARGET_MS);
  assert.equal(proof.readyLimitMs,OFFLINE_READY_LIMIT_MS);
  assert.ok(Number.isFinite(proof.navigationMs)&&proof.navigationMs>=0&&proof.navigationMs<=OFFLINE_READY_LIMIT_MS,'Navigation exceeded functional budget');
  assert.ok(Number.isFinite(proof.totalMs)&&proof.totalMs>=proof.navigationMs&&proof.totalMs<=OFFLINE_READY_LIMIT_MS,'Original ready deadline exceeded');
  assert.equal(proof.ready,true);assert.equal(proof.phase,'world');assert.equal(proof.error,null);assert.equal(proof.saving,false);
  assert.equal(proof.buildId,expected.buildId);
  assert.equal(proof.workers.activeId,expected.buildId);assert.equal(proof.workers.controllerId,expected.buildId);
  assert.equal(proof.workers.activeState,'activated');assert.equal(proof.workers.scope,expected.scope);
  assert.deepEqual(proof.profile,expected.profile,'Durable progress differs');
  assert.equal(proof.artVerified,true,'Full game art was not verified');
  const game=proof.document?.game;
  assert.ok(game,'Missing fresh document game state');
  assert.equal(game.ready,true);assert.equal(game.phase,'world');assert.equal(game.error,null);assert.equal(game.saving,false);
  assert.equal(game.buildId,expected.buildId);
  return offlinePerformance(proof);
}

// The separate aggregate rechecks the exact same-attempt report, not only
// the fact that its process exited zero. All eight old PWA stages remain.
export const pwaStageNames=Object.freeze([
  'build two consecutive synthetic releases from the exact source',
  'first install is controlled and saves a real settings choice and demo grant',
  'prepared fresh offline document and reload preserve progress; unprepared launch fails',
  'cache scope excludes the historical routes and an independent observer',
  'failed candidate installation preserves the usable old shell and save',
  'busy game window vetoes activation and generic SKIP_WAITING stays blocked',
  'all open game windows checkpoint and reload once to the installed candidate',
  'foreground check applies a second update with the same profile and no reinstall',
]);
export function validatePwaReport(report,identity) {
  assert.equal(report.schema,1);assert.equal(report.kind,'real-Chromium-game-service-worker-smoke');
  assert.equal(report.outcome,'passed');
  for(const key of ['sourceSha','sourceTree','baseSha','baseTree','runId','runAttempt'])
    assert.equal(report.source[key],identity[key],'Wrong PWA '+key);
  assert.deepEqual(report.checks.map(c=>c.name),pwaStageNames,'Missing/extra/duplicate PWA stage');
  for(const c of report.checks){
    assert.equal(c.outcome,'passed');
    assert.ok(Number.isFinite(c.elapsedMs)&&c.elapsedMs>=0);
  }
  assert.deepEqual(report.pageErrors,[]);
  // Only the exact literal loopback URL shape emitted by the test server.
  // Avoid accepting any outside host, userinfo, query or alternate path.
  const scope=report.baseURL;
  const match=typeof scope==='string'&&/^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/restore-public\/game\/$/.exec(scope);
  assert.ok(match&&Number(match[1])<=65535,'Unexpected test server scope');
  const buildId=identity.sourceSha+':candidate-a',proof=report.secondOfflineProof,second=report.secondUpdate;
  assert.equal(proof.outcome,'passed');
  for(const key of ['automatic','offlineAfterSecondUpdate','originUnavailable','uncachedNegative','navigationFromServiceWorker'])assert.equal(second[key],true);
  assert.equal(second.offlineReadyMs,proof.totalMs);assert.equal(second.offlineReadyMaximumMs,OFFLINE_READY_LIMIT_MS);
  assert.deepEqual(second.workers,proof.workers);
  const measured=validateOfflineReopen(proof,{buildId,scope,profile:second.profile});
  assert.deepEqual(proof.performance,measured,'False/missing measured performance result');
  assert.deepEqual(second.performance,measured,'Performance report differs from evidence');
  return measured;
}

// Check positive readiness evidence as well as delivered input. Only the
// existing known game-state blockers can justify a zero-input deferral.
export function validateSwapReadiness(prepared,expected,target,urgent){
  const o=prepared.observation;
  assert.ok(expected.sessionId&&expected.encounterId&&expected.attemptRunId);
  assert.notEqual(expected.hero,target);
  assert.equal(o.hero,expected.hero);
  assert.ok(Number.isInteger(o.tick)&&Number.isInteger(o.checkpointTick)&&o.checkpointTick>=0&&o.tick>=o.checkpointTick);
  assert.equal(o.paused,false);
  assert.ok(Number.isFinite(o.hp)&&Number.isFinite(o.targetHp)&&Number.isFinite(o.cooldown));
  assert.equal(typeof o.saving,'boolean');assert.equal(typeof o.canSwap,'boolean');assert.equal(typeof o.buttonDisabled,'boolean');
  if(prepared.status==='deferred'){
    assert.equal(prepared.marker,undefined);assert.equal(prepared.point,undefined);
    switch(prepared.reason){
      case 'saving':assert.equal(o.saving,true);assert.equal(o.buttonDisabled,true);break;
      case 'cooldown':assert.ok(!o.canSwap||o.cooldown!==0);break;
      case 'hp-recovered':assert.ok(urgent&&o.hp>=32);break;
      case 'target-dead':assert.ok(o.targetHp<=0);break;
      default:throw Error('Unexplained input deferral');
    }
    return false;
  }
  assert.equal(prepared.status,'armed');assert.equal(o.saving,false);assert.equal(o.canSwap,true);assert.equal(o.cooldown,0);
  assert.equal(o.buttonDisabled,false);assert.equal(o.buttonPressed,'false');assert.ok(o.targetHp>0);
  if(urgent)assert.ok(o.hp<32);
  assert.ok(Number.isFinite(prepared.marker.timeOrigin)&&Number.isFinite(prepared.marker.armedAt));
  assert.ok(Number.isFinite(prepared.point.x)&&Number.isFinite(prepared.point.y)&&prepared.point.x>=0&&prepared.point.y>=0);
  return true;
}
export function validateCheckpointSwapGate(probe,expected){
  assert.deepEqual(probe.session,expected,'Checkpoint probe belongs to another battle');
  assert.equal(probe.held.status,'deferred');assert.equal(probe.held.reason,'saving');
  assert.equal(validateSwapReadiness(probe.held,expected,'vanguard',false),false);
  assert.equal(probe.held.observation.canSwap,true);assert.equal(probe.held.observation.cooldown,0);
  assert.equal(probe.noObserverArmed,true);assert.equal(probe.released,true);
  assert.ok(Number.isInteger(probe.ackTick)&&probe.ackTick>probe.held.observation.checkpointTick,'Missing new durable checkpoint ACK');
  return {status:'passed',heldTick:probe.held.observation.tick,ackTick:probe.ackTick};
}
export function validateRequiredKitSwap(report,identity){
  const matches=report.swapEvidence?.filter(x=>x.scope==='required-kit-swap')??[];
  assert.equal(matches.length,1,'Missing or duplicate required native kit swap');
  const a=matches[0];
  assert.equal(a.expected.buildId,identity.sourceSha);
  assert.equal(a.expected.encounterId,'q11-s1');assert.equal(a.expected.hero,'yaga');assert.equal(a.target,'vanguard');
  // This scheduled kit probe is not the conditional low-HP timeout-recovery
  // branch. It requires the single actual native mouse click to complete normally.
  assert.equal(a.api,'resolved');assert.equal(a.outcome,'verified-delivery');
  assert.equal(a.windowMs,REQUIRED_KIT_SWAP_LIMIT_MS);
  assert.ok(Number.isFinite(a.elapsedMs)&&a.elapsedMs>=0&&a.elapsedMs<=REQUIRED_KIT_SWAP_LIMIT_MS,'Required kit swap exceeded whole readiness window');
  assert.equal(validateSwapReadiness({status:'armed',observation:a.preflight,point:a.point,marker:a.marker},a.expected,a.target,false),true);
  assert.ok(Number.isFinite(a.apiElapsedMs)&&a.apiElapsedMs>=0&&a.apiElapsedMs<=a.elapsedMs,'Native mouse command outside host window');
  const checkpointGate=validateCheckpointSwapGate(report.checkpointProbe,a.expected);
  const checked=validateKitSwapTrace(a.trace,a.marker,a.expected,a.target);
  assert.ok(checked.totalElapsedMs<=a.elapsedMs+2,'Native trace exceeds recorded host window');
  assert.deepEqual(a.proof,checked);
  return {status:'passed',...checked,checkpointGate};
}
