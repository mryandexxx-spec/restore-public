// Conservative B3 v1: only existing, explicitly owned leaf test edits
// may narrow after independent review is recorded on the trusted base.
import assert from 'node:assert/strict';
import { shardNames, validateSelected } from './ci-shards.mjs';
import { browserRoots, reachable, previewImpact } from './ci-impact-policy.mjs';
export const policyVersion='b3-leaf-v1';
export const approvalPath='game/scripts/ci-routing-approval.json';
export const leafOwners=Object.freeze({
  'game/tests/smoke.mjs':['foundation-full'],
  'game/tests/resource-cancel-smoke.mjs':['resource-ui'],
  'game/tests/resource-smoke.mjs':['resource-ui'],
  'game/tests/ui-r5-smoke.mjs':['resource-ui'],
  'game/tests/direct-combat-smoke.mjs':['direct'],
  'game/tests/factory-game-smoke.mjs':['factory'],
  'game/tests/creature-smoke.mjs':['creature'],
  'game/tests/reference-update-smoke.mjs':['creature'],
  'game/tests/graybox-smoke.mjs':['map-forward','map-reverse'],
  'game/tests/pwa-smoke.mjs':['platform'],
});
export function protectedPolicyPath(path){
  return path!==approvalPath&&(
    path.startsWith('.github/')||path.startsWith('game/scripts/')||
    path.startsWith('game/tests/')&&!Object.hasOwn(leafOwners,path)||
    /^game\/(?:package(?:-lock)?\.json|tsconfig.*\.json|(?:vite|pwa)\.config\.mjs|\.gitignore)$/.test(path)
  );
}
const isDocs=path=>path==='game/README.md'||path.startsWith('game/docs/');
const sha=/^[a-f0-9]{40}$/,hash=/^[a-f0-9]{64}$/;
export function validateApproval(approval){
  if(approval===null)return;
  assert.equal(approval.schema,1);assert.equal(approval.policyVersion,policyVersion);
  assert.deepEqual(Object.keys(approval).sort(),['enabled','policyDigest','policyVersion','reviewRef','reviewedHead','schema'].sort());
  assert.equal(typeof approval.enabled,'boolean');
  if(approval.enabled){
    assert.match(approval.policyDigest,hash);assert.match(approval.reviewedHead,sha);
    assert.ok(typeof approval.reviewRef==='string'&&approval.reviewRef.trim().length>0,'Missing independent review reference');
  }else{
    assert.equal(approval.policyDigest,null);assert.equal(approval.reviewRef,null);assert.equal(approval.reviewedHead,null);
  }
}
function checkIdentity(id){
  for(const key of ['sourceSha','sourceTree','baseSha','baseTree'])assert.match(id[key],sha);
  for(const key of ['runId','runAttempt'])assert.match(id[key],/^[1-9][0-9]*$/);
}
const sameNode=(a,b)=>a&&b&&['modules','assets','opaque','unresolved'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
export function deriveRoute({id,changes,graph,basePolicyDigest,headPolicyDigest,approval}){
  checkIdentity(id);assert.match(basePolicyDigest,hash);assert.match(headPolicyDigest,hash);
  validateApproval(approval);assert.equal(graph.status,'available');
  assert.equal(graph.base.ref,id.baseSha);assert.equal(graph.head.ref,id.sourceSha);
  assert.equal(graph.base.tree,id.baseTree);assert.equal(graph.head.tree,id.sourceTree);
  for(const key of ['base','head'])assert.match(graph.graphSha256[key],hash);
  for(const g of [graph.base,graph.head]){
    assert.deepEqual(g.errors,[]);assert.ok(Object.keys(g.nodes).length>0);
    for(const node of Object.values(g.nodes))assert.deepEqual(node.unresolved,[]);
  }
  assert.ok(Array.isArray(changes)&&changes.length>0,'Empty route diff');
  assert.equal(new Set(changes.map(c=>c.path)).size,changes.length,'Duplicate changed path');
  const shadow=previewImpact(changes,graph.base,graph.head);
  const baseRuntime=reachable(graph.base,['game/index.html','game/creatures.html']);
  const headRuntime=reachable(graph.head,['game/index.html','game/creatures.html']);
  const consumers=Object.fromEntries(shardNames.map(n=>[n,[reachable(graph.base,browserRoots[n]),reachable(graph.head,browserRoots[n])]]));
  const affected=new Set(['foundation']),paths=[],blockers=[];
  const oldFiles=new Set(graph.base.files),newFiles=new Set(graph.head.files);
  let leafCount=0;
  for(const {path,status} of changes){
    assert.ok(typeof path==='string'&&path.length>0);
    const exists=({A:!oldFiles.has(path)&&newFiles.has(path),D:oldFiles.has(path)&&!newFiles.has(path),M:oldFiles.has(path)&&newFiles.has(path),T:oldFiles.has(path)&&newFiles.has(path)})[status];
    if(!exists)blockers.push('Diff inventory mismatch: '+status+' '+path);
    if(isDocs(path)){paths.push({path,status,rule:'documentation-only',owners:[]});continue;}
    const owners=Object.hasOwn(leafOwners,path)?leafOwners[path]:null;
    const observed=shardNames.filter(n=>consumers[n].some(s=>s.has(path)));
    if(status!=='M'||!owners){
      blockers.push('Outside existing reviewed leaf test scope: '+path);
      paths.push({path,status,rule:'broad',owners:observed});continue;
    }
    leafCount++;
    if(baseRuntime.has(path)||headRuntime.has(path)||!sameNode(graph.base.nodes[path],graph.head.nodes[path])||
       JSON.stringify(observed)!==JSON.stringify(owners)){
      blockers.push('Leaf ownership or dependency boundary changed: '+path);
    }
    for(const n of owners)affected.add(n);
    paths.push({path,status,rule:'existing-test-leaf',owners:[...owners],observedConsumers:observed});
  }
  if(!leafCount)blockers.push('No reviewed leaf test edit');
  if(shadow.reviewRequired)blockers.push('B1 impact analysis requires review');
  if(shadow.proposed.some(n=>!affected.has(n)))blockers.push('B1 indicates additional affected shards');
  if(basePolicyDigest!==headPolicyDigest)blockers.push('Policy or protected build/test contract changed');
  if(changes.some(c=>c.path===approvalPath||protectedPolicyPath(c.path)))blockers.push('Policy/approval self-edit cannot authorize exclusions');
  const proposed=blockers.length?[...shardNames]:shardNames.filter(n=>affected.has(n));
  const approvalState=!approval?.enabled?'pending-independent-review':
    approval.policyDigest!==basePolicyDigest?'stale-review':'base-review-bound';
  const selected=approvalState==='base-review-bound'&&blockers.length===0?proposed:[...shardNames];
  validateSelected(selected);validateSelected(proposed);
  const excluded=shardNames.filter(n=>!selected.includes(n)).map(shard=>({
    shard,rule:'b3-reviewed-existing-leaf-only',changedPaths:paths.map(p=>p.path),
    owners:paths.filter(p=>p.rule==='existing-test-leaf').map(p=>({path:p.path,shards:p.owners})),
    reason:'Only existing owned leaf tests changed; runtime and protected policy unchanged, both graphs confirm no consumer in this shard.',
  }));
  return {schema:1,policyVersion,identity:{...id},basePolicyDigest,headPolicyDigest,approvalState,
    reviewRef:approvalState==='base-review-bound'?approval.reviewRef:null,reviewedHead:approvalState==='base-review-bound'?approval.reviewedHead:null,
    known:[...shardNames],mandatory:['foundation'],changes,graphSha256:{...graph.graphSha256},paths,proposed,selected,excluded,
    reviewRequired:shadow.reviewRequired||blockers.length>0||approvalState!=='base-review-bound',
    testCoverageReviewRequired:leafCount>0,blockers,mode:excluded.length?'reviewed-selective':'all-active',
    note:'Selection is only scope, not approval of changed assertions. Independent review and exact aggregate still govern merge.'};
}
export function validateRouteEnvelope(plan,id){
  checkIdentity(id);assert.equal(plan.schema,1);assert.equal(plan.policyVersion,policyVersion);
  assert.deepEqual(plan.identity,id);
  assert.deepEqual(plan.known,shardNames);assert.deepEqual(plan.mandatory,['foundation']);
  validateSelected(plan.selected);validateSelected(plan.proposed);
  assert.deepEqual(plan.excluded.map(x=>x.shard),shardNames.filter(n=>!plan.selected.includes(n)),'Incomplete/duplicate positive exclusions');
  for(const e of plan.excluded){
    assert.equal(e.rule,'b3-reviewed-existing-leaf-only');assert.ok(e.reason&&e.changedPaths.length&&e.owners.length);
  }
  if(plan.excluded.length){
    assert.equal(plan.approvalState,'base-review-bound');assert.equal(plan.mode,'reviewed-selective');
    assert.equal(plan.basePolicyDigest,plan.headPolicyDigest);assert.deepEqual(plan.blockers,[]);
  }else{assert.equal(plan.mode,'all-active');assert.deepEqual(plan.selected,shardNames);}
  return plan.selected;
}
export function verifyExactRoute(actual,expected,id){
  validateRouteEnvelope(actual,id);
  assert.deepEqual(actual,expected,'Route plan differs from independently recomputed exact scope');
  return actual.selected;
}
