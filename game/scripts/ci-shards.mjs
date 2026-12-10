// Public CI contract. No change to the runtime or to test assertions.
import assert from 'node:assert/strict';

export const shards = Object.freeze({
  foundation: { scripts: ['smoke.mjs'], reports: ['game-webkit-smoke.json'], browser: 'webkit' },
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
  return ['inputs','install',...(name==='foundation'?['typecheck','unit']:['compile']),'build','browser',...(name==='platform'?[]:['preview']),...spec.scripts,'clean'];
}
export function validateReceipts(receipts, identity) {
  assert.equal(receipts.length, shardNames.length, 'Incomplete or duplicate shard receipts');
  const seen = new Set();
  for (const receipt of receipts) {
    const name=receipt.shard, spec=shards[name];
    assert.ok(Object.hasOwn(shards,name), 'Unexpected shard '+name);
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
  assert.deepEqual([...seen].sort(),[...shardNames].sort());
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
// Shadow-only: this cannot exempt an actual CI check. Narrow ownership is explicit;
// runtime/shared/dynamic/renamed/unknown paths need a separate dependency audit.
export function previewImpact(changes) {
  const proposed = new Set(['foundation']), reasons=[], unknown=[];
  for(const path of [...new Set(changes)].sort()) {
    if(path==='game/README.md'||path.startsWith('game/docs/')) { reasons.push({path,reason:'documentation only'}); continue; }
    const matches=shardNames.filter(name=>shards[name].scripts.some(script=>path==='game/tests/'+script));
    // Entry scripts only. Even these are proposals pending independent dependency review.
    if(matches.length) { for(const name of matches) proposed.add(name); reasons.push({path,reason:'explicit test-entry owner',shards:matches}); continue; }
    if(path==='.github/workflows/game.yml'||path==='.github/workflows/lab-pages.yml'||/^game\/(?:scripts\/|package(?:-lock)?\.json$|(?:vite|pwa)\.config\.mjs$|tsconfig.*\.json$)/.test(path)) {
      for(const name of shardNames) proposed.add(name);
      reasons.push({path,reason:'shared infrastructure/build or gate policy'}); continue;
    }
    unknown.push(path);
  }
  if(unknown.length||!changes.length) for(const name of shardNames) proposed.add(name);
  return {schema:1,mode:'shadow-only-no-exclusions',reviewRequired:unknown.length>0||!changes.length,
    proposed:shardNames.filter(name=>proposed.has(name)),executed:[...shardNames],unknown,reasons,
    note:'No automatic exclusion is authorized. Review transitive, dynamic, shared asset and test-helper dependencies before enabling selective execution.'};
}
