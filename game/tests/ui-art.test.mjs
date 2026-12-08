import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pwaOptions} from '../pwa.config.mjs';
import {matchesGlob} from 'node:path';

test('approved production UI art has exact fingerprints, bounded derivatives and real offline coverage',()=>{
 const manifest=JSON.parse(readFileSync('public/ui/manifest.json'));
 assert.equal(manifest.schema,1);
 let bytes=0;
 for(const [path,entry]of Object.entries(manifest.assets)){
  const data=readFileSync('public/'+path),hash=createHash('sha256').update(data).digest('hex');
  assert.equal(hash,entry.sha256,path);assert.equal(data.length,entry.bytes,path);assert.ok(path.includes('-'+hash.slice(0,12)+'.'),path);
  assert.ok(pwaOptions.workbox.globPatterns.some(pattern=>matchesGlob(path,pattern)),'UI art absent from offline shell: '+path);
  assert.ok(!pwaOptions.workbox.globIgnores.some(pattern=>matchesGlob(path,pattern)));
  bytes+=data.length;
 }
 assert.ok(bytes<600000,'Production UI derivative budget exceeded');
 assert.deepEqual(readdirSync('public/ui').filter(name=>name!=='manifest.json').sort(),Object.keys(manifest.assets).map(path=>path.slice(3)).sort(),'unreviewed or missing production UI file');
 const svg=readFileSync('public/'+Object.keys(manifest.assets).find(path=>path.endsWith('.svg')),'utf8');
 assert.ok(!/<script|<foreignObject|data:image|https?:/i.test(svg.replace('http://www.w3.org/2000/svg','')),'SVG contains foreign content');
});
