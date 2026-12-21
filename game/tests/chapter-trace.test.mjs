import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_CONTENT,validateContent} from '../test-build/content.js';
import {grayboxContent} from '../test-build/graybox-content.js';
import {unifiedContent} from '../test-build/factory-content.js';
import {chapterArenas} from '../test-build/chapter-arenas.js';
import {chapterAdventure} from '../test-build/thicket.js';
import {withActivities,activityAt} from '../test-build/activities.js';
import {Q2_LEDGER,applyAction,initialSave,toProgressView,migrateSave,validateSave,attemptQuote} from '../test-build/progression.js';
import {captureBattle,restoreBattle} from '../test-build/battle-resume.js';
import {command,step} from '../test-build/core.js';
import {livingEvents,availableActivities} from '../test-build/activities.js';
import {approaches} from '../test-build/story.js';
import {rhythm} from '../test-build/rhythm.js';
import {arrivalPoints} from '../test-build/core.js';
const old=withActivities(chapterAdventure(chapterArenas(grayboxContent(unifiedContent(DEFAULT_CONTENT)))));
const c=rhythm(approaches(livingEvents(old)));
// Fixed input characterization of the shipped 0.1.15 simulation and checkpoint.
test('legacy expedition with active and reserve heroes preserves the complete tick stream',()=>{
 const e=c.encounters.find(x=>x.id==='q11-s1'), save=initialSave(c,Q2_LEDGER,1000);
 save.heroes.vanguard.level=3;
 save.items[save.equipment.vanguard].level=4;
 const started=applyAction(save,{type:'begin-encounter',checkpoint:{...save.checkpoint,point:{x:e.x,y:e.y},regionId:e.regionId},encounterId:e.id,sessionId:'trace',runId:'owner'},c,Q2_LEDGER).save;
 const view=toProgressView(started);
 const hash=createHash('sha256');
 let s=restoreBattle(c,view,started.session.attempt.resume);
 for(let i=0;i<1800&&s.phase==='arena';i++){
  const foe=s.enemies.find(a=>a.hp>0);
  const x=foe?foe.x-s.player.x:0,y=foe?foe.y-s.player.y:0,far=Math.hypot(x,y)>68;
  step(s,{x:far?x:0,y:far?y:0,ability1:true,ability2:true,ultimate:true});
  const snapshot=captureBattle(s);
  hash.update(JSON.stringify([snapshot,s.events,s.targetId]));
  if(i===90)s=restoreBattle(c,view,snapshot);
 }
 assert.equal(hash.digest('hex'),'e5e76b5e9dedbc1311f41a36d5043d9e9fad492f33a41bf94f6fb3ab51f87205');
});
