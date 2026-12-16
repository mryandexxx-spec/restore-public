import { getDefinition, type Content, type HeroDef, type WeaponDef } from './content.js';
import { CHARM_RADIUS, referenceAbility, skillReach, weaponLevelMultiplier, type AimSkill } from './core.js';
import { factoryWeapon } from './factory-content.js';
import type { SaveAction, SaveSnapshot, getUpgradeQuote } from './progression.js';

/** The item's current owner determines its appearance and displayed name in every menu. */
export function itemProfile(content: Content, save: SaveSnapshot, itemId: string) {
  const ownerId = Object.keys(save.equipment).find(id => save.equipment[id] === itemId);
  const owner = ownerId ? getDefinition(content.heroes, ownerId) : undefined;
  const base = getDefinition(content.weapons, save.items[itemId]!.definitionId);
  return { owner, weapon: owner?.weaponProfile === 'factory' ? factoryWeapon(base) : base };
}

export function upgradeDetails(level: number, quote: ReturnType<typeof getUpgradeQuote>, balance: number, maximum: number) {
  const bonus = (n: number) => '+' + Math.round((weaponLevelMultiplier(n) - 1) * 100) + '%';
  const current = 'Урон атак и умений ' + bonus(level);
  if (level >= maximum) return current;
  const stock = quote.available ? 'Останется ' + (balance - quote.amount) : 'Не хватает ' + (quote.amount - balance);
  return current + ' → ' + bonus(quote.nextLevel) + ' · ' + stock + ' прип.';
}

/** A single proposed transaction. Validation, pack preflight and persistence belong to the host. */
export function squadChange(save: SaveSnapshot, capacity: number, slot: number,
                            verb: 'remove'|'member'|'assign', id: string): SaveAction | null {
  const {squadIds, activeHeroId} = save.checkpoint;
  const next = [...squadIds], index = next.indexOf(id);
  if (verb === 'remove' || (verb === 'member' && index >= 0)) {
    if (index < 0 || next.length === 1) return null;
    next.splice(index, 1);
  } else {
    if (index >= 0 || !save.heroes[id] || !save.equipment[id]) return null;
    const target = verb === 'member' && next.length < capacity ? next.length : slot;
    if (!Number.isInteger(target) || target < 0 || target >= capacity || target > next.length) return null;
    next.splice(target, 1, id);
  }
  const leader = next.includes(activeHeroId) ? activeHeroId : index < 0 ? id : next[0]!;
  return {type:'squad', squadIds:next, activeHeroId:leader};
}

export function skillCard(hero: HeroDef, weapon: WeaponDef, key: AimSkill, tactical: boolean, damageScale: number) {
  const skill = tactical ? referenceAbility(hero, key) : hero.skills[key];
  const reach = skillReach(hero.id, weapon, key, skill, tactical);
  const {name, cooldown, heal, damage} = skill;
  const timing = key === 'ultimate' ? 'При полном заряде' : 'Перезарядка ' + cooldown.toLocaleString('ru') + ' с';
  let target: string;
  if (tactical && hero.id === 'dobrynya' && key === 'ability1') target = 'Ответ в радиусе ' + weapon.range;
  else if (!damage && !heal) {
    if (!tactical) return {name, details:'Действует только в Лесоречье'};
    target = hero.id === 'vasilisa' ? 'Весь отряд' : 'На себя';
  } else if (tactical && hero.id === 'yaga' && key === 'ability2') target = 'До ' + reach + ' · радиус ' + CHARM_RADIUS;
  else if (hero.id === 'dobrynya' && key === 'ability2') target = 'Одна цель до ' + reach;
  else if (tactical && (hero.id === 'ivan' || (hero.id === 'vasilisa' && key === 'ability2')
           || (hero.id === 'yaga' && key === 'ability1'))) target = 'Дальность ' + reach;
  else if (key === 'ability2' || (tactical && key === 'ultimate' && ['vanguard','yaga'].includes(hero.id)))
    target = 'Все вокруг · радиус ' + reach;
  else if (weapon.kind !== 'blade' && !(tactical && ['vanguard','vasilisa'].includes(hero.id)))
    target = (key === 'ability1' ? 'Два снаряда' : 'Веер снарядов') + ' до ' + reach;
  else target = 'Сектор перед собой до ' + reach;
  const healing = heal ? ' · себе до +' + heal + ' здоровья' : '';
  const base = damage ? ' · базовый урон ' + Math.round(damage * damageScale) : '';
  return {name, details: target + base + healing + ' · ' + timing};
}
