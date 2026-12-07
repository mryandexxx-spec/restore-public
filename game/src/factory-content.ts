import { getDefinition, type Content, type Costume, type WeaponDef } from './content.js';

export const FACTORY_SCALE = .45;
export type FactoryHero = 'ivan' | 'yaga';
const appearances = {
  ivan: { forest: ['prince', 'Княжеский кафтан'], scarlet: ['travel', 'Дорожный кафтан'] },
  yaga: { forest: ['forest', 'Лесное платье'], scarlet: ['winter', 'Зимняя душегрея'] },
} as const;
export const factoryOutfit = (hero: FactoryHero, look: Costume) => appearances[hero][look];
export function isFactoryHero(id: string): id is FactoryHero { return id === 'ivan' || id === 'yaga'; }

interface FactoryItem {
  layer: string; name: string; socket: [number, number]; release: number; frames: number; fps: number;
}
export const factoryItems: Record<string, FactoryItem> = {
  bow: { layer: 'hunter', name: 'Охотничий лук', socket: [381.08, 135.056], release: 25, frames: 40, fps: 25 },
  'composite-bow': { layer: 'birch', name: 'Берёзовый лук', socket: [381.077, 135.289], release: 25, frames: 40, fps: 25 },
  staff: { layer: 'staff', name: 'Посох', socket: [334.432, 136.737], release: 33, frames: 54, fps: 30 },
  'fire-staff': { layer: 'broom', name: 'Метла', socket: [349.103, 132.976], release: 33, frames: 54, fps: 30 },
};
export function factoryWeapon(base: WeaponDef): WeaponDef {
  const item = factoryItems[base.id];
  if (!item) return base;
  // Play the release and follow-through at their authored speed. A shorter
  // anticipation leaves a cast window between the sentinel's interrupting hits.
  const windup = base.windup * 2;
  const duration = windup + (item.frames - item.release) / item.fps;
  return { ...base, name: item.name, windup, gestureDuration: duration,
    cooldown: duration / .9 + .08,
    emitter: { x: (item.socket[0] - 273) * FACTORY_SCALE, y: (item.socket[1] - 344) * FACTORY_SCALE } };
}

export function factoryContent(base: Content): Content {
  const archer = getDefinition(base.heroes, 'ranger'), witch = getDefinition(base.heroes, 'vanguard');
  return { ...base, configId: 'restore-factory-07', heroes: [
    { ...archer, id: 'ivan', name: 'Иван-царевич', weaponKinds: ['bow'], skills: { ...archer.skills,
      ability1: { ...archer.skills.ability1, name: 'Двойной выстрел' } } },
    { ...witch, id: 'yaga', name: 'Баба-яга', weaponKinds: ['staff'], skills: { ...witch.skills,
      ability1: { ...witch.skills.ability1, name: 'Двойные чары' }, ultimate: { ...witch.skills.ultimate, name: 'Вихрь чар' } } },
  ], weapons: base.weapons.map(factoryWeapon),
    regions: base.regions.map(region => region.id === base.startRegionId ? { ...region, zone: { ...region.zone, spawn: { x: 345, y: 380 } } } : region),
    starter: { heroIds: ['ivan', 'yaga'], squadIds: ['ivan', 'yaga'], equipment: { ivan: 'bow', yaga: 'staff' }, spareWeaponIds: ['composite-bow', 'fire-staff'] } };
}

/** Main collection, preserving the ordinary content/save identity and squad size. */
export function unifiedContent(base: Content): Content {
  const factory = factoryContent(base);
  return {...base, heroes:[...base.heroes,...factory.heroes.map(hero=>({...hero,weaponProfile:'factory' as const}))],
    starter:{...base.starter,heroIds:[...base.starter.heroIds,...factory.starter.heroIds],
      equipment:{...base.starter.equipment,...factory.starter.equipment}}};
}
