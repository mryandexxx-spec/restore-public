import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readGraph,verifyGraph} from '../scripts/architecture.mjs';
import {chapter,validateChapter,activityMode} from '../test-build/chapter.js';
import {validateRates,awardQuote} from '../test-build/rewards.js';
import {DEFAULT_CONTENT} from '../test-build/content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
const c=chapter(grayboxContent(unifiedContent(DEFAULT_CONTENT)));
test('production dependencies and forbidden dynamic boundaries',()=>{
 const graph=readGraph();
 assert.ok(graph.core.includes('./stats.js'));
 verifyGraph(graph);
 for(const bad of [{core:['phaser']},{core:['./a.js'],a:['idb']},{practice:['./persistence.js'],persistence:[]},
  {practice:['./growth.js'],growth:[]},{core:['./world/internal/write.js']},{main:['../lab/start.js']},{a:['./b.js'],b:['./a.js']}])assert.throws(()=>verifyGraph(bad));
});
test('chapter assembly supports new sites, heroes and weapons with existing mechanics',()=>{
 validateRates(c);
 assert.equal(awardQuote(c.encounters[0],['first-crossing']),null);
 assert.equal(activityMode(c.encounters[0],true),'practice');
 const extra=structuredClone(c);
 extra.heroes.push({...extra.heroes[0],id:'sample'});
 extra.weapons.push({...extra.weapons[0],id:'sample-blade'});
 extra.regions.push({...extra.regions[0],id:'elsewhere',gates:[]});
 extra.restorations.push({...extra.restorations[0],id:'ford',regionId:'elsewhere'});
 extra.rewards.push({...extra.rewards[0],id:'gift'});
 extra.encounters.push({...extra.encounters[0],id:'pass',regionId:'elsewhere',restorationId:'ford',rewardId:'gift'});
 validateChapter(extra);
 for(const alter of [
  x=>x.heroes.push(x.heroes[0]),x=>x.encounters[0].rewardId='missing',
  x=>x.encounters[0].edition=5,x=>x.encounters[0].requiredRestoredIds=['old-bridge'],
  x=>x.encounters.at(-1).activity.site='crossing'
 ]){const x=structuredClone(c);alter(x);assert.throws(()=>validateChapter(x))}
});

import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('isolated TypeScript and entry fixtures have explicit process outcomes',t=>{
 const dir=mkdtempSync(join(tmpdir(),'chapter-boundary-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const put=(file,text)=>writeFileSync(join(dir,file),text);
 mkdirSync(join(dir,'src'));
 put('tsconfig.json',JSON.stringify({include:['src/**/*.ts']}));
 const entry=id=>'<script type="module" src="/src/'+id+'.ts"></script>';
 put('creatures.html',entry('creature-reference'));
 const check=(name,sources,message,html=entry('main'))=>{
  put('index.html',html);
  for(const id of ['core','stats','main','persistence','practice','practice-ui','growth','progression','creature-reference'])
   put('src/'+id+'.ts',sources[id]??'export {};');
  const code='import {readGraph,verifyGraph,checkEntries} from '+JSON.stringify(new URL('../scripts/architecture.mjs',import.meta.url).href)+';checkEntries(process.argv[1]);verifyGraph(readGraph(process.argv[1]))';
  const p=spawnSync(process.execPath,['--input-type=module','-e',code,dir],{encoding:'utf8'});
  console.log(name,'exit',p.status);
  assert.equal(p.status,message?1:0,p.stderr);
  if(message)assert.match(p.stderr,message);
 };
 check('data and projection',{main:"import './persistence.js'",core:"import './stats.js'",practice:"import {toProgressView} from './progression.js'"});
 check('transitive storage',{core:"import './stats.js'",stats:"export * from './persistence.js'"},/Boundary stats/);
 check('cycle',{core:"import './stats.js'",stats:"import './core.js'"},/Cycle core/);
 check('opaque dynamic',{core:'import(name)'},/Unresolved import core/);
 check('reference entry',{main:"import('./creature-reference.js')"},/Boundary main/);
 check('training write',{practice:"import {applyAction as preview} from './progression.js'"},/Practice requires/);
 check('training UI action',{'practice-ui':"import {applyAction} from './progression.js'"},/Practice requires/);
 check('training UI write',{'practice-ui':"import {grantVictory} from './growth.js'"},/Practice requires/);
 check('training re-export',{practice:"export * from './growth.js'"},/Practice requires/);
 check('training dynamic',{'practice-ui':"import('./growth.js')"},/Unresolved import/);
 check('storage global',{core:"indexedDB.open('other')"},/Platform global/);
 check('bypassed composition',{},/Entry index/,entry('core'));
 check('side entry',{},/Entry index/,entry('main')+entry('practice'));
});
