// Split CI evidence only. Keep the original file bytes, paths and source identity.
// No aggregate transfer-size gate: resource/runtime budgets are separate.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, lstatSync, openSync, readSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const evidenceKinds = Object.freeze(['reports','screenshots','videos']);
export const retentionDays = 7;

export function safeRelativePath(path) {
  assert.ok(typeof path==='string' && path.length>0 && !/[\x00-\x1f\\:]/.test(path)
    && path.split('/').every(part=>part.length>0&&!part.startsWith('.')&&!['__proto__','constructor','prototype'].includes(part)),
    'Unsafe or hidden artifact path: '+path);
  return path;
}
export function evidenceKind(path) {
  safeRelativePath(path);
  if(/\.(?:png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(path))return 'screenshots';
  if(/\.(?:webm|mp4|mov|mkv|avi)$/i.test(path))return 'videos';
  // Keep logs, JSON and all other generated evidence in reports; never drop an
  // unknown extension merely because it was not classified as visual media.
  return 'reports';
}
export function hashFile(path) {
  const stat=lstatSync(path);
  assert.ok(stat.isFile()&&!stat.isSymbolicLink(),'Invalid artifact file '+path);
  const hash=createHash('sha256'), buffer=Buffer.allocUnsafe(1024*1024);
  const fd=openSync(path,'r');
  let bytes=0;
  try {
    let count;
    while((count=readSync(fd,buffer,0,buffer.length,null))>0){hash.update(buffer.subarray(0,count));bytes+=count;}
  } finally {closeSync(fd);}
  assert.equal(bytes,stat.size,'File changed while hashing '+path);
  return {bytes,sha256:hash.digest('hex')};
}
export function inventory(root) {
  const map={};
  function walk(rel) {
    const path=join(root,rel), stat=lstatSync(path);
    assert.ok(!stat.isSymbolicLink(),'Unexpected symlink '+path);
    if(rel)safeRelativePath(rel);
    if(stat.isDirectory())for(const name of readdirSync(path).sort())walk(rel?rel+'/'+name:name);
    else {assert.ok(stat.isFile()&&rel,'Unsupported artifact entry '+path);map[rel]=hashFile(path);}
  }
  walk('');return map;
}
export function inventoryDigest(files) {
  // Preserve the deterministic inventory digest used by the qualified A gate.
  return createHash('sha256').update(JSON.stringify(files)).digest('hex');
}
export function partitionEvidence(files) {
  const parts=Object.fromEntries(evidenceKinds.map(kind=>[kind,{}]));
  for(const [path,meta] of Object.entries(files)) {
    assert.ok(Number.isSafeInteger(meta.bytes)&&meta.bytes>=0,'Invalid file size '+path);
    assert.match(meta.sha256,/^[a-f0-9]{64}$/,'Invalid file hash '+path);
    parts[evidenceKind(path)][path]=meta;
  }
  return parts;
}
export function artifactName(identity,kind,shard) {
  assert.match(identity.runId,/^[0-9]+$/);
  assert.match(identity.runAttempt,/^[0-9]+$/);
  assert.ok(['build','verdict','route',...evidenceKinds].includes(kind),'Unknown package kind');
  if(evidenceKinds.includes(kind))assert.match(shard,/^[a-z][a-z0-9-]*$/);
  else assert.equal(shard,undefined);
  return 'game-'+identity.runId+'-'+identity.runAttempt+'-'+kind+(shard?'-'+shard:'');
}
export function verifyPackageSet(observed,expected) {
  assert.equal(new Set(expected).size,expected.length,'Duplicate expected artifact');
  assert.equal(new Set(observed).size,observed.length,'Duplicate observed artifact');
  assert.deepEqual([...observed].sort(),[...expected].sort(),'Missing or unexpected exact-attempt artifact');
}
export function verifyInventory(observed,expected,label) {
  assert.deepEqual(observed,expected,'Missing, unexpected or modified file in '+label);
}
export function describePackage(name,kind,shard,files) {
  const rawBytes=Object.values(files).reduce((sum,file)=>sum+file.bytes,0);
  assert.ok(Number.isSafeInteger(rawBytes)&&Object.keys(files).length>0,'Empty or invalid package '+name);
  return {name,kind,shard:shard??null,retentionDays,fileCount:Object.keys(files).length,
    rawBytes,inventorySha256:inventoryDigest(files),files};
}
export function makeManifest(identity,distDigest,packages) {
  verifyPackageSet(packages.map(p=>p.name),packages.map(p=>artifactName(identity,p.kind,p.shard??undefined)));
  assert.equal(packages.filter(p=>p.kind==='build').length,1,'Expected one canonical build');
  assert.match(distDigest,/^[a-f0-9]{64}$/);
  assert.equal(packages.find(p=>p.kind==='build').inventorySha256,distDigest,'Build digest mismatch');
  const rawBytes=packages.reduce((sum,p)=>sum+p.rawBytes,0);
  assert.ok(Number.isSafeInteger(rawBytes));
  return {schema:1,layout:'split-evidence',identity,distDigest,retentionDays,
    packages,packageCount:packages.length,rawBytes,
    storageObservation:'Raw payload bytes; compressed Actions storage and expiry are checked from actual run metadata. No combined review archive or global size gate.'};
}
