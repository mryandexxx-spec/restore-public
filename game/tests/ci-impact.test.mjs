import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { previewImpact, reachable, sourceFamilies, shardOrder } from '../scripts/ci-impact-policy.mjs';
import { inspectFile, parseNameStatus, loadParser, scanSnapshot, validateSnapshotInventory } from '../scripts/ci-impact-graph.mjs';
import { shardNames } from '../scripts/ci-shards.mjs';
const node=(modules=[],assets=[],opaque=[],unresolved=[])=>({modules,assets,opaque,unresolved});
const graph=(nodes={},extra=[])=>({files:[...new Set([...Object.keys(nodes),...extra])],nodes,errors:[],
  unitRoots:Object.keys(nodes).filter(p=>p.endsWith('.test.mjs'))});
const plan=(paths,before,after=before)=>previewImpact(paths.map(path=>({path,status:'M'})),before,after);
test('B1 retains real shard inventory and mandatory foundation; no actual exclusions',()=>{
  assert.deepEqual(shardOrder,shardNames);assert.equal(Object.keys(sourceFamilies).length,73);
  const g=graph({'game/tests/graybox-smoke.mjs':node()}),p=plan(['game/tests/graybox-smoke.mjs'],g);
  assert.deepEqual(p.proposed,['foundation','map-forward','map-reverse']);
  assert.deepEqual(p.baseline,shardNames);assert.equal(p.reviewRequired,false);assert.equal(p.proposedExclusions.length,6);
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

test('real Git snapshot from game subdirectory uses root paths, complete nodes and exact entry edges',()=>{
  const root=mkdtempSync(join(tmpdir(),'restore-impact-git-'));
  const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'});
  const write=(path,data)=>{const file=join(root,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,data);};
  try{
    git(root,'init','-q');
    write('README.md','# Root sentinel\n');
    write('game/index.html','<script type="module" src="/src/main.ts"></script>');
    write('game/creatures.html','<script type="module" src="/src/creature-reference.ts"></script>');
    write('game/src/main.ts',"import {x} from './core.js'; export const value=x;");
    write('game/src/core.ts','export const x=1;');
    write('game/src/creature-reference.ts','export const creature=1;');
    write('game/tests/core.test.mjs',"import '../test-build/core.js';");
    git(root,'add','.');git(root,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','base');
    const base=git(root,'rev-parse','HEAD').trim(),cwd=join(root,'game'),parse=loadParser();
    const before=scanSnapshot(base,parse,cwd);
    assert.deepEqual(before,scanSnapshot(base,parse,root),'Root and nested working directory must agree');
    assert.ok(before.files.includes('README.md'));assert.ok(before.files.includes('game/src/core.ts'));
    assert.deepEqual(before.nodes['game/index.html'].modules,['game/src/main.ts']);
    assert.deepEqual(before.nodes['game/tests/core.test.mjs'].modules,['game/src/core.ts']);
    assert.deepEqual(validateSnapshotInventory(before,base,cwd),{files:7,nodes:6,units:1,unresolved:0});
    for(const alter of [
      x=>x.files=x.files.filter(p=>p.startsWith('game/')).map(p=>p.slice(5)),
      x=>x.nodes={},
      x=>delete x.nodes['game/src/core.ts'],
      x=>x.nodes['game/index.html'].modules=[],
      x=>x.nodes['game/src/main.ts'].unresolved=['import:./unknown.js'],
      x=>x.errors=[{path:'game/src/core.ts',reason:'parse error'}],
      x=>x.unitRoots=[],
      x=>x.tree='0'.repeat(40),
    ]){
      const invalid=structuredClone(before);alter(invalid);assert.throws(()=>validateSnapshotInventory(invalid,base,cwd));
    }
    git(root,'mv','game/src/core.ts','game/src/renamed.ts');
    write('game/src/main.ts',"import {x} from './renamed.js'; export const value=x;");
    write('game/tests/core.test.mjs',"import '../test-build/renamed.js';");
    git(root,'add','.');git(root,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','head');
    const head=git(root,'rev-parse','HEAD').trim(),after=scanSnapshot(head,parse,cwd);
    const changes=parseNameStatus(git(cwd,'diff','--no-relative','--name-status','--no-renames','-z',base,head,'--'));
    assert.ok(changes.some(x=>x.status==='D'&&x.path==='game/src/core.ts'));
    assert.ok(changes.some(x=>x.status==='A'&&x.path==='game/src/renamed.ts'));
    assert.deepEqual(after.nodes['game/src/main.ts'].modules,['game/src/renamed.ts']);
    assert.deepEqual(validateSnapshotInventory(after,head,cwd),{files:7,nodes:6,units:1,unresolved:0});
    const proposed=previewImpact(changes,before,after);
    assert.equal(proposed.reviewRequired,true);assert.deepEqual(proposed.proposed,shardNames);
  }finally{rmSync(root,{recursive:true,force:true});}
});
