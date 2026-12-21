import {spawnHp} from './rhythm.js';
import * as rules from './stats.js';
import {THICKET,SEAL,SOURCE,echo,pulse} from './thicket.js';
import {LAIR,roleOf} from './gorynych.js';
import {ECHO_DELAY} from './elite.js';
import {LIFE_BUDGET,moves,patterns} from './bestiary.js';
import type {Content,ProgressView,Vec2} from './content.js';
import {canApproachEncounter,canStand,getDefinition} from './content.js';
import {getMap} from './graybox-layout.js';
import {createState,command,getZone,FIXED_DT,CHARM_RADIUS,type Actor,type GameState,type Result,type Enemy} from './core.js';
export const BATTLE_RESUME_VERSION=1;
type Outcome=Result['kind'];
/** Only gameplay data; content, inventory, entitlement, effects, aim and input are not persisted here. */
export interface BattleResume {
 edition?:3; arenaId?:string; waveArrival?:GameState['waveArrival'];
 version:1; encounterId:string; tick:number; outcome:Outcome|null;
 player:GameState['player']; enemies:GameState['enemies']; activeHeroId:string; selectedWeaponId:string;
 heroHp:GameState['heroHp']; heroCombat:GameState['heroCombat']; waveIndex:number|null; visitedPlaces:string[];
 targetId:string|null; pendingHits:GameState['pendingHits']; projectiles:GameState['projectiles']; projectileSerial:number; attackSerial:number;
 dodgeCharges:number; dodgeRechargeRemaining:number; dodgeRemaining:number; dodgeDirection:Vec2; invulnerableFor:number; swapCooldown:number;
 tactics:NonNullable<GameState['tactics']>;
}
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error('Battle checkpoint: '+message);};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const num=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const int=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number=>num(n,min,max)&&Number.isSafeInteger(n);
const vec=(v:unknown):v is Vec2=>rec(v)&&num(v.x,-1e7,1e7)&&num(v.y,-1e7,1e7);
const dir=(v:unknown):boolean=>vec(v)&&Math.hypot(v.x,v.y)<=1.00001;
const tags=['heavy','mark','precision','snare','knockback','vortex'];
function safeJson(v:unknown,depth=0):boolean{
 if(depth>16)return false;
 if(v===null||typeof v==='boolean'||typeof v==='string'&&v.length<1024)return true;
 if(typeof v==='number')return Number.isFinite(v);
 if(Array.isArray(v))return v.length<=256&&v.every(x=>safeJson(x,depth+1));
 return rec(v)&&Object.keys(v).length<=256&&Object.values(v).every(x=>safeJson(x,depth+1));
}
function actor(a:Actor,zone:ReturnType<typeof getZone>){
 assert(rec(a)&&vec(a)&&num(a.radius,1,512)&&num(a.maxHp,1)&&num(a.hp,0,a.maxHp)&&dir(a.facing)&&['idle','walk','attack','skill','dodge','hit','dead'].includes(a.pose)&&num(a.poseTime)&&num(a.poseRemaining,0,1000),'actor fields');
 assert(canStand(a,a.radius,zone.walls,zone.bounds),'actor outside walkable geometry');
 if(a.action)assert((['bow','cast'].includes(a.action.clip)||a.action.clip==='sword'&&a.heroId==='dobrynya')&&num(a.action.windup,.001,10)&&num(a.action.cycle,a.action.windup+.001,10)&&num(a.action.duration,0,30)&&dir(a.action.direction),'gesture');
}
function projectileSpec(v:unknown){
 assert(rec(v)&&['arrow','ice','fire'].includes(String(v.visual))&&num(v.speed,1,10000)&&num(v.radius,1,100),'projectile spec');
}
export function captureBattle(s:GameState):BattleResume{
 if(s.practice)throw Error('Practice is not an ordinary proof');
 if(!s.tactics||!s.encounterId||!['arena','result'].includes(s.phase))throw Error('No resumable battle');
 const result:BattleResume={
  edition:getDefinition(s.content.encounters,s.encounterId).edition,
  arenaId:getDefinition(s.content.encounters,s.encounterId).arenaId,waveArrival:s.waveArrival,
  version:1,encounterId:s.encounterId,tick:s.tick,outcome:s.phase==='result'?s.result!.kind:null,
  player:s.player,enemies:s.enemies,activeHeroId:s.activeHeroId,selectedWeaponId:s.selectedWeaponId,heroHp:s.heroHp,heroCombat:s.heroCombat,
  waveIndex:s.waveIndex??null,visitedPlaces:s.visitedPlaces??[],targetId:s.targetId,pendingHits:s.pendingHits,projectiles:s.projectiles,
  projectileSerial:s.projectileSerial,attackSerial:s.attackSerial,dodgeCharges:s.dodgeCharges,dodgeRechargeRemaining:s.dodgeRechargeRemaining,
  dodgeRemaining:s.dodgeRemaining,dodgeDirection:s.dodgeDirection,invulnerableFor:s.invulnerableFor,swapCooldown:s.swapCooldown,tactics:s.tactics
 };
 // Undefined optional fields are not canonical JSON. The durable copy never keeps object aliases.
 return JSON.parse(JSON.stringify(result)) as BattleResume;
}
export function initialBattle(content:Content,progress:ProgressView,encounterId:string):BattleResume{
 const s=createState(content,progress);
 if(!command(s,{type:'scout',id:encounterId})||!command(s,{type:'enter'})||!s.tactics)throw Error('Encounter is not resumable');
 return captureBattle(s);
}
/** Validate against committed content and squad, not caller-supplied reward or ownership data. */
export function restoreBattle(content:Content,progress:ProgressView,raw:unknown,expectedOutcome:Outcome|null=null):GameState{
 assert(rec(raw)&&safeJson(raw)&&JSON.stringify(raw).length<=131072,'bounded finite JSON');
 const b=raw as unknown as BattleResume;
 assert(b.version===BATTLE_RESUME_VERSION&&typeof b.encounterId==='string'&&int(b.tick)&&b.outcome===expectedOutcome,'version, tick or outcome');
 const current=content,live=getDefinition(content.encounters,b.encounterId);
 const stage=b.edition===undefined&&live.priorRules?live.priorRules:live;
 assert(stage.edition===b.edition,'encounter edition');
 if(stage!==live)content={...content,encounters:content.encounters.map(e=>e===live?stage:e)};
 // Pre-layout saves have no arena key. Keep their entire encounter for this attempt only.
 if(!stage.edition&&stage.previous&&(b.arenaId===undefined||b.arenaId===stage.previous.arenaId)){
   content={...content,encounters:content.encounters.map(e=>e===stage?stage.previous!:e)};
 }
 // Previously reserved trips can return to their old clearing. New entries
 // always use current geometry in begin-encounter and initialBattle.
 if(!stage.edition&&stage.oldEntry&&!canApproachEncounter(progress.point,stage)){
   content={...content,encounters:content.encounters.map(e=>e===stage?{...stage,...stage.oldEntry}:e)};
 }
 const s=createState(content,progress),encounter=getDefinition(content.encounters,b.encounterId);
 if(content!==current)s.currentContent=current;
 assert(b.arenaId===undefined||b.arenaId===encounter.arenaId,'arena identity');
 assert(command(s,{type:'scout',id:b.encounterId})&&command(s,{type:'enter'})&&!!s.tactics,'entry mismatch');
 const waves=encounter.waveSpawnIds;
 assert(waves?int(b.waveIndex,0,waves.length-1):b.waveIndex===null,'wave index');
 const map=getMap(encounter.arenaId);
 assert(Array.isArray(b.visitedPlaces)&&new Set(b.visitedPlaces).size===b.visitedPlaces.length&&b.visitedPlaces.every(id=>map?.places.some(p=>p.id===id)),'visited places');
 if(map)s.visitedPlaces=[...b.visitedPlaces];else delete s.visitedPlaces;
 const zone=getZone(s),squad=progress.squad;
 assert(squad.includes(b.activeHeroId)&&rec(b.heroHp)&&rec(b.heroCombat)&&Object.keys(b.heroHp).length===squad.length&&Object.keys(b.heroCombat).length===squad.length,'squad state');
 for(const id of squad){
  assert(num(b.heroHp[id],0,s.heroHp[id]!), 'hero HP');
  const h=b.heroCombat[id]!;
  assert(rec(h)&&rec(h.cooldowns)&&['auto','ability1','ability2'].every(k=>num(h.cooldowns[k as keyof typeof h.cooldowns],0,3600))&&num(h.ultimate,0,content.combat.ultimateMax),'hero combat');
  if(h.wardBudget!==undefined)assert(id==='vasilisa'&&num(h.wardBudget,0,content.combat.ultimateGainPerHit),'ward budget');
  if(h.parryUntil!==undefined)assert(id==='dobrynya'&&id===b.activeHeroId&&int(h.parryUntil,0,b.tick+rules.parryTicks(progress,id)),'parry');
  if(h.boostUntil!==undefined)assert(['dobrynya','vasilisa'].includes(id)&&int(h.boostUntil,0,b.tick+rules.boostTicks(progress,id)),'personal boost');
  if(h.feastUntil!==undefined)assert(squad.includes('vasilisa')&&int(h.feastUntil,0,b.tick+rules.feastTicks(progress,'vasilisa')),'feast');
  if(h.shield?.source!==undefined)assert(h.shield.source==='vasilisa'&&squad.includes('vasilisa')&&b.heroCombat.vasilisa?.wardBudget!==undefined&&num(h.shield.hp,0,rules.shieldStats(progress,h.shield.source,true).hp)&&int(h.shield.until,0,b.tick+rules.shieldStats(progress,h.shield.source,true).ticks)&&h.shield.chargeLeft===0,'ward');
  else if(h.shield)assert(id==='vanguard'&&num(h.shield.hp,0,rules.shieldStats(progress,id,false).hp)&&int(h.shield.until,0,b.tick+rules.shieldStats(progress,id,false).ticks)&&num(h.shield.chargeLeft,0,content.combat.ultimateGainPerHit),'personal shield');
  if(h.wideUntil!==undefined)assert(id==='vanguard'&&rules.mastery(progress,id,'ability2')&&int(h.wideUntil,0,b.tick+240),'shield response');
  if(h.shield?.triggered!==undefined)assert(h.shield.triggered===true&&rules.mastery(progress,h.shield.source??id,h.shield.source?'ability1':'ability2'),'consumed shield response');
  if(h.focusUntil!==undefined)assert(id==='ivan'&&int(h.focusUntil,0,b.tick+240),'focus');
 }
 const weapon=progress.items[progress.equipment[b.activeHeroId]!]!.definitionId;
 actor(b.player,zone);
 assert(b.player.id==='player'&&b.player.radius===18&&b.player.heroId===b.activeHeroId&&b.player.weaponId===weapon&&b.selectedWeaponId===weapon&&b.player.maxHp===s.heroHp[b.activeHeroId]&&b.player.hp===b.heroHp[b.activeHeroId],'active hero identity');
 assert(expectedOutcome==='defeat'?squad.every(id=>b.heroHp[id]===0):b.player.hp>0,'living squad');
 const spawnIds=waves?waves.slice(0,b.waveIndex!+1).flat():encounter.enemySpawns.map(e=>e.id);
 assert(Array.isArray(b.enemies)&&b.enemies.length===spawnIds.length&&new Set(b.enemies.map(e=>e.id)).size===spawnIds.length,'enemy roster');
 for(const spawnId of spawnIds){
  const e=b.enemies.find(e=>e.id==='enemy:'+encounter.id+':'+spawnId) as Enemy;
  const spawn=encounter.enemySpawns.find(p=>p.id===spawnId)!,def=getDefinition(content.enemies,spawn.enemyId);
  actor(e,zone);
  // v0.1.8 attempts keep their acknowledged wolf body/HP/damage. A tuning update
  // is not checkpoint corruption and must never trigger a technical-fault refund.
  // Accept the exact old tuple only; mixed or otherwise edited stats still fail.
  const legacyWolf=!encounter.edition&&def.id==='volkolak'&&def.art==='wolf'&&e.radius===34&&e.maxHp===144&&e.damage===16;
  const currentStats=e.radius===def.radius&&e.maxHp===spawnHp(def.maxHp,!!progress.growth,encounter.id,spawnId)&&e.damage===def.damage;
  assert(e.definitionId===def.id&&e.kind===def.kind&&e.art===def.art&&(currentStats||legacyWolf)&&e.color===def.color&&num(e.attackCooldown,0,3600),'enemy identity');
  if(def.art==='bestiary'){
   const cycle=e.cycle;
   const pair=moves[def.id]!;
   assert(!!cycle&&pair.includes(cycle.next)&&int(cycle.healingLeft,0,def.id==='upyr'?LIFE_BUDGET:0)
     &&(!cycle.recovery||pair.includes(cycle.recovery)),'enemy cycle');
   assert(pair.length===3?Array.isArray(cycle?.memory)&&cycle.memory.length<=3&&
     cycle.memory.every(v=>v==='near'||v==='far'||v==='early'&&def.id==='solovey'):cycle?.memory===undefined,'encounter memory');
   if(e.telegraph){
     const w=e.telegraph,p=patterns[cycle!.next];
     assert((w.second===undefined||w.second===true&&w.move==='echo')&&
       (w.early===undefined||w.early===true&&def.id==='solovey'),'pulse identity');
     if(cycle?.memory){
       assert(w.issuedTick!==undefined&&b.tick-w.issuedTick===Math.round((w.duration-w.remaining)*60)+(w.second?Math.round(patterns.echo.seconds*60):0),'elite timing');
       if(w.second)assert(cycle.memory.filter(v=>v==='early').length>=2,'unannounced echo');
       if(w.start)assert(w.start.x===e.x&&w.start.y===e.y,'elite pivot');
       if(w.move==='cry')assert(w.x===e.x&&w.y===e.y,'burst pivot');
       if(w.move==='blight')assert(Math.hypot(w.x-e.x,w.y-e.y)<=p.range+.001,'field range');
     }
     assert(e.telegraph.move===cycle!.next&&e.telegraph.radius===p.radius&&e.telegraph.duration===(w.second?ECHO_DELAY:p.seconds)&&
       (p.kind==='shot'||p.kind==='band'||p.kind==='wave'||w.move==='axe'||w.move==='sweep'?vec(w.start)&&Math.hypot(w.x-w.start.x,w.y-w.start.y)<=p.range+.001:e.telegraph.start===undefined),'enemy intent');
   }
  }else if(def.art==='dragon'){
    assert(encounter.arenaId===LAIR&&!e.cycle&&e.x===spawn.x&&e.y===spawn.y,'head mount');
    const w=e.telegraph;
    if(w){
      const move=roleOf(e),p=patterns[move];
      assert(w.move===move&&w.radius===p.radius&&w.duration===p.seconds&&
        (move==='lunge'?w.start===undefined:w.start?.x===e.x&&w.start?.y===e.y)&&
        Math.hypot(w.x-e.x,w.y-e.y)<=p.range+.001,'head intent');
    }
  }else assert(!e.cycle&&!e.telegraph?.move&&!e.telegraph?.start,'unexpected enemy cycle');
  if(encounter.arenaId===THICKET&&e.kind==='mob'){
    const w=e.watch;
    assert(!!w&&['guard','chase','search','return'].includes(w.mode)&&vec(w.last)&&
      canStand(w.last,1,zone.walls,zone.bounds)&&int(w.until,0,b.tick+90),'territorial memory');
  }else assert(!e.watch,'unexpected territorial memory');
  if(e.definitionId===SOURCE){
    const pattern=e.echoPending?echo:pulse,w=e.telegraph;
    assert(e.echoPending===undefined||typeof e.echoPending==='boolean','pulse identity');
    assert(!e.echoPending||b.enemies.some(a=>a.definitionId===SEAL&&a.hp>0),'echo without seal');
    if(w)assert(w.duration===pattern.duration&&w.radius===pattern.radius&&
      Math.hypot(w.x-e.x,w.y-e.y)<=490&&w.issuedTick!==undefined&&
      b.tick-w.issuedTick===Math.round((w.duration-w.remaining)*60),'source warning');
  }else assert(e.echoPending===undefined,'unexpected echo');
  if(e.kind==='object')assert(e.x===spawn.x&&e.y===spawn.y&&(e.definitionId===SOURCE||e.telegraph===null),'static target');
  if(e.telegraph)assert(e.hp>0&&vec(e.telegraph)&&num(e.telegraph.radius,1,512)&&num(e.telegraph.duration,0,10)&&num(e.telegraph.remaining,0,e.telegraph.duration)&&int(e.telegraph.issuedTick,0,b.tick),'warning');
  if(e.status)assert(['markUntil','slowUntil','slowLockUntil','exposeUntil','stunUntil','controlLockUntil'].every(k=>int(e.status![k as keyof typeof e.status],0,b.tick+600)),'status timers');
 }
 const dead=(ids:string[])=>ids.every(id=>b.enemies.some(e=>e.id==='enemy:'+encounter.id+':'+id&&e.hp===0));
 if(waves)assert(waves.slice(0,b.waveIndex!).every(dead),'earlier wave is not cleared');
 const isFinal=!waves||b.waveIndex===waves.length-1;
 if(b.waveArrival!==undefined){
   const a=b.waveArrival;
   const next=encounter.enemySpawns.find(p=>p.id===waves?.[b.waveIndex!+1]?.[0]);
   assert(next&&encounter.waveWarningTicks&&waves&&!isFinal&&dead(waves[b.waveIndex!]!)&&
     int(a.tick,b.tick+1,b.tick+encounter.waveWarningTicks)&&vec(a)&&
     [encounter.edition&&encounter.activity?{x:122,y:next.y}:zone.spawn,next].some(p=>p.x===a.x&&p.y===a.y),'wave arrival');
   s.waveArrival={...a};
 }
 const cleared=isFinal&&dead(encounter.objectiveSpawnIds??(waves?waves[waves.length-1]!:spawnIds));
 assert(expectedOutcome==='victory'?cleared:!cleared||expectedOutcome==='retreat','terminal objective');
 assert(b.targetId===null||b.enemies.some(e=>e.id===b.targetId&&e.hp>0),'target');
 assert(int(b.projectileSerial)&&int(b.attackSerial)&&Array.isArray(b.pendingHits)&&b.pendingHits.length<=16&&Array.isArray(b.projectiles)&&b.projectiles.length<=96,'attack bounds');
 for(const h of b.pendingHits){
  assert(rec(h)&&h.heroId===b.activeHeroId&&num(h.remaining,0,10)&&num(h.damage,0)&&num(h.range,1,5000)&&dir(h.direction)&&num(h.coneCos,-1,1)&&['blade','bolt','wave','ward','ultimate'].includes(h.kind)&&(!h.contactTag||tags.includes(h.contactTag)),'pending strike');
  if(h.support!==undefined)assert(h.heroId==='vasilisa'&&!h.shot&&
    (h.support==='thread'&&h.kind==='wave'||h.support==='feast'&&h.kind==='ultimate'),'pending support');
  if(h.targetId!==null)assert(b.enemies.some(e=>e.id===h.targetId),'pending target');
  if(h.zoneAt)assert(h.heroId==='yaga'&&vec(h.zoneAt),'pending charm');
  if(h.shield)assert(h.heroId==='vanguard','pending shield');
  if(h.shot){
   const q=h.shot;projectileSpec(q.spec);
   assert(int(q.count,1,16)&&int(q.total,1,16)&&int(q.index,0,q.total-1)&&q.count+q.index<=q.total&&['single','parallel','fan'].includes(q.pattern)&&int(q.attackId,1,b.attackSerial)&&int(q.color,0,0xffffff)&&(!q.emitter||vec(q.emitter)),'pending shot');
  }
 }
 assert(new Set(b.projectiles.map(p=>p.id)).size===b.projectiles.length,'projectile IDs');
 for(const p of b.projectiles){
  projectileSpec(p.spec);
  if(p.pierced!==undefined){
   const item=rules.weaponOf(progress,p.heroId);
   assert(progress.growth&&item.definitionId==='composite-bow'&&item.level===5&&p.tacticalTier==='auto'&&!p.contactTag&&p.charge===0&&
     b.enemies.some(e=>e.id===p.pierced&&e.kind!=='object'&&e.art!=='dragon'),'pierced target');
  }
  if(p.tacticalTier!==undefined)assert(['auto','skill','ultimate'].includes(p.tacticalTier),'projectile tier');
  assert(int(p.id,1,b.projectileSerial)&&int(p.attackId,1,b.attackSerial)&&squad.includes(p.heroId)&&vec(p)&&dir(p.direction)&&num(p.damage,0)&&num(p.charge,0,content.combat.ultimateGainPerHit)&&num(p.maximum,1,5000)&&num(p.travelled,0,p.maximum+.000001)&&vec(p.emitter)&&int(p.color,0,0xffffff)&&(!p.contactTag||tags.includes(p.contactTag))&&(p.visualSpan===undefined||num(p.visualSpan,1,p.maximum+.000001)),'released projectile');
 }
 assert(int(b.dodgeCharges,0,content.combat.dodgeCharges)&&num(b.dodgeRechargeRemaining,0,content.combat.dodgeRechargeSeconds)&&num(b.dodgeRemaining,0,.16)&&num(b.invulnerableFor,0,.2)&&num(b.swapCooldown,0,content.combat.swapCooldown)&&dir(b.dodgeDirection),'dodge and swap');
 assert(rec(b.tactics)&&Array.isArray(b.tactics.zones)&&b.tactics.zones.length<=1,'tactical zones');
 for(const z of b.tactics.zones)assert(z.owner==='yaga'&&squad.includes(z.owner)&&vec(z)&&z.radius===rules.charmRadius(progress,z.owner)&&(z.bound===undefined||z.bound===true&&rules.mastery(progress,z.owner,'ability2'))&&num(z.damage,0)&&int(z.pulses,0,3)&&int(z.nextTick,b.tick+1,b.tick+30)&&canStand(z,6,zone.walls,zone.bounds),'charm state');
 for(const h of Object.values(b.heroCombat))if(h.snared!==undefined)
   assert(rec(h.snared)&&b.enemies.some(e=>e.definitionId==='kikimora')&&int(h.snared.until,0,b.tick+105)
     &&(h.snared.lockUntil===h.snared.until+120||h===b.heroCombat.ranger&&rules.mastery(progress,'ranger','ability2')&&h.snared.until<=b.tick&&int(h.snared.lockUntil,h.snared.until+120,h.snared.until+225))&&h.snared.lockUntil>b.tick,'thread timer');
 for(const h of Object.values(b.heroCombat))if(h.curse!==undefined)
   assert(rec(h.curse)&&b.enemies.some(e=>e.id===h.curse!.owner&&e.definitionId==='zlyden'&&e.hp>0)&&int(h.curse.until,0,b.tick+240),'curse');
 const {fields=[],incoming=[],dragon}=b.tactics;
 if(encounter.arenaId===LAIR){
   assert(dragon&&int(dragon.cursor,0,2)&&int(dragon.remaining,0,2)&&int(dragon.ready,0,b.tick+94),'head director');
 }else assert(dragon===undefined,'unexpected director');
 assert(Array.isArray(fields)&&Array.isArray(incoming)&&fields.length+incoming.length+(dragon||b.enemies.some(e=>e.cycle)?b.enemies.filter(e=>e.telegraph).length:0)<=1,'hazard budget');
 for(const field of fields){
   const owner=b.enemies.find(e=>e.id===field.owner);
   assert(owner?.hp&&moves[owner.definitionId]?.includes(field.move)&&patterns[field.move].kind==='field'&&vec(field)
     &&int(field.remaining,1,4)&&int(field.nextTick,b.tick+1,b.tick+30),'hostile field');
 }
 for(const shot of incoming){
   const owner=b.enemies.find(e=>e.id===shot.owner);
   assert(owner&&(owner.art==='dragon'?
     owner.hp>0&&roleOf(owner)==='fireball'&&shot.move==='fireball'&&shot.start?.x===owner.x&&shot.start?.y===owner.y:
     moves[owner.definitionId]?.includes(shot.move))&&patterns[shot.move].kind==='shot'
     &&vec(shot)&&vec(shot.start)&&vec(shot.end)&&int(shot.issuedTick,0,b.tick),'hostile shot');
   const span=Math.hypot(shot.start.x-shot.end.x,shot.start.y-shot.end.y);
   assert(span<=patterns[shot.move].range+.001&&Math.hypot(shot.x-shot.start.x,shot.y-shot.start.y)+
     Math.hypot(shot.x-shot.end.x,shot.y-shot.end.y)<=span+.001,'hostile trajectory');
 }
 const evade=b.tactics.evade;
 if(evade)assert((!!progress.growth||evade.heroId==='ivan')&&b.activeHeroId===evade.heroId&&int(evade.until,b.tick,b.tick+42)&&Array.isArray(evade.threats)&&evade.threats.length<=b.enemies.length&&evade.threats.every(t=>b.enemies.some(e=>e.id===t.enemyId)&&int(t.issuedTick,0,b.tick)),'evade state');
 const copy=structuredClone(b);
 Object.assign(s,{tick:copy.tick,time:copy.tick*FIXED_DT,player:copy.player,enemies:copy.enemies,activeHeroId:copy.activeHeroId,selectedWeaponId:copy.selectedWeaponId,
  heroHp:copy.heroHp,heroCombat:copy.heroCombat,targetId:copy.targetId,pendingHits:copy.pendingHits,projectiles:copy.projectiles,projectileSerial:copy.projectileSerial,attackSerial:copy.attackSerial,
  dodgeCharges:copy.dodgeCharges,dodgeRechargeRemaining:copy.dodgeRechargeRemaining,dodgeRemaining:copy.dodgeRemaining,dodgeDirection:copy.dodgeDirection,invulnerableFor:copy.invulnerableFor,swapCooldown:copy.swapCooldown,tactics:copy.tactics,
  aim:null,events:[],effects:[],eventSerial:0,effectSerial:0,message:'Попытка восстановлена.'});
 if(waves)s.waveIndex=copy.waveIndex!;
 if(expectedOutcome){s.phase='result';s.result={kind:expectedOutcome,encounterId:encounter.id,rewardId:encounter.rewardId,restorationId:encounter.restorationId,firstClear:expectedOutcome==='victory'&&!progress.rewardedIds.includes(encounter.rewardId),committed:false};}
 return s;
}
