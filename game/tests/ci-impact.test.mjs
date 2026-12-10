import test from 'node:test';
import assert from 'node:assert/strict';
import { previewImpact, reachable, sourceFamilies, shardOrder } from '../scripts/ci-impact-policy.mjs';
import { inspectFile, parseNameStatus, loadParser } from '../scripts/ci-impact-graph.mjs';
import { shardNames } from '../scripts/ci-shards.mjs';
const node=(modules=[],assets=[],opaque=[],unresolved=[])=>({modules,assets,opaque,unresolved});
const graph=(nodes={},extra=[])=>({files:[...new Set([...Object.keys(nodes),...extra])],nodes,errors:[],
  unitRoots:Object.keys(nodes).filter(p=>p.endsWith('.test.mjs'))});
const plan=(paths,before,after=before)=>previewImpact(paths.map(path=>({path,status:'M'})),before,after);
test('B1 retains real shard inventory and mandatory foundation; no actual exclusions',()=>{
  assert.deepEqual(shardOrder,shardNames);assert.equal(Object.keys(sourceFamilies).length,73);
  const g=graph({'game/tests/graybox-smoke.mjs':node()}),p=plan(['game/tests/graybox-smoke.mjs'],g);
  assert.deepEqual(p.proposed,['foundation','map-forward','map-reverse']);
  assert.deepEqual(p.executed,shardNames);assert.equal(p.reviewRequired,false);assert.equal(p.proposedExclusions.length,5);
});
test('NUL diff retains add/delete endpoints and does not infer a rename exemption',()=>{
  assert.deepEqual(parseNameStatus('D\0game/src/a.ts\0A\0game/src/b.ts\0M\0game/public/world/file name.webp\0'),[
    {status:'D',path:'game/src/a.ts'},{status:'A',path:'game/src/b.ts'},{status:'M',path:'game/public/world/file name.webp'}]);
  assert.throws(()=>parseNameStatus('R100\0a\0b\0'));assert.throws(()=>parseNameStatus('M\0file'));
});
test('pinned parser resolves static, re-export, type and literal dynamic imports through TS emit paths',()=>{
  const files=new Set(['game/src/core.ts','game/src/clock.ts','game/src/renderer.ts','game/src/projection.ts','game/tests/helper.mjs','game/tests/entry.mjs']);
  const result=inspectFile('game/tests/entry.mjs',"import '../test-build/core.js'; export {x} from '../src/clock.js'; await import('./helper.mjs');",files,loadParser());
  assert.deepEqual(result.modules,['game/src/clock.ts','game/src/core.ts','game/tests/helper.mjs']);
  const typed=inspectFile('game/src/core.ts',"type T=import('./renderer.js').Foo; export type {X} from './projection.js';",files,loadParser());
  assert.deepEqual(typed.modules,['game/src/projection.ts','game/src/renderer.ts']);assert.equal(typed.unresolved.length,0);
});
test('parser records computed imports, glob and resource loaders; comments do not create imports',()=>{
  const files=new Set(['game/src/main.ts','game/public/actors/guardian.webp']);
  const result=inspectFile('game/src/main.ts',"// import './ghost.js'\nconst u='actors/guardian.webp'; await import(name); import.meta.glob('./*.ts'); fetch(base+u);",files,loadParser());
  assert.deepEqual(result.modules,[]);assert.deepEqual(result.assets,['game/public/actors/guardian.webp']);
  assert.ok(result.opaque.some(x=>x.startsWith('dynamic-import:')));assert.ok(result.opaque.some(x=>x.startsWith('glob:')));
  assert.ok(result.opaque.some(x=>x.startsWith('resource:fetch:')));
});
test('HTML and declared test-server fixture edges participate in transitive ownership',()=>{
  const files=new Set(['game/tests/feedback-review.mjs','game/tests/feedback-review.html','game/tests/feedback-review.ts','game/src/renderer.ts']);
  const route=inspectFile('game/tests/feedback-review.mjs','const route="feedback-review.html";',files);
  const html=inspectFile('game/tests/feedback-review.html','<script type="module" src="./feedback-review.ts"></script>',files);
  assert.deepEqual(route.modules,['game/tests/feedback-review.html']);assert.deepEqual(html.modules,['game/tests/feedback-review.ts']);
  const g=graph({'game/tests/factory-game-smoke.mjs':node(['game/tests/feedback-review.mjs']),
    'game/tests/feedback-review.mjs':route,'game/tests/feedback-review.html':html,
    'game/tests/feedback-review.ts':node(['game/src/renderer.ts']),'game/src/renderer.ts':node()});
  assert.ok(reachable(g,['game/tests/factory-game-smoke.mjs']).has('game/src/renderer.ts'));
  assert.deepEqual(plan(['game/tests/feedback-review.ts'],g).proposed,['foundation','factory']);
});
test('both old and new transitive helper consumers considered; deleted tests cannot skip',()=>{
  const h='game/tests/controlled-boot.mjs',a=graph({[h]:node(),'game/tests/resource-smoke.mjs':node([h]),'game/tests/factory-game-smoke.mjs':node(['game/tests/mixed-roster-smoke.mjs']),'game/tests/mixed-roster-smoke.mjs':node([h])});
  const b=graph({[h]:node(),'game/tests/direct-combat-smoke.mjs':node([h]),'game/tests/resource-smoke.mjs':node(),'game/tests/factory-game-smoke.mjs':node(['game/tests/mixed-roster-smoke.mjs']),'game/tests/mixed-roster-smoke.mjs':node([h])});
  assert.deepEqual(plan([h],a,b).proposed,['foundation','resource-ui','direct','factory']);
  const deleted=previewImpact([{path:h,status:'D'}],a,graph({}));
  assert.equal(deleted.reviewRequired,true);assert.deepEqual(deleted.proposed,shardNames);
});
test('shared simulation, persistence, PWA, lock and selector changes cannot narrow gate',()=>{
  const paths=['game/src/core.ts','game/src/persistence.ts','game/src/pwa.ts','game/package-lock.json','.github/workflows/game.yml'];
  const g=graph(Object.fromEntries(paths.map(p=>[p,node()])));
  for(const path of paths)assert.deepEqual(plan([path],g).proposed,shardNames);
  assert.equal(plan(['.github/workflows/game.yml'],g).reviewRequired,true);
});
test('reference-only proposal broadens when ordinary game becomes a consumer',()=>{
  const p='game/src/creature-reference.css',g=graph({[p]:node(),'game/creatures.html':node([p]),'game/index.html':node()});
  assert.deepEqual(plan([p],g).proposed,['foundation','creature','platform']);
  const changed=graph({[p]:node(),'game/creatures.html':node([p]),'game/index.html':node([p])});
  const wide=plan([p],g,changed);assert.equal(wide.reviewRequired,true);assert.deepEqual(wide.proposed,shardNames);
});
test('new source, unresolved import, parser errors and changed dynamic edges require review',()=>{
  const p='game/src/main.ts',a=graph({[p]:node()}),b=graph({[p]:node([],[],['dynamic-import:changed'])});
  assert.equal(plan([p],a,b).reviewRequired,true);
  const c=graph({[p]:node([],[],[],['import:./unknown.js'])});
  assert.equal(plan([p],a,c).reviewRequired,true);
  c.errors=[{path:p,reason:'parse error'}];assert.deepEqual(plan([p],a,c).proposed,shardNames);
  const unknown='game/src/new-hero.ts',d=graph({[p]:node(),[unknown]:node()});
  assert.equal(previewImpact([{path:unknown,status:'A'}],a,d).reviewRequired,true);
  assert.equal(previewImpact([{path:'qualify/src/new.ts',status:'A'}],a,graph({[p]:node()},['qualify/src/new.ts'])).reviewRequired,true);
});
test('catalog declarations cover new fingerprinted assets; orphan/unknown files hold',()=>{
  const file='game/public/actors/factory-new-0123456789abcdef.webp',catalog='game/src/factory-catalog.ts';
  const a=graph({[catalog]:node()}),b=graph({[catalog]:node([],[file])},[file]);
  const p=previewImpact([{path:catalog,status:'M'},{path:file,status:'A'}],a,b);
  assert.equal(p.reviewRequired,false);assert.deepEqual(p.proposed,shardNames);
  assert.equal(previewImpact([{path:file,status:'A'}],a,graph({[catalog]:node()},[file])).reviewRequired,true);
  const map='game/public/maps/world.svg',m=graph({},[map]);
  assert.deepEqual(plan([map],m).proposed,['foundation','resource-ui','map-forward','map-reverse','platform']);
});
