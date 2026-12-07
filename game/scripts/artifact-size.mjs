import assert from 'node:assert/strict';
import { existsSync, lstatSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { encodeWalkReviews } from './review-video.mjs';

await encodeWalkReviews();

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
// The 64 MiB dictionary also matches repeated bundles across the full payload.
execFileSync('tar', ['-I', 'xz -T2 -9e', '-cf', 'review.tar.xz', ...['dist', 'evidence'].filter(existsSync)]);
const packed = lstatSync('review.tar.xz').size;
console.log(JSON.stringify({rawPayloadBytes:bytes,packedPayloadBytes:packed,files,largest:inventory.sort((a,b)=>b.bytes-a.bytes).slice(0,20)}));
assert.ok(packed + 4096 <= 25000000, 'packed artifact payload exceeds 25 MB: ' + packed);
writeFileSync('evidence/artifact-size.json', JSON.stringify({
  rawPayloadBytes: bytes, packedPayloadBytes: packed, filesBeforeThisReport: files, maximumBytes: 25000000,
  archive: 'review.tar.xz', contents: ['dist/', 'evidence/'], encoding: 'lossless xz/tar',
}, null, 2) + '\n');
