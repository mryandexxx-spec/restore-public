import {getDefinition,type Content,type HeroDef,type ProgressView,type SkillDef,type WeaponDef} from './content.js';
type AimSkill=keyof HeroDef['skills'];
export const curves={legacy:{hero:.08,weapon:.12},chapter:{hero:.06,weapon:.08}} as const;
export function heroMaxHp(content: Content, progress: Pick<ProgressView,"heroes">, id: string): number {
  const hp = Math.round(getDefinition(content.heroes, id).maxHp * (1 + curves.legacy.hero * (progress.heroes[id]!.level - 1)));
  if (!Number.isSafeInteger(hp) || hp < 1) throw new Error('Derived hero HP must be a positive safe integer');
  return hp;
}
export const weaponLevelMultiplier = (level: number) => 1 + curves.legacy.weapon * (level - 1);
export function ownedDamageScale(content: Content, progress: Pick<ProgressView,'heroes'|'items'|'equipment'>, heroId: string): number {
  const hero = getDefinition(content.heroes, heroId), item = progress.items[progress.equipment[heroId]!]!;
  return hero.damageScale * (1 + curves.legacy.hero * (progress.heroes[heroId]!.level - 1)) * weaponLevelMultiplier(item.level);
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
