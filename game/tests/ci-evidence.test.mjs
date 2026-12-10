import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { artifactName, describePackage, evidenceKind, hashFile, inventory, inventoryDigest, makeManifest, partitionEvidence, safeRelativePath, verifyInventory, verifyPackageSet } from '../scripts/ci-evidence.mjs';

const id={sourceSha:'a'.repeat(40),sourceTree:'b'.repeat(40),baseSha:'c'.repeat(40),baseTree:'d'.repeat(40),runId:'1234',runAttempt:'2'};
const item=(bytes=7,letter='a')=>({bytes,sha256:letter.repeat(64)});
test('split every file exactly once; native media and unknown evidence are preserved',()=>{
  const input={'ci-shard.json':item(),'nested/report.json':item(),'preview.log':item(0),'still.PNG':item(),'frames/frame.jpg':item(),'motion.webm':item(),'sample.mp4':item(),'trace.zip':item()};
  const groups=partitionEvidence(input);
  assert.deepEqual(Object.keys(groups.reports),['ci-shard.json','nested/report.json','preview.log','trace.zip']);
  assert.deepEqual(Object.keys(groups.screenshots),['still.PNG','frames/frame.jpg']);
  assert.deepEqual(Object.keys(groups.videos),['motion.webm','sample.mp4']);
  assert.deepEqual(Object.assign({},...Object.values(groups)),input);
});
test('artifact naming and set verification reject stale, missing, duplicate and extra packages',()=>{
  const expected=[artifactName(id,'build'),artifactName(id,'reports','foundation'),artifactName(id,'videos','foundation')];
  verifyPackageSet([...expected].reverse(),expected);
  for(const altered of [expected.slice(1),[...expected,expected[1]],[...expected,'unrelated'],expected.map(x=>x.replace('-2-','-1-'))])assert.throws(()=>verifyPackageSet(altered,expected));
  assert.throws(()=>artifactName(id,'screenshots','../world'));
  assert.throws(()=>artifactName(id,'build','foundation'));
});
test('full byte/hash inventory rejects lost, extra, empty or modified content',()=>{
  const expected={'shot.jpg':item(10),'report.json':item(11,'b')};
  verifyInventory(structuredClone(expected),expected,'fixture');
  for(const wrong of [{'shot.jpg':item(10)},{...expected,'extra.txt':item()},{...expected,'shot.jpg':item(0)},{...expected,'shot.jpg':item(10,'c')}])assert.throws(()=>verifyInventory(wrong,expected,'fixture'));
});
test('large separate build and media are observations, not the old combined 25MB gate',()=>{
  const build={'build-info.json':item(),'assets/large.webp':item(38000000)};
  const packages=[
    describePackage(artifactName(id,'build'),'build',undefined,build),
    describePackage(artifactName(id,'reports','foundation'),'reports','foundation',{'ci-shard.json':item()}),
    describePackage(artifactName(id,'screenshots','foundation'),'screenshots','foundation',{'view.png':item(24000000)}),
    describePackage(artifactName(id,'videos','foundation'),'videos','foundation',{'motion.webm':item(16000000)}),
  ];
  const manifest=makeManifest(id,inventoryDigest(build),packages);
  assert.equal(manifest.packageCount,4);assert.ok(manifest.rawBytes>78000000);
  assert.equal(manifest.layout,'split-evidence');
  assert.throws(()=>makeManifest(id,'f'.repeat(64),packages));
  assert.throws(()=>makeManifest(id,inventoryDigest(build),packages.slice(1)));
  assert.throws(()=>makeManifest(id,inventoryDigest(build),[...packages,packages[0]]));
});
test('reject hidden, escaping and nonportable artifact paths without dropping arbitrary safe reports',()=>{
  for(const path of ['../secret','/absolute','nested/../escape','nested//report','nested/.env','a\\b','foo:bar','__proto__','a/constructor','a/\u0000'])assert.throws(()=>safeRelativePath(path));
  assert.equal(evidenceKind('nested/custom.data'),'reports');
  assert.throws(()=>partitionEvidence({'report.json':item(-1)}));
  assert.throws(()=>partitionEvidence({'report.json':{bytes:7,sha256:'bad'}}));
});
test('real temporary inventories keep bytes and paths; mutation or symlinks are rejected',()=>{
  const dir=mkdtempSync(join(tmpdir(),'restore-split-evidence-'));
  try {
    mkdirSync(join(dir,'nested'));writeFileSync(join(dir,'nested','report.json'),'{"pass":true}');
    writeFileSync(join(dir,'shot.jpg'),Buffer.from([1,2,3,4]));
    const before=inventory(dir);
    assert.deepEqual(before['shot.jpg'],hashFile(join(dir,'shot.jpg')));
    assert.equal(before['shot.jpg'].bytes,4);
    verifyInventory(inventory(dir),before,'real fixture');
    writeFileSync(join(dir,'shot.jpg'),Buffer.from([1,2,3,5]));
    assert.throws(()=>verifyInventory(inventory(dir),before,'changed bytes'));
    symlinkSync(join(dir,'shot.jpg'),join(dir,'link.jpg'));
    assert.throws(()=>inventory(dir));
  } finally {rmSync(dir,{recursive:true,force:true});}
});
