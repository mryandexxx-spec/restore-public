import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingAdmission, validateMergeAdmission, hashJson, gitBlobSha, canonicalDiff } from '../scripts/ci-admission.mjs';
import { policyVersion, expectedReviewProof } from '../scripts/ci-routing-policy.mjs';
import { shardNames } from '../scripts/ci-shards.mjs';
const id={sourceSha:'a'.repeat(40),sourceTree:'b'.repeat(40),baseSha:'c'.repeat(40),baseTree:'d'.repeat(40),runId:'12',runAttempt:'1'};
const hash='f'.repeat(64),repo='mryandexxx-spec/restore-public',changed={path:'game/tests/direct-combat-smoke.mjs',status:'M'};
function fixture(broad=false){
  const selected=broad?[...shardNames]:['foundation','direct'];
  const changes=(broad?[changed,{path:'game/scripts/ci-routing.mjs',status:'M'}]:[changed]).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const baseInventory={sha:id.baseTree,truncated:false,tree:changes.map(c=>({path:c.path,mode:'100644',type:'blob',sha:'1'.repeat(40)}))};
  const headInventory={sha:id.sourceTree,truncated:false,tree:changes.map(c=>({path:c.path,mode:'100644',type:'blob',sha:'2'.repeat(40)}))};
  const diffDigest=hashJson(canonicalDiff(baseInventory.tree,headInventory.tree));
  const route={schema:2,policyVersion,identity:id,prNumber:'43',diffDigest,basePolicyDigest:hash,headPolicyDigest:hash,
    approvalState:broad?'pending-independent-review':'base-review-bound',approvalProof:broad?null:{status:'verified-git-review',baseSha:id.baseSha,policyDigest:hash},
    known:[...shardNames],mandatory:['foundation'],selected,proposed:selected,changes,coveragePaths:[changed],
    scopeReviewRequired:broad,testCoverageReviewRequired:true,reviewRequired:true,mode:broad?'all-active':'reviewed-selective',
    blockers:broad?['policy self-edit']:[],excluded:shardNames.filter(n=>!selected.includes(n)).map(shard=>({shard,rule:'b3-reviewed-existing-leaf-only',reason:'leaf only',changedPaths:[changed.path],owners:[{path:changed.path,shards:['direct']}]}))};
  const digest=hashJson(route),admission=pendingAdmission(route,digest);
  const verdict={...id,checksPassed:true,technicalChecksPassed:true,mergeAdmission:admission,
    parallel:{routeDigest:digest,selected,excluded:route.excluded,reviewRequired:true,scopeReviewRequired:broad,testCoverageReviewRequired:true}};
  const live={repository:repo,prNumber:'43',prState:'open',draft:false,mergeable:true,headRepository:repo,baseRef:'main',
    prHead:id.sourceSha,prBase:id.baseSha,mainSha:id.baseSha,mainTree:id.baseTree,headSha:id.sourceSha,headTree:id.sourceTree,
    mergePreviewSha:'e'.repeat(40),mergePreviewTree:id.sourceTree,mergePreviewParents:[id.baseSha,id.sourceSha],baseInventory,headInventory,
    run:{id:id.runId,attempt:id.runAttempt,head:id.sourceSha,event:'pull_request',status:'completed',conclusion:'success'},
    jobs:['Exact game impact plan',...selected.map(n=>'Game shard / '+n),'Foundation, transactions, mobile journey, and offline shell'].map(name=>({name,status:'completed',conclusion:'success'})),
    artifactVerification:'verified-exact-attempt',verdictSha256:hashJson(verdict)};
  const review={schema:1,kind:'independent-merge-review',decision:'SUPPORT',binding:admission.binding,verdictSha256:live.verdictSha256,
    scopeDecision:broad?'reviewed':'not-required',scopeRationale:broad?'Reviewed the exact shared policy diff.':null,unresolvedFindings:[],
    coverage:[{...changed,decision:'preserved-or-strengthened',rationale:'Compared each changed assertion to the exact base.'}]};
  const reviewText=JSON.stringify(review,null,2)+'\n';
  return {route,verdict,live,reviewText,reviewBlob:gitBlobSha(reviewText)};
}
function alterReview(input,mutate){const r=JSON.parse(input.reviewText);mutate(r);input.reviewText=JSON.stringify(r);input.reviewBlob=gitBlobSha(input.reviewText);}
test('technical PASS never authorizes merge; exact separately reviewed scope and coverage can admit',()=>{
  for(const broad of [false,true]){
    const f=fixture(broad);assert.equal(f.verdict.mergeAdmission.authorized,false);
    assert.equal(f.verdict.mergeAdmission.status,'review-required');
    assert.equal(validateMergeAdmission(f).status,'admitted');
    f.reviewText=null;f.reviewBlob=null;assert.throws(()=>validateMergeAdmission(f));
  }
});
test('admission blocks stale live refs, untested merge tree, missing actual jobs and wrong artifact proof',()=>{
  for(const mutate of [
    x=>x.live.mainSha='0'.repeat(40),x=>x.live.mainTree='0'.repeat(40),x=>x.live.prBase='0'.repeat(40),
    x=>x.live.prHead='0'.repeat(40),x=>x.live.headTree='0'.repeat(40),x=>x.live.mergePreviewTree='0'.repeat(40),
    x=>x.live.mergePreviewParents.reverse(),x=>x.live.headInventory.tree[0].sha='0'.repeat(40),x=>x.live.prNumber='44',
    x=>x.live.baseInventory.truncated=true,x=>x.live.headInventory.sha='0'.repeat(40),x=>x.live.headInventory.tree=[],
    x=>x.live.draft=true,x=>x.live.mergeable=false,x=>x.live.headRepository='other/repo',
    x=>x.live.run.attempt='2',x=>x.live.run.event='push',x=>x.live.run.conclusion='failure',
    x=>x.live.jobs.pop(),x=>x.live.jobs.push(x.live.jobs[0]),x=>x.live.jobs[1].conclusion='skipped',
    x=>x.live.artifactVerification='unknown',x=>x.live.verdictSha256='0'.repeat(64),
    x=>x.verdict.mergeAdmission.authorized=true,x=>x.verdict.technicalChecksPassed=false,
  ]){const f=fixture();mutate(f);assert.throws(()=>validateMergeAdmission(f));}
});
test('missing/stale review, removed assertion without equivalent coverage and non-SUPPORT all block',()=>{
  for(const mutate of [
    r=>r.decision='REVISE',r=>r.decision='HOLD',r=>r.binding.sourceSha='0'.repeat(40),
    r=>r.binding.baseSha='0'.repeat(40),r=>r.binding.expectedMergeTree='0'.repeat(40),r=>r.binding.diffDigest='0'.repeat(64),
    r=>r.binding.runAttempt='2',r=>r.binding.routeDigest='0'.repeat(64),r=>r.verdictSha256='0'.repeat(64),
    r=>r.coverage=[],r=>r.coverage[0].decision='weakened',r=>r.coverage[0].decision='unknown',
    r=>r.coverage[0].rationale='',r=>r.unresolvedFindings=['deleted assertion'],
  ]){const f=fixture();alterReview(f,mutate);assert.throws(()=>validateMergeAdmission(f));}
  const bad=fixture();bad.reviewBlob='0'.repeat(40);assert.throws(()=>validateMergeAdmission(bad));
  const broad=fixture(true);alterReview(broad,r=>r.scopeDecision='not-required');assert.throws(()=>validateMergeAdmission(broad));
});

test('canonical Git diff binds exact modes, old/new objects, added and deleted paths',()=>{
  const entry=(path,sha,mode='100644',type='blob')=>({path,sha:sha.repeat(40),mode,type});
  const base=[entry('game/tests/old.mjs','1'),entry('game/tests/direct.mjs','2'),entry('game/tests/mode.mjs','3')];
  const head=[entry('game/tests/new.mjs','1'),entry('game/tests/direct.mjs','4'),entry('game/tests/mode.mjs','3','120000')];
  const changed=canonicalDiff(base,head);
  assert.deepEqual(changed.map(({path,status})=>({path,status})),[
    {path:'game/tests/direct.mjs',status:'M'},{path:'game/tests/mode.mjs',status:'T'},
    {path:'game/tests/new.mjs',status:'A'},{path:'game/tests/old.mjs',status:'D'}]);
  assert.equal(hashJson(changed),hashJson(canonicalDiff([...base].reverse(),[...head].reverse())));
  const altered=structuredClone(head);altered[1].sha='5'.repeat(40);
  assert.notEqual(hashJson(changed),hashJson(canonicalDiff(base,altered)));
  assert.throws(()=>canonicalDiff(base,[...head,head[0]]));
});
