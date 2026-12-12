import test from 'node:test';
import assert from 'node:assert/strict';
import {shards,shardNames,identityFields,expectedChecks,validateReceipts,validateMapReports,validateCommonReport,commonCaseIds} from '../scripts/ci-shards.mjs';
const id=Object.fromEntries(identityFields.map(k=>[k,k+'-fixture']));
const receipt=name=>({schema:1,shard:name,status:'passed',identity:{...id},distDigest:'a'.repeat(64),
  checks:expectedChecks(name).map(name=>({name,status:'passed',elapsedMs:1})),
  files:Object.fromEntries(shards[name].reports.map(r=>[r,{sha256:'b'.repeat(64),bytes:10}]))});
const batch=()=>shardNames.map(receipt);
test('parallel gate covers every existing entry and both map orders',()=>{
  const scripts=shardNames.flatMap(n=>shards[n].scripts).sort();
  assert.deepEqual(scripts,['common-smoke.mjs','creature-smoke.mjs','direct-combat-smoke.mjs','factory-game-smoke.mjs','graybox-smoke.mjs','graybox-smoke.mjs','pwa-smoke.mjs','reference-update-smoke.mjs','resource-cancel-smoke.mjs','resource-smoke.mjs','smoke.mjs','ui-r5-smoke.mjs'].sort());
  assert.equal(shards['map-forward'].order,'S3-S4');assert.equal(shards['map-reverse'].order,'S4-S3');
  validateReceipts(batch(),id);
});
test('aggregate rejects missing, duplicate, skipped or failed shard and incomplete checks',()=>{
  assert.throws(()=>validateReceipts(batch().slice(1),id));
  for(const change of [
    b=>{b[0]=b[1]}, b=>{b[0].status='skipped'}, b=>{b[0].status='failed'},
    b=>{b[0].checks.pop()}, b=>{b[0].checks[0].status='skipped'},
    b=>{delete b[0].files[shards.foundation.reports[0]]},
    b=>{b[0].files[shards.foundation.reports[0]].bytes=0},
    b=>{b[0].distDigest='c'.repeat(64)},
  ]) {const b=batch();change(b);assert.throws(()=>validateReceipts(b,id));}
});
test('every source/base/tree/run/attempt mismatch blocks',()=>{
  for(const key of identityFields){const b=batch();b[1].identity[key]='stale';assert.throws(()=>validateReceipts(b,id));}
});
test('real map report must include alternate order, recovery, ACK and every required completion',()=>{
  const common=order=>['cold legacy '+order,'travel new world '+order,'final physically reached '+order,'offline durable map '+order,'all map sections freed '+order];
  const a={status:'passed',source:id,orders:['S3-S4'],errors:[],rows:[...common('S3-S4'),'S2 real source objective','vanguard real shield','Ivan real mark and precision reaction','Yaga real circle retains original owner after swap','same S4 attempt resumed offline','injected unrecoverable checkpoint released reserve exactly once','S4 upper source victory','S4 lower source victory'].map(name=>({name}))};
  const b={status:'passed',source:id,orders:['S4-S3'],errors:[],rows:[...common('S4-S3'),'read-only map and discovered secret survive delayed battle ACK','S4 middle source victory'].map(name=>({name}))};
  validateMapReports(a,b,id);
  for(let i=0;i<a.rows.length;i++){const wrong=structuredClone(a);wrong.rows.splice(i,1);assert.throws(()=>validateMapReports(wrong,b,id));}
  assert.throws(()=>validateMapReports(a,a,id));
});

test('mandatory common gate rejects missing stage, false combat or stale durable proof',()=>{
  const common={schema:1,kind:'mandatory-common-native-input',status:'passed',source:id,errors:[],
    checks:commonCaseIds.map(id=>({id,status:'passed',elapsedMs:1})),screenshots:['common-boot.jpg','common-victory.jpg','common-reopen.jpg'],
    observations:{decline:{voluntary:true,unchanged:true},equipment:{item:'spare-staff'},entry:{encounter:'crossing'},
      combat:{actions:2,sawHit:true,sawAuto:true,physicsAdvanced:true,firstClear:true,kind:'victory',encounter:'crossing',supplies:8,rewardedIds:['first-crossing'],restoredIds:['old-bridge']},
      return:{samePoint:true,restoredBridge:true},reopen:{sameProfile:true,progressEqual:true}}};
  validateCommonReport(common,id);
  for(const modify of [r=>r.checks.pop(),r=>r.checks[1].id=r.checks[0].id,r=>r.checks[0].status='skipped',r=>r.screenshots.pop(),
    r=>r.observations.combat.actions=0,r=>r.observations.combat.sawHit=false,r=>r.observations.combat.supplies=0,
    r=>r.observations.reopen.progressEqual=false,r=>r.source={...r.source,runAttempt:'stale'}]){
    const wrong=structuredClone(common);modify(wrong);assert.throws(()=>validateCommonReport(wrong,id));
  }
});
