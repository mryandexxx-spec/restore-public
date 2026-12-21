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
  {core:['./world/internal/write.js']},{main:['../lab/start.js']},{a:['./b.js'],b:['./a.js']}])assert.throws(()=>verifyGraph(bad));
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
