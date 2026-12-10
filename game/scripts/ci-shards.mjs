// Public CI contract. No change to the runtime or to test assertions.
import assert from 'node:assert/strict';

export const shards = Object.freeze({
  foundation: { scripts: ['common-smoke.mjs'], reports: ['common-smoke.json','ci-impact-shadow.json','ci-impact-graph.json'], browser: 'webkit' },
  'foundation-full': { scripts: ['smoke.mjs'], reports: ['game-webkit-smoke.json'], browser: 'webkit' },
  'resource-ui': { scripts: ['resource-cancel-smoke.mjs','resource-smoke.mjs','ui-r5-smoke.mjs'], reports: ['resource-cancellation.json','resource-smoke.json','ui-r5.json'], browser: 'both' },
  direct: { scripts: ['direct-combat-smoke.mjs'], reports: ['direct-combat.json'], browser: 'webkit' },
  factory: { scripts: ['factory-game-smoke.mjs'], reports: ['factory-game-before.json','factory-game-after.json','mixed-roster.json','feedback/report.json'], browser: 'webkit' },
  creature: { scripts: ['creature-smoke.mjs','reference-update-smoke.mjs'], reports: ['creature-smoke.json','reference-update.json'], browser: 'chromium' },
  'map-forward': { scripts: ['graybox-smoke.mjs'], reports: ['q11-graybox-s3-s4.json'], order: 'S3-S4', browser: 'chromium' },
  'map-reverse': { scripts: ['graybox-smoke.mjs'], reports: ['q11-graybox-s4-s3.json'], order: 'S4-S3', browser: 'chromium' },
  platform: { scripts: ['pwa-smoke.mjs'], reports: ['pwa-smoke.json'], browser: 'chromium' },
});
export const shardNames = Object.freeze(Object.keys(shards));
export const identityFields = ['sourceSha','sourceTree','baseSha','baseTree','runId','runAttempt'];
export function expectedChecks(name) {
  const spec = shards[name];
  assert.ok(spec, 'Unknown shard '+name);
  return ['inputs','install',...(name==='foundation'?['impact-shadow','typecheck','unit']:['compile']),'build','browser',...(name==='platform'?[]:['preview']),...spec.scripts,'clean'];
}
export function validateSelected(selected){
  assert.ok(Array.isArray(selected)&&selected.length>0&&selected.includes('foundation'),'Missing mandatory foundation');
  assert.deepEqual(selected,shardNames.filter(n=>selected.includes(n)),'Unknown, duplicated or unordered selected shard');
  assert.equal(selected.includes('map-forward'),selected.includes('map-reverse'),'Both map orders are jointly owned');
}
export function validateReceipts(receipts, identity, selected=shardNames, routeDigest=undefined) {
  validateSelected(selected);
  if(routeDigest!==undefined)assert.match(routeDigest,/^[a-f0-9]{64}$/);
  assert.equal(receipts.length, selected.length, 'Incomplete or duplicate shard receipts');
  const seen = new Set();
  for (const receipt of receipts) {
    const name=receipt.shard, spec=shards[name];
    assert.ok(Object.hasOwn(shards,name)&&selected.includes(name), 'Unexpected/unselected shard '+name);
    if(routeDigest!==undefined)assert.equal(receipt.routeDigest,routeDigest,'Wrong route binding in '+name);
    assert.ok(!seen.has(name), 'Duplicate shard '+name); seen.add(name);
    assert.equal(receipt.schema,1);
    assert.equal(receipt.status,'passed','Shard did not pass: '+name);
    for(const key of identityFields) {
      assert.ok(typeof identity[key]==='string'&&identity[key].length, 'Missing expected identity '+key);
      assert.equal(receipt.identity[key],identity[key],'Wrong '+key+' in '+name);
    }
    assert.deepEqual(receipt.checks.map(x=>x.name),expectedChecks(name),'Missing or unexpected check in '+name);
    for(const check of receipt.checks) {
      assert.equal(check.status,'passed', 'Failed check '+name+'/'+check.name);
      assert.ok(Number.isFinite(check.elapsedMs)&&check.elapsedMs>=0);
    }
    assert.match(receipt.distDigest,/^[a-f0-9]{64}$/);
    assert.equal(receipt.distDigest,receipts[0].distDigest,'Different dist tested in '+name);
    for(const report of spec.reports) {
      assert.ok(Object.hasOwn(receipt.files,report),'Missing report '+name+'/'+report);
      assert.match(receipt.files[report].sha256,/^[a-f0-9]{64}$/);
      assert.ok(receipt.files[report].bytes>0,'Empty report '+report);
    }
  }
  assert.deepEqual([...seen].sort(),[...selected].sort());
}
export function validateMapReports(forward,reverse,identity) {
  const cases=[
    [forward,'S3-S4',['S2 real source objective','vanguard real shield','Ivan real mark and precision reaction','Yaga real circle retains original owner after swap','same S4 attempt resumed offline','injected unrecoverable checkpoint released reserve exactly once','S4 upper source victory','S4 lower source victory']],
    [reverse,'S4-S3',['read-only map and discovered secret survive delayed battle ACK','S4 middle source victory']],
  ];
  for (const [report,order,required] of cases) {
    assert.equal(report.status,'passed'); assert.deepEqual(report.orders,[order]); assert.deepEqual(report.errors,[]);
    for(const key of identityFields) assert.equal(report.source[key],identity[key],'Wrong map '+key);
    const names=report.rows.map(r=>r.name);
    for(const name of [...required,'cold legacy '+order,'travel new world '+order,'final physically reached '+order,'offline durable map '+order,'all map sections freed '+order]) {
      assert.ok(names.includes(name),'Missing real map case '+order+'/'+name);
    }
  }
}

export const commonCaseIds=Object.freeze(['controlled-boot','owned-staff','scout-decline','native-enter','real-fight-victory','return-restoration','durable-reopen']);
export function validateCommonReport(report,identity) {
  assert.equal(report.schema,1);assert.equal(report.kind,'mandatory-common-native-input');assert.equal(report.status,'passed');
  for(const key of identityFields)assert.equal(report.source[key],identity[key],'Wrong common '+key);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.checks.map(c=>c.id),commonCaseIds);
  for(const c of report.checks){assert.equal(c.status,'passed');assert.ok(Number.isFinite(c.elapsedMs)&&c.elapsedMs>=0);}
  for(const file of ['common-boot.jpg','common-victory.jpg','common-reopen.jpg'])assert.ok(report.screenshots.includes(file),'Missing common screenshot '+file);
  const o=report.observations;
  assert.equal(o.decline.voluntary,true);assert.equal(o.decline.unchanged,true);
  assert.equal(o.equipment.item,'spare-staff');assert.equal(o.entry.encounter,'crossing');
  assert.ok(o.combat.actions>0);for(const key of ['sawHit','sawAuto','physicsAdvanced','firstClear'])assert.equal(o.combat[key],true);
  assert.equal(o.combat.kind,'victory');assert.equal(o.combat.encounter,'crossing');assert.equal(o.combat.supplies,8);
  assert.deepEqual(o.combat.rewardedIds,['first-crossing']);assert.deepEqual(o.combat.restoredIds,['old-bridge']);
  assert.equal(o.return.samePoint,true);assert.equal(o.return.restoredBridge,true);
  assert.equal(o.reopen.sameProfile,true);assert.equal(o.reopen.progressEqual,true);
}
