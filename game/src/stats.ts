import {getDefinition,type Content,type HeroDef,type ProgressView,type SkillDef,type WeaponDef} from './content.js';
type AimSkill=keyof HeroDef['skills'];
export const curves={legacy:{hero:.08,weapon:.12},chapter:{hero:.06,weapon:.08}} as const;
export function heroMaxHp(content: Content, progress: Loadout, id: string): number {
  const hp = Math.round(getDefinition(content.heroes, id).maxHp * (1 + (progress.growth?curves.chapter:curves.legacy).hero * (progress.heroes[id]!.level - 1))*(1+bonus(progress,id,'armor','padded-coat')));
  if (!Number.isSafeInteger(hp) || hp < 1) throw new Error('Derived hero HP must be a positive safe integer');
  return hp;
}
export const weaponLevelMultiplier = (level: number,chapter=false) => 1 + (chapter?curves.chapter:curves.legacy).weapon * (level - 1);
export function ownedDamageScale(content: Content, progress: Loadout, heroId: string): number {
  const hero = getDefinition(content.heroes, heroId), item = progress.items[progress.equipment[heroId]!]!;
  return hero.damageScale * (1 + (progress.growth?curves.chapter:curves.legacy).hero * (progress.heroes[heroId]!.level - 1)) * (progress.growth?1:weaponLevelMultiplier(item.level));
}
/** Shared ability identity for scouting/collection and the actual reference battle. */
export function referenceAbility(hero: HeroDef, which: AimSkill): SkillDef {
  const base=hero.skills[which];
  if (hero.id === 'vanguard' && which === 'ability2') return {...base, damage:0, heal:0, name:'Круг защиты'};
  if (hero.id === 'ivan' && which === 'ability2') return {...base, damage:36, heal:0, range:400, name:'Прицельный выстрел'};
  if (hero.id === 'yaga' && which === 'ability2') return {...base, damage:32, heal:0, range:250, name:'Ведьмин круг'};
  return base;
}
export function skillReach(heroId: string, weapon: WeaponDef, which: AimSkill, skill: SkillDef, tactical: boolean): number {
  if (tactical) {
    if (heroId === 'vanguard' || heroId === 'yaga' && which === 'ability2') return skill.range;
    if (heroId === 'ivan' && which === 'ability2') return Math.max(skill.range,weapon.range);
  }
  const range = skill.range + (weapon.kind === 'staff' && which === 'ability1' ? 70 : 0);
  return range * (which !== 'ability2' && weapon.kind !== 'blade' ? weapon.skillRangeMultiplier ?? 1 : 1);
}

type Loadout=Pick<ProgressView,'heroes'|'items'|'equipment'|'growth'>;
export const CHARM_RADIUS=105;
export const vortexTicks=36;
export const controlLockTicks=180;
export const counterDamage=(scale:number)=>Math.round(24*scale);
export const sequentialShot=(key:AimSkill|'auto',w:WeaponDef)=>key==='ultimate'&&w.appearance==='composite';
export const weaponOf=(p:Loadout,id:string)=>p.items[p.equipment[id]!]!;
const trained=(p:Loadout,id:string)=>p.growth?.book[id];
export function mastery(p:Loadout,id:string,key:AimSkill){return trained(p,id)?.ranks[key]===3}
const style=(p:Loadout,id:string)=>[0,1,-1][trained(p,id)?.style??0]!;
const starred=(p:Loadout,id:string)=>trained(p,id)?.star===2;
export const parryTicks=(p:Loadout,id:string)=>(trained(p,id)?.ranks.ability1??1)>=2?45:36;
export const parryFraction=(p:Loadout,id:string)=>.35-style(p,id)*.1;
export const boostTicks=(p:Loadout,id:string)=>(id==='dobrynya'?240:300)+(starred(p,id)?120:0);
export const feastTicks=(p:Loadout,id:string)=>mastery(p,id,'ultimate')?510:420;
export const focusFactor=(p:Loadout,id:string)=>starred(p,id)?1.35:1.25;
export const slowFactor=(p:Loadout,id:string)=>starred(p,id)?1.18:1.12;
export const charmRadius=(p:Loadout,id:string)=>CHARM_RADIUS+style(p,id)*16;
export const markTicks=(p:Loadout,id:string)=>300+((id==='ivan'&&mastery(p,id,'ability1')||id==='vasilisa'&&mastery(p,id,'ability2'))?60:0);
export const itemBonus=(level:number)=>.10+.02*(level-1);
function bonus(p:Loadout,id:string,slot:'armor'|'accessory',key:string){
 const item=p.growth&&p.items[p.growth[slot][id]!];
 return item?.definitionId===key?itemBonus(item.level):0;
}
export function protection(p:Loadout,id:string,kind?:string){
 if(kind==='melee')return bonus(p,id,'armor','chainmail');
 if(kind==='shot'||kind==='wave')return bonus(p,id,'armor','rune-cloak');
 return 0;
}
export function autoCharge(p:Loadout,id:string){return 1+bonus(p,id,'accessory','sun-bead')}
export function shieldStats(p:Loadout,id:string,ward:boolean){
 const item=weaponOf(p,id),t=trained(p,id);
 const rank=t?.ranks[ward?'ability1':'ability2']??1;
 const primary=ward&&item?.definitionId==='ward-mirror'?1.15*weaponLevelMultiplier(item.level,true):1;
 const hp=Math.round((ward?24:30)*(rank>1?1.2:1)*primary*(ward?1:1+.16*style(p,id)));
 const time=1+bonus(p,id,'accessory','carved-charm')+(ward?.15*style(p,id):0);
 return {hp,ticks:Math.round((ward?360:180)*Math.min(time,1.3))};
}
export function passiveFor(hero:HeroDef,p:Loadout){
 const value=({vanguard:.13,warden:.18,ranger:.14} as Record<string,number>)[hero.id];
 return value&&starred(p,hero.id)?{...hero.passive,amount:value}:hero.passive;
}
const tier=(level:number)=>Number(level>=3)+Number(level>=5);
export function autoCone(p:Loadout,id:string){
 const w=weaponOf(p,id);
 return w.definitionId==='heavy-blade'?.02-.07*tier(w.level):.15;
}
export const firstCone=(kind:WeaponDef['kind'])=>kind==='blade'?.2:.82;
export const readiness=(remaining:number,ability:SkillDef)=>1-remaining/Math.max(.001,ability.cooldown);
export function sector(p:Loadout,id:string,key:AimSkill,base:number,empowered:boolean){
 if(key!=='ability1')return base;
 if(id==='warden')return base+style(p,id)*.12-(mastery(p,id,key)?.15:0);
 return empowered?base-.18:base;
}
/** Apply ordinary weapon properties after the animation-safe grip has been resolved.
 * The skill path uses the original grip so that auto reach cannot leak into a cast. */
export function autoWeapon(base:WeaponDef,p:Loadout,id:string){
 if(!p.growth)return base;
 const item=weaponOf(p,id),n=tier(item.level),w={...base};
 const stance=id==='ranger'?style(p,id):0;
 if(w.id==='blade'||w.id==='staff'||w.id==='composite-bow'||w.id==='ward-mirror')w.range=Math.round(w.range*(1+.06*n));
 if(w.id==='fire-staff')w.damage=13;
 if(w.projectile&&w.id==='bow')w.projectile={...w.projectile,speed:Math.round(w.projectile.speed*(1+.09*n))};
 if(w.projectile&&w.id==='fire-staff')w.projectile={...w.projectile,radius:w.projectile.radius+n};
 w.range=Math.round(w.range*(1+stance*.14));
 w.cooldown*=1+stance*.12;
 return w;
}
export function autoDamageScale(c:Content,p:Loadout,id:string){
 const w=weaponOf(p,id);
 return ownedDamageScale(c,p,id)*(p.growth&&w.definitionId!=='ward-mirror'?weaponLevelMultiplier(w.level,true):1);
}
export function resolveAbility(hero:HeroDef,p:Loadout,key:AimSkill,tactical:boolean):SkillDef{
 const base=tactical?referenceAbility(hero,key):hero.skills[key],id=hero.id,h=trained(p,id);
 if(!h)return base;
 const rank=h.ranks[key],one=key==='ability1',two=key==='ability2',u=key==='ultimate',stance=style(p,id);
 const item=weaponOf(p,id);
 let {damage,range,cooldown,heal}=base;
 if(rank>=2){
  if(heal)heal*=1.2;
  else damage*=u?1.15:1.12;
 }
 if(rank===3){
  if(u&&id!=='vasilisa'||one&&id==='vanguard'||two&&id==='dobrynya')range*=1.1;
  if(one&&id==='ranger')cooldown*=.9;
 }
 if(one){
  if(id==='vanguard')range*=1-stance*.12;
  if(id==='ivan')cooldown*=1-stance*.14;
  cooldown=Math.max(base.cooldown*.75,cooldown*(1-bonus(p,id,'accessory','skill-knot')));
 }
 if(two){
  if(id==='warden')heal*=1+.18*stance;
  if(id==='ivan'||id==='yaga'||id==='dobrynya')damage*=1-.15*stance;
  if(id==='vasilisa'){
   cooldown*=1+.14*stance;
   if(item?.definitionId==='mirror')range*=1+.06*tier(item.level);
  }
 }
 heal*=1+bonus(p,id,'accessory','herbal-amulet');
 return {...base,damage,range:Math.round(range),heal:Math.round(heal),cooldown};
}

export function autoNumbers(c:Content,p:Loadout,id:string,weapon:WeaponDef,tactical:boolean){
 const passive=passiveFor(getDefinition(c.heroes,id),p);
 const damage=Math.round(weapon.damage*autoDamageScale(c,p,id)*(passive.kind==='power'?1+passive.amount:1));
 const interval=Math.max(p.growth?weapon.gestureDuration??weapon.windup*2:0,
   weapon.cooldown*(passive.kind==='haste'&&(!tactical||id!=='ivan')?1-passive.amount:1));
 return {damage,interval};
}
