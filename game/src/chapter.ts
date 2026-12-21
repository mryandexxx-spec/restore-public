import {getDefinition, validateContent, type Content, type EncounterDef} from './content.js';
import {chapterAdventure} from './thicket.js';
import {chapterArenas} from './chapter-arenas.js';
import {livingEvents,withActivities} from './activities.js';
import {rhythm} from './rhythm.js';
import {approaches} from './story.js';

/** Only the ordinary profile enters this composition. */
export function chapter(base:Content){
 const c=rhythm(approaches(livingEvents(withActivities(chapterAdventure(chapterArenas(base))))));
 validateChapter(c);
 return c;
}
export function activityMode(e:EncounterDef,practice=false){
 if(practice)return 'practice';
 if(e.activity)return 'event';
 return e.tacticalRules?'story':'prologue';
}
export function siteFor(c:Content,e:EncounterDef){
 const site=e.activity?getDefinition(c.encounters,e.activity.site):e;
 if(site.activity||site.regionId!==e.regionId||site.restorationId!==e.restorationId||site.rewardId!==e.rewardId)
   throw Error('Mismatched activity site');
 return site;
}
export function validateChapter(c:Content){
 validateContent(c);
 const remaining=new Set(c.encounters.filter(e=>!e.activity));
 const reached=new Set<string>();
 for(const e of c.encounters){
  siteFor(c,e);
  if(e.edition!==undefined&&e.edition!==3||e.tacticalRules!==undefined&&e.tacticalRules!=='reference-v1')
   throw Error('Unsupported encounter revision');
 }
 while(remaining.size){
  const before=remaining.size;
  for(const e of remaining)if(e.requiredRestoredIds?.every(id=>reached.has(id))??true){
   reached.add(e.restorationId);remaining.delete(e);
  }
  if(before===remaining.size)throw Error('Unreachable chapter prerequisite');
 }
}
