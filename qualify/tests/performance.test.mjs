import test from 'node:test';
import assert from 'node:assert/strict';
import {PerformanceRun,frameSummary} from '../test-build/performance.js';
test('quantiles include stalls rather than trimming the sample',()=>{
 const r=frameSummary([16,16,16,160]);assert.equal(r.p95Ms,160);assert.equal(r.over100Fraction,.25);assert.equal(r.samples,4);
});
test('render and RAF are independent counts, with distinct simulation ticks',()=>{
 const r=new PerformanceRun();r.start(0,{target:30,preset:'normal',workloadId:'unit',warmupMs:0,durationMs:1000});r.observeRender(0);
 for(let i=1;i<=30;i++){r.observeRaf();r.observeRaf();r.observeSimulation(2);r.observeRender(i*1000/30);}
 const report=r.report();assert.equal(report.status,'completed');assert.equal(report.samples,30);assert.equal(report.rafCallbacks,60);
 assert.equal(report.simulationTicks,60);assert.ok(Math.abs(report.fps-30)<.01);assert.equal(report.fullProtocol,false);assert.equal(report.withinProposedBudgets,false);
});
test('hidden invalidation freezes the result, later frames cannot repair it',()=>{
 const r=new PerformanceRun();r.start(0,{target:60,preset:'normal',workloadId:'unit',warmupMs:0,durationMs:1000});
 r.observeRender(0);r.observeRender(17);r.invalidate('hidden');const before=r.report();r.observeRender(2000);
 assert.deepEqual(r.report(),before);assert.equal(before.valid,false);assert.deepEqual(before.invalidReasons,['hidden']);
});
test('dropped catch-up is invalid even when measured render intervals are smooth',()=>{
 const r=new PerformanceRun();r.start(0,{target:60,preset:'normal',workloadId:'unit',warmupMs:0,durationMs:1000});
 r.observeRender(0);r.observeSimulation(5,400);assert.equal(r.report().status,'invalid');assert.equal(r.report().droppedMs,400);
});
test('a complete ten minute protocol can meet the explicitly provisional budgets',()=>{
 const r=new PerformanceRun();r.start(0,{target:60,preset:'normal',workloadId:'unit'});
 r.observeRender(30000);
 for(let i=1;i<=36001 && r.active;i++){r.observeSimulation();r.observeRaf();r.observeRender(30000+i*1000/60);}
 const report=r.report();assert.equal(report.status,'completed');assert.equal(report.fullProtocol,true);assert.equal(report.withinProposedBudgets,true);
});
test('warmup catch-up is reported separately from the measured interval',()=>{
 const r=new PerformanceRun();r.start(0,{target:60,preset:'normal',workloadId:'unit'});
 r.observeSimulation(5,300);assert.equal(r.status,'warmup');r.observeRender(30000);
 assert.equal(r.status,'running');assert.equal(r.report().droppedMs,0);assert.equal(r.report().warmupDroppedMs,300);
});
