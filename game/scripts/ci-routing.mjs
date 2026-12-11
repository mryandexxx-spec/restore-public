// CI entry point, immutable Git inputs. Aggregate independently recomputes
// the plan from its own Git objects and the foundation's independently scanned graph.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzeRepository, parseNameStatus, validateSnapshotInventory } from './ci-impact-graph.mjs';
import { approvalPath, reviewPath, validateApproval, expectedReviewReceipt, expectedReviewProof, protectedPolicyPath, deriveRoute, validateRouteEnvelope, verifyExactRoute } from './ci-routing-policy.mjs';
import { canonicalDiff, hashJson } from './ci-admission.mjs';

const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024});
export const routeDigest=plan=>createHash('sha256').update(JSON.stringify(plan)).digest('hex');
export function gitIdentity(cwd=process.cwd(),env=process.env){
  const read=(...args)=>git(cwd,...args).trim();
  const id={sourceSha:read('rev-parse','HEAD'),sourceTree:read('rev-parse','HEAD^{tree}'),
    baseSha:env.GAME_BASE_SHA,baseTree:read('rev-parse',env.GAME_BASE_SHA+'^{tree}'),runId:env.GITHUB_RUN_ID,runAttempt:env.GITHUB_RUN_ATTEMPT};
  assert.equal(id.sourceSha,env.GAME_SOURCE_SHA);return id;
}
export function policyDigest(ref,cwd=process.cwd()){
  assert.match(ref,/^[a-f0-9]{40}$/);
  const entries=git(cwd,'ls-tree','--full-tree','-r','-z',ref).split('\0').filter(Boolean).map(line=>{
    const tab=line.indexOf('\t');assert.ok(tab>0);return {path:line.slice(tab+1),object:line.slice(0,tab)};
  }).filter(x=>protectedPolicyPath(x.path));
  assert.ok(entries.some(x=>x.path==='.github/workflows/game.yml'),'Missing actual CI workflow in policy inventory');
  return routeDigest(entries);
}
export function readBaseApproval(ref,cwd=process.cwd()){
  const paths=git(cwd,'ls-tree','--full-tree','-r','--name-only','-z',ref).split('\0');
  if(!paths.includes(approvalPath))return null;
  return JSON.parse(git(cwd,'show',ref+':'+approvalPath));
}
// Read actual separate immutable SUPPORT receipt and reviewed commit from
// trusted base history. Authority of the independent reviewer is governed by
// the maintained repository/CFD process; these are content/ancestry checks.
const rawHash=value=>createHash('sha256').update(value).digest('hex');
export function verifyBaseReview(base,approval,cwd=process.cwd()){
  validateApproval(approval);
  if(!approval?.enabled||approval.policyDigest!==policyDigest(base,cwd))return null;
  const get=(...args)=>git(cwd,...args).trim();
  for(const commit of [approval.reviewedHead,approval.reviewCommit])
    assert.equal(get('cat-file','-t',commit),'commit','Missing actual reviewed commit');
  assert.equal(get('rev-parse',approval.reviewedHead+'^{tree}'),approval.reviewedTree,'Reviewed tree differs');
  assert.equal(policyDigest(approval.reviewedHead,cwd),approval.policyDigest,'Reviewed policy differs');
  assert.equal(policyDigest(approval.reviewCommit,cwd),approval.policyDigest,'Review decision commit changed protected policy');
  git(cwd,'merge-base','--is-ancestor',approval.reviewedHead,approval.reviewCommit);
  git(cwd,'merge-base','--is-ancestor',approval.reviewCommit,base);
  const receipt=git(cwd,'show',approval.reviewCommit+':'+reviewPath);
  assert.equal(rawHash(receipt),approval.receiptSha256,'Review receipt bytes differ');
  assert.equal(git(cwd,'show',base+':'+reviewPath),receipt,'Base review receipt was removed/replaced');
  assert.deepEqual(JSON.parse(receipt),expectedReviewReceipt(approval),'Not an exact independent SUPPORT decision');
  return expectedReviewProof(approval,base);
}
function prepareReviewHistory(base,cwd=process.cwd()){
  const approval=readBaseApproval(base,cwd);validateApproval(approval);
  // No history fetch for disabled/stale policy. Enabled routing verifies real
  // ancestry, not a shallow object's syntactically valid SHA.
  if(approval?.enabled&&approval.policyDigest===policyDigest(base,cwd)&&git(cwd,'rev-parse','--is-shallow-repository').trim()==='true')
    git(cwd,'fetch','--no-tags','--unshallow','origin',base);
}
function treeLeaves(ref,cwd){
  assert.match(ref,/^[a-f0-9]{40}$/);
  return git(cwd,'ls-tree','--full-tree','-r','-z',ref).split('\0').filter(Boolean).map(line=>{
    const tab=line.indexOf('\t');assert.ok(tab>0);
    const [mode,type,sha]=line.slice(0,tab).split(' ');
    return {path:line.slice(tab+1),mode,type,sha};
  });
}
export function exactDiffDigest(base,head,cwd=process.cwd()){
  return hashJson(canonicalDiff(treeLeaves(base,cwd),treeLeaves(head,cwd)));
}
export function recomputeRoute(id,graph,cwd=process.cwd(),env=process.env){
  assert.equal(graph.status,'available','Planner requires complete graph');
  for(const [key,ref] of [['base',id.baseSha],['head',id.sourceSha]]){
    validateSnapshotInventory(graph[key],ref,cwd);
    assert.equal(routeDigest(graph[key].nodes),graph.graphSha256[key],'Graph content digest differs: '+key);
  }
  const gitChanges=parseNameStatus(git(cwd,'diff','--no-relative','--name-status','--no-renames','-z',id.baseSha,id.sourceSha,'--'));
  const actualChanges=canonicalDiff(treeLeaves(id.baseSha,cwd),treeLeaves(id.sourceSha,cwd));
  const changes=actualChanges.map(({path,status})=>({status,path}));
  assert.deepEqual([...gitChanges].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),changes,'Canonical diff disagrees with actual Git diff');
  const approval=readBaseApproval(id.baseSha,cwd);
  return deriveRoute({id,prNumber:env.GAME_PR_NUMBER,diffDigest:hashJson(actualChanges),changes,graph,
    basePolicyDigest:policyDigest(id.baseSha,cwd),headPolicyDigest:policyDigest(id.sourceSha,cwd),approval,
    approvalProof:verifyBaseReview(id.baseSha,approval,cwd)});
}
export function checkRoute(actual,id,graph,env=process.env){
  prepareReviewHistory(id.baseSha);
  const expected=recomputeRoute(id,graph,process.cwd(),env),selected=verifyExactRoute(actual,expected,id);
  assert.equal(routeDigest(actual),env.CI_ROUTE_DIGEST,'Route artifact differs from planner output');
  assert.deepEqual(JSON.parse(env.CI_ROUTE_SELECTED),selected,'Actual matrix output differs from plan');
  return selected;
}
function main(){
  assert.equal(process.argv[2],'plan');assert.ok(process.env.GITHUB_OUTPUT);
  const output=resolve(process.argv[3]),id=gitIdentity();
  prepareReviewHistory(id.baseSha);
  const audit=analyzeRepository(id.baseSha,id.sourceSha);
  const plan=recomputeRoute(id,audit.graph);
  validateRouteEnvelope(plan,id);
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(plan,null,2)+'\n');
  appendFileSync(process.env.GITHUB_OUTPUT,'selected='+JSON.stringify(plan.selected)+'\ndigest='+routeDigest(plan)+'\n');
  console.log('Exact route '+JSON.stringify({mode:plan.mode,selected:plan.selected,proposed:plan.proposed,reviewRequired:plan.reviewRequired,scopeReviewRequired:plan.scopeReviewRequired,testCoverageReviewRequired:plan.testCoverageReviewRequired,diffDigest:plan.diffDigest,approvalState:plan.approvalState,policyDigest:plan.headPolicyDigest,routeDigest:routeDigest(plan),blockers:plan.blockers}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main();
