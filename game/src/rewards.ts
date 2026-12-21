import {getDefinition,type Content,type EncounterDef} from './content.js';
export const RULE_VERSION=3;
export const thresholds=[0,40,100,180,280,400,540,700,880,1080] as const;
export const levelAt=(xp:number)=>thresholds.filter(t=>xp>=t).length;
export const rankCosts=[{supplies:5,skill:2},{supplies:9,skill:4}] as const;
export const gearCosts=[{supplies:4,craft:2},{supplies:7,craft:3},{supplies:11,craft:4},{supplies:16,craft:6}] as const;
export const forgeCosts={standard:{supplies:10,craft:4},special:{supplies:14,craft:6}} as const;
export type Price=Partial<Record<'supplies'|'skill'|'craft'|'teaching',number>>;
const rate=(supplies:number,xp:number,teaching:number,skill:number,craft:number,fragments=0)=>({resources:{supplies,teaching,skill,craft},xp,fragments});
export type Award=ReturnType<typeof rate>;
const first:Record<string,Award>={
 'first-crossing':rate(8,40,20,1,1),'first-workshop':rate(12,60,40,2,4),
 'q11-first-s1':rate(18,100,60,4,4,10),'q11-first-s2':rate(8,60,30,2,3),
 'q11-first-s3':rate(15,90,60,4,4,10),'q11-first-s4':rate(15,90,60,4,4,10),
 'q11-first-s5':rate(10,60,40,3,4),'q11-first-s6':rate(24,140,80,5,6),
 'q11-root-cache':rate(2,0,0,0,0)
};
const watch=rate(4,25,15,2,1,2),hunt=rate(5,35,20,1,2,3);
const event:Record<string,Award>={
 'watch-night':watch,'watch-forest':watch,'watch-smoke':watch,
 'hunt-woods':hunt,'hunt-river':hunt,'hunt-trail':rate(6,35,20,1,2,3)
};
export function firstAward(id:string){
 if(!Object.hasOwn(first,id))throw Error('Missing award '+id);
 return first[id]!;
}
export function awardQuote(e:EncounterDef,rewarded:readonly string[]){
 if(!e.activity)return rewarded.includes(e.rewardId)?null:firstAward(e.rewardId);
 if(!Object.hasOwn(event,e.id))throw Error('Unsupported event '+e.id);
 return event[e.id]!;
}
export function validateRates(c:Content){
 for(const id of Object.keys(first))getDefinition(c.rewards,id);
 for(const id of Object.keys(event))if(!getDefinition(c.encounters,id).activity)throw Error('Expected event');
 for(const e of c.encounters)if(e.id!=='watch')awardQuote(e,[]);
}
/** The v8 activities pack introduced first supplies at these three sites.
 * A later v8+ rewrite has no per-clear price history. Subtract the maximum
 * possible prior amount in that case, never infer spend from a balance. */
export function historicalAwards(c:Content,version:number):Content{
 if(version>=8)return c;
 const unpaid=['q11-first-s1','q11-first-s2','q11-first-s5'];
 return {...c,rewards:c.rewards.map(r=>unpaid.includes(r.id)?{...r,resources:{supplies:0}}:r)};
}
/** Current quote, prior v2 quote, or original unversioned reservation. */
export function cacheSupplies(c:Content,table:number|undefined){
 return table===RULE_VERSION?firstAward('q11-root-cache').resources.supplies:
  table===2?getDefinition(c.rewards,'q11-root-cache').resources.supplies!:1;
}
