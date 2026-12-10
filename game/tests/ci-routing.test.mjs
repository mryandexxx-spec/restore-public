import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { shardNames, shards, expectedChecks, validateSelected, validateReceipts } from '../scripts/ci-shards.mjs';
import { policyVersion, approvalPath, leafOwners, protectedPolicyPath, deriveRoute, validateRouteEnvelope, verifyExactRoute } from '../scripts/ci-routing-policy.mjs';
import { policyDigest, readBaseApproval, routeDigest } from '../scripts/ci-routing.mjs';
const id={sourceSha:'a'.repeat(40),sourceTree:'b'.repeat(40),baseSha:'c'.repeat(40),baseTree:'d'.repeat(40),runId:'12',runAttempt:'1'};
const hash='f'.repeat(64),approval={schema:1,policyVersion,enabled:true,policyDigest:hash,reviewedHead:'e'.repeat(40),reviewRef:'review-fixture'};
const pending={...approval,enabled:false,policyDigest:null,reviewedHead:null,reviewRef:null};
const node=(modules=[],assets=[],opaque=[])=>({modules,assets,opaque,unresolved:[]});
const snapshot=(ref,tree)=>({ref,tree,files:['game/index.html','game/creatures.html','game/src/main.ts','game/src/creature-reference.ts',
  'game/tests/common-smoke.mjs',...Object.keys(leafOwners),'game/scripts/ci-routing.mjs',approvalPath,'game/tests/ui-actions.mjs',
  'game/package-lock.json','game/src/core.ts','game/docs/ci-parallel.md'],nodes:{
  'game/index.html':node(['game/src/main.ts']),'game/creatures.html':node(['game/src/creature-reference.ts']),
  'game/src/main.ts':node(['game/src/core.ts']),'game/src/core.ts':node(),'game/src/creature-reference.ts':node(),
  'game/tests/common-smoke.mjs':node(),'game/tests/ui-actions.mjs':node(),
  'game/scripts/ci-routing.mjs':node(),...Object.fromEntries(Object.keys(leafOwners).map(path=>[path,node()])),
},errors:[],unitRoots:[]});
const fixture=()=>({id,basePolicyDigest:hash,headPolicyDigest:hash,approval,
  changes:[{status:'M',path:'game/tests/graybox-smoke.mjs'}],
  graph:{status:'available',base:snapshot(id.baseSha,id.baseTree),head:snapshot(id.sourceSha,id.sourceTree),graphSha256:{base:hash,head:hash}}});
test('pending, missing or stale base review can only propose, never exclude',()=>{
  for(const value of [null,pending,{...approval,policyDigest:'0'.repeat(64)}]){
    const f=fixture();f.approval=value;const plan=deriveRoute(f);
    assert.deepEqual(plan.selected,shardNames);assert.deepEqual(plan.excluded,[]);
    assert.deepEqual(plan.proposed,['foundation','map-forward','map-reverse']);validateRouteEnvelope(plan,id);
  }
});
test('review-bound existing leaf edits select mandatory foundation and exact owner union',()=>{
  for(const [path,owners] of Object.entries(leafOwners)){
    const f=fixture();f.changes=[{status:'M',path}];const plan=deriveRoute(f);
    assert.deepEqual(plan.selected,shardNames.filter(n=>n==='foundation'||owners.includes(n)));
    assert.equal(plan.excluded.length,shardNames.length-plan.selected.length);validateRouteEnvelope(plan,id);
  }
  const f=fixture();f.changes.push({status:'M',path:'game/tests/direct-combat-smoke.mjs'},{status:'M',path:'game/docs/ci-parallel.md'});
  assert.deepEqual(deriveRoute(f).selected,['foundation','direct','map-forward','map-reverse']);
});
test('shared, unknown, self-edit, graph drift, rename or removed tests never narrow',()=>{
  const cases=[
    f=>f.changes.push({status:'M',path:'game/src/core.ts'}),
    f=>f.changes.push({status:'M',path:'game/package-lock.json'}),
    f=>f.changes.push({status:'M',path:approvalPath}),
    f=>f.changes.push({status:'M',path:'game/scripts/ci-routing.mjs'}),
    f=>f.headPolicyDigest='0'.repeat(64),
    f=>f.graph.head.nodes['game/tests/graybox-smoke.mjs'].modules.push('game/tests/ui-actions.mjs'),
    f=>f.graph.head.nodes['game/tests/graybox-smoke.mjs'].opaque.push('new dynamic edge'),
    f=>f.graph.head.nodes['game/src/main.ts'].modules.push('game/tests/graybox-smoke.mjs'),
    f=>f.graph.head.nodes['game/tests/direct-combat-smoke.mjs'].modules.push('game/tests/graybox-smoke.mjs'),
    f=>{f.changes=[{status:'D',path:'game/tests/graybox-smoke.mjs'},{status:'A',path:'game/tests/renamed.mjs'}];f.graph.head.files=f.graph.head.files.filter(x=>!x.endsWith('/graybox-smoke.mjs'));delete f.graph.head.nodes['game/tests/graybox-smoke.mjs'];f.graph.head.files.push('game/tests/renamed.mjs');f.graph.head.nodes['game/tests/renamed.mjs']=node();},
    f=>{f.changes.push({status:'A',path:'game/src/new-hero.ts'});f.graph.head.files.push('game/src/new-hero.ts');f.graph.head.nodes['game/src/new-hero.ts']=node();},
  ];
  for(const alter of cases){const f=fixture();alter(f);const plan=deriveRoute(f);assert.deepEqual(plan.selected,shardNames);assert.deepEqual(plan.excluded,[]);}
  const unavailable=fixture();unavailable.graph.status='unavailable';assert.throws(()=>deriveRoute(unavailable));
  const unresolved=fixture();unresolved.graph.head.nodes['game/src/core.ts'].unresolved=['unknown'];assert.throws(()=>deriveRoute(unresolved));
});
test('routing evidence rejects stale identity, missing foundation, wrong matrix or fabricated exclusions',()=>{
  const expected=deriveRoute(fixture());
  assert.deepEqual(verifyExactRoute(expected,expected,id),expected.selected);
  for(const mutate of [
    p=>p.identity.runAttempt='2',p=>p.identity.sourceSha='0'.repeat(40),p=>p.identity.baseSha='0'.repeat(40),
    p=>p.identity.sourceTree='0'.repeat(40),p=>p.identity.baseTree='0'.repeat(40),
    p=>p.selected=[],p=>p.selected.shift(),p=>p.selected.push('bogus'),p=>p.selected.push('foundation'),
    p=>p.selected.pop(),p=>p.excluded.pop(),p=>p.excluded.push(p.excluded[0]),p=>p.excluded[0].reason='fabricated',
    p=>p.excluded[0].owners=[],p=>p.graphSha256.head='0'.repeat(64),p=>p.approvalState='pending-independent-review',
    p=>p.basePolicyDigest='0'.repeat(64),p=>p.paths[0].owners=[],
  ]){const bad=structuredClone(expected);mutate(bad);assert.throws(()=>verifyExactRoute(bad,expected,id));}
  assert.throws(()=>validateSelected(['foundation','map-forward']));
});
test('selected receipt gate binds exact plan and fails on omitted, extra, stale or failed evidence',()=>{
  const selected=deriveRoute(fixture()).selected;
  const receipt=name=>({schema:1,shard:name,status:'passed',identity:{...id},routeDigest:hash,distDigest:hash,
    checks:expectedChecks(name).map(name=>({name,status:'passed',elapsedMs:1})),
    files:Object.fromEntries(shards[name].reports.map(r=>[r,{sha256:hash,bytes:1}]))});
  const all=selected.map(receipt);validateReceipts(all,id,selected,hash);
  for(const alter of [r=>r.pop(),r=>r.push(receipt('platform')),r=>r[1].routeDigest='0'.repeat(64),
    r=>r[1].status='failed',r=>r[1].checks[0].status='skipped',r=>r[1].identity.runAttempt='2',
    r=>r[1].distDigest='0'.repeat(64),r=>delete r[1].files[shards[r[1].shard].reports[0]]]){
    const bad=structuredClone(all);alter(bad);assert.throws(()=>validateReceipts(bad,id,selected,hash));
  }
});
test('real immutable Git policy fingerprint is stable for owned leaf edits and changes for shared gates',()=>{
  const root=mkdtempSync(join(tmpdir(),'restore-route-policy-')),git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  const write=(path,data)=>{const file=join(root,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,data);};
  const commit=message=>{git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm',message);return git('rev-parse','HEAD');};
  try{
    git('init','-q');write('.github/workflows/game.yml','name: Fixture\n');write('game/scripts/ci-routing.mjs','export const a=1;');
    write('game/tests/graybox-smoke.mjs','// leaf');const first=commit('base');
    assert.equal(readBaseApproval(first,join(root,'game')),null);const original=policyDigest(first,join(root,'game'));
    write('game/tests/graybox-smoke.mjs','// changed leaf');write(approvalPath,JSON.stringify({...approval,policyDigest:original}));
    const second=commit('leaf and approval');assert.equal(policyDigest(second,root),original);
    assert.equal(readBaseApproval(second,join(root,'game')).policyDigest,original);
    write('game/scripts/ci-routing.mjs','export const a=2;');const third=commit('changed policy');
    assert.notEqual(policyDigest(third,join(root,'game')),original);
    assert.equal(policyDigest(first,root),original);assert.equal(readBaseApproval(first,root),null);
    assert.ok(protectedPolicyPath('game/tests/common-smoke.mjs'));assert.ok(!protectedPolicyPath('game/tests/graybox-smoke.mjs'));
    assert.notEqual(routeDigest({a:1}),routeDigest({a:2}));
  }finally{rmSync(root,{recursive:true,force:true});}
});
