import assert from 'node:assert/strict';
import { existsSync, lstatSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

let bytes = 0;
let files = 0;
function count(path) {
  if (!existsSync(path)) return;
  const stat = lstatSync(path);
  assert.ok(!stat.isSymbolicLink(), 'artifact symlinks are not allowed: ' + path);
  if (stat.isDirectory()) for (const entry of readdirSync(path)) count(join(path, entry));
  else if (stat.isFile()) { bytes += stat.size; files += 1; }
  else throw new Error('unsupported artifact entry: ' + path);
}
count('dist');
count('evidence');
assert.ok(files > 0 && files <= 500, 'unexpected artifact file count: ' + files);
assert.ok(bytes + 4096 <= 25000000, 'artifact payload exceeds 25 MB: ' + bytes);
writeFileSync('evidence/artifact-size.json', JSON.stringify({
  payloadBytesBeforeThisReport: bytes, filesBeforeThisReport: files, maximumBytes: 25000000,
}, null, 2) + '\n');
