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
export async function armNativeSwap(page) {
  return page.evaluate(()=>{
    if(window.__ciNativeSwap)throw Error('Previous swap observer still armed');
    const events=[],controller=new AbortController();
    const compact=()=>{
      const s=window.restoreGame.snapshot(),session=s.progress.session;
      return {ready:s.ready,buildId:s.buildId,sessionId:session?.id??null,encounterId:session?.encounterId??null,
        attemptRunId:session?.attempt?.runId??null,phase:s.phase,hero:s.player.heroId,hp:s.player.hp,
        saving:s.saving,paused:s.paused,error:s.error,canSwap:s.view.canSwap,cooldown:s.view.cooldowns.swap,
        tick:s.tick,events:s.events.map(e=>({id:e.id,tick:e.tick,type:e.type,sourceId:e.sourceId}))};
    };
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
    return {timeOrigin:trace.timeOrigin,armedAt:trace.armedAt};
  });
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
export function validateNativeSwap(trace,marker,expected,target,limitMs=1000) {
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
  assert.ok(completed.at-trace.armedAt<=limitMs,'Native handler did not complete inside original delivery budget');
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
  return {eventId:fresh[0].id,tick:fresh[0].tick,hero:target,handlerElapsedMs:completed.at-trace.armedAt};
}

export function validateOfflineReopen(proof,expected) {
  assert.equal(proof.originClosed,true,'Origin still available');
  assert.equal(proof.requestsAfter,proof.requestsBefore,'Offline navigation reached the origin');
  assert.equal(proof.uncachedFailed,true,'Uncached request succeeded');
  assert.equal(proof.responseStatus,200);assert.equal(proof.fromServiceWorker,true,'Wrong navigation source');
  assert.ok(Number.isFinite(proof.beforeTimeOrigin)&&Number.isFinite(proof.afterTimeOrigin));
  assert.ok(proof.afterTimeOrigin>proof.beforeTimeOrigin,'Not a fresh document');
  assert.ok(Number.isFinite(proof.navigationMs)&&proof.navigationMs>=0&&proof.navigationMs<=5000,'Original navigation deadline exceeded');
  assert.ok(Number.isFinite(proof.totalMs)&&proof.totalMs>=proof.navigationMs&&proof.totalMs<=25000,'Original ready deadline exceeded');
  assert.equal(proof.ready,true);assert.equal(proof.phase,'world');assert.equal(proof.error,null);assert.equal(proof.saving,false);
  assert.equal(proof.buildId,expected.buildId);
  assert.equal(proof.workers.activeId,expected.buildId);assert.equal(proof.workers.controllerId,expected.buildId);
  assert.equal(proof.workers.activeState,'activated');assert.equal(proof.workers.scope,expected.scope);
  assert.deepEqual(proof.profile,expected.profile,'Durable progress differs');
}
