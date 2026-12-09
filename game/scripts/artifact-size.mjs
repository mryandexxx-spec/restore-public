import assert from 'node:assert/strict';
import { existsSync, lstatSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { encodeWalkReviews, encodeCreatureReviews } from './review-video.mjs';

await encodeWalkReviews();
await encodeCreatureReviews();

let bytes = 0;
let files = 0;
const inventory = [];
function count(path) {
  if (!existsSync(path)) return;
  const stat = lstatSync(path);
  assert.ok(!stat.isSymbolicLink(), 'artifact symlinks are not allowed: ' + path);
  if (stat.isDirectory()) for (const entry of readdirSync(path)) count(join(path, entry));
  else if (stat.isFile()) { bytes += stat.size; files += 1; inventory.push({path,bytes:stat.size}); }
  else throw new Error('unsupported artifact entry: ' + path);
}
count('dist');
count('evidence');
assert.ok(files > 0 && files <= 500, 'unexpected artifact file count: ' + files);
// Package the complete source-bound runtime and review evidence with lossless xz before
// applying the transfer cap. Repeated diagnostic JSON compresses substantially.
// Every capture, frame, report and exact dist file is retained. The two background
// walk videos use documented review encoding; native provenance is in the report.
// Prefer fast lossless packing. Retry dense compression near the working
// target so a faster preset can never cause a release-budget failure.
const roots = ['dist','evidence'].filter(existsSync);
function pack(preset) {
  execFileSync('tar', ['-I', 'xz -T2 -' + preset, '-cf', 'review.tar.xz', ...roots]);
  return lstatSync('review.tar.xz').size;
}
let preset = '1';
let packed = pack(preset);
if (packed + 4096 > 20000000) {
  preset = '9e';
  packed = pack(preset);
}
console.log(JSON.stringify({rawPayloadBytes:bytes,packedPayloadBytes:packed,files,largest:inventory.sort((a,b)=>b.bytes-a.bytes).slice(0,20)}));
writeFileSync('evidence/artifact-size.json', JSON.stringify({
  rawPayloadBytes: bytes, packedPayloadBytes: packed, filesBeforeThisReport: files, maximumBytes: 25000000,
  workingTargetBytes: 20000000, withinWorkingTarget: packed + 4096 <= 20000000,
  archive: 'review.tar.xz', preset, contents: ['dist/', 'evidence/'], encoding: 'lossless xz/tar',
  largest: inventory.slice(0,20),
}, null, 2) + '\n');
if (packed + 4096 > 20000000) console.warn('Review package exceeds the 20 MB working budget; inspect the recorded inventory.');
if (packed + 4096 > 25000000) {
  // Keep the failure verdict; this fallback is explicitly incomplete evidence.
  let receiptBytes = 0;
  const receipts = inventory.filter(item => item.path.startsWith('evidence/') && /\.(json|log)$/.test(item.path))
    .sort((a,b) => a.bytes-b.bytes).filter(item => { if (receiptBytes + item.bytes > 4000000) return false; receiptBytes += item.bytes; return true; });
  writeFileSync('evidence/overflow-diagnostics.json', JSON.stringify({schema:1,incomplete:true,
    fullReviewFailed:true,fullReviewPackedBytes:packed,maximumBytes:25000000,
    includedReceipts:receipts.map(item=>item.path),omitted:'Exact dist, visual captures and any receipts beyond the 4 MB raw diagnostic budget.'},null,2)+'\n');
  execFileSync('tar', ['-I', 'xz -T2 -6', '-cf', 'diagnostics.tar.xz', 'evidence/overflow-diagnostics.json', 'evidence/artifact-size.json', ...receipts.map(item => item.path).filter(path => path !== 'evidence/artifact-size.json')]);
  assert.ok(lstatSync('diagnostics.tar.xz').size <= 25000000, 'diagnostic transfer also exceeds 25 MB');
}
assert.ok(packed + 4096 <= 25000000, 'packed artifact payload exceeds 25 MB: ' + packed);
