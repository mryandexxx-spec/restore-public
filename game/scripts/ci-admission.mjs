// Technical CI is not merge authorization. This read-only guard consumes a
// fresh trusted operator snapshot and the independently authored review bytes.
// It does not merge, fetch private data, or claim GitHub branch protection.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateRouteEnvelope } from './ci-routing-policy.mjs';
import { validateSelected } from './ci-shards.mjs';

const repository='mryandexxx-spec/restore-public';
const sha=/^[a-f0-9]{40}$/,hash=/^[a-f0-9]{64}$/;
export function hashJson(value){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}
export function gitBlobSha(text){
  const bytes=Buffer.from(text,'utf8');
  return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}
export function pendingAdmission(route,routeDigest){
  validateRouteEnvelope(route,route.identity);assert.match(routeDigest,hash);
  return {schema:1,status:route.reviewRequired?'review-required':'verification-required',authorized:false,
    binding:{repository,prNumber:route.prNumber,...route.identity,expectedMergeTree:route.identity.sourceTree,
      routeDigest,diffDigest:route.diffDigest,policyDigest:route.headPolicyDigest},
    scopeReviewRequired:route.scopeReviewRequired,testCoverageReviewRequired:route.testCoverageReviewRequired,
    coveragePaths:route.coveragePaths,
    note:'Technical PASS only. Trusted operator must verify current refs, merge tree, actual CI and independent exact review before merge.'};
}
export function validateMergeAdmission({route,verdict,live,reviewText,reviewBlob}){
  const digest=hashJson(route),expected=pendingAdmission(route,digest),binding=expected.binding,id=route.identity;
  assert.equal(verdict.technicalChecksPassed,true,'No technical PASS');
  assert.equal(verdict.checksPassed,true);
  for(const [key,value] of Object.entries(id))assert.equal(verdict[key],value,'Wrong verdict '+key);
  assert.deepEqual(verdict.mergeAdmission,expected,'Wrong admission binding');
  assert.equal(verdict.parallel.routeDigest,digest);
  assert.deepEqual(verdict.parallel.selected,route.selected);assert.deepEqual(verdict.parallel.excluded,route.excluded);
  assert.equal(verdict.parallel.reviewRequired,route.reviewRequired);
  assert.equal(verdict.parallel.testCoverageReviewRequired,route.testCoverageReviewRequired);
  validateSelected(route.selected);
  assert.equal(live.repository,repository);assert.equal(live.prNumber,route.prNumber);
  assert.equal(live.prState,'open');assert.equal(live.draft,false);assert.equal(live.mergeable,true);
  assert.equal(live.headRepository,repository);assert.equal(live.baseRef,'main');
  assert.equal(live.prHead,id.sourceSha);assert.equal(live.prBase,id.baseSha);
  assert.equal(live.mainSha,id.baseSha);assert.equal(live.mainTree,id.baseTree);
  assert.equal(live.headSha,id.sourceSha);assert.equal(live.headTree,id.sourceTree);
  assert.match(live.mergePreviewSha,sha);assert.equal(live.mergePreviewTree,binding.expectedMergeTree,'Untested merge tree');
  assert.deepEqual(live.mergePreviewParents,[id.baseSha,id.sourceSha],'Wrong merge preview parents');
  assert.equal(live.diffDigest,route.diffDigest,'Live exact diff differs');
  assert.equal(live.run.id,id.runId);assert.equal(live.run.attempt,id.runAttempt);assert.equal(live.run.head,id.sourceSha);
  assert.equal(live.run.event,'pull_request');assert.equal(live.run.status,'completed');assert.equal(live.run.conclusion,'success');
  const names=['Exact game impact plan',...route.selected.map(n=>'Game shard / '+n),'Foundation, transactions, mobile journey, and offline shell'];
  assert.deepEqual(live.jobs.map(j=>j.name).sort(),names.sort(),'Wrong actual job set');
  assert.ok(live.jobs.every(j=>j.status==='completed'&&j.conclusion==='success'),'Actual job did not pass');
  // Supplied only after checking downloaded exact-attempt verdict/manifest and
  // all selected artifact inventory/digests against the actual Actions API.
  assert.equal(live.artifactVerification,'verified-exact-attempt');
  assert.match(live.verdictSha256,hash);assert.equal(live.verdictSha256,hashJson(verdict));
  if(route.reviewRequired){
    // Review must be obtained independently from the trusted review store by
    // the operator, not from files or claims authored by the candidate PR.
    assert.equal(typeof reviewText,'string','Missing independent review');
    assert.match(reviewBlob,sha);assert.equal(gitBlobSha(reviewText),reviewBlob,'Review bytes differ from trusted Git blob');
    const review=JSON.parse(reviewText);
    assert.equal(review.schema,1);assert.equal(review.kind,'independent-merge-review');
    assert.equal(review.decision,'SUPPORT');assert.deepEqual(review.binding,binding,'Missing/stale exact candidate review');
    assert.equal(review.verdictSha256,live.verdictSha256,'Review did not inspect this exact verdict');
    assert.equal(review.scopeDecision,route.scopeReviewRequired?'reviewed':'not-required');
    assert.deepEqual(review.unresolvedFindings,[]);
    assert.deepEqual(review.coverage.map(c=>({path:c.path,status:c.status})),expected.coveragePaths,'Incomplete reviewed test diff');
    for(const c of review.coverage){
      assert.equal(c.decision,'preserved-or-strengthened','Changed/removed assertions not accepted');
      assert.ok(typeof c.rationale==='string'&&c.rationale.trim().length>0,'Missing coverage review rationale');
    }
  }else{assert.equal(reviewText,null);assert.equal(reviewBlob,null);}
  return {schema:1,status:'admitted',binding,reviewBlob,verdictSha256:live.verdictSha256,mergePreviewSha:live.mergePreviewSha};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  assert.equal(process.argv[2],'verify');
  const input=JSON.parse(readFileSync(process.argv[3],'utf8'));
  console.log(JSON.stringify(validateMergeAdmission(input),null,2));
}
