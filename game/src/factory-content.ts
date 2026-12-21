import { getDefinition, type Content, type Costume, type WeaponDef } from './content.js';

import { heroSockets } from './hero-atlases.js';
export const FACTORY_SCALE = .45;
export type FactoryHero = 'ivan' | 'yaga' | 'dobrynya' | 'vasilisa';
const appearances = {
  dobrynya: { forest:['mail','Кольчуга богатыря'], scarlet:['mail','Кольчуга богатыря'] },
  vasilisa: { forest:['jade','Узорный кафтан'], scarlet:['jade','Узорный кафтан'] },
  ivan: { forest: ['prince', 'Княжеский кафтан'], scarlet: ['travel', 'Дорожный кафтан'] },
  yaga: { forest: ['forest', 'Лесное платье'], scarlet: ['winter', 'Зимняя душегрея'] },
} as const;
export const factoryOutfit = (hero: FactoryHero, look: Costume) => appearances[hero][look];
export function isFactoryHero(id: string): id is FactoryHero { return Object.hasOwn(appearances,id); }

interface FactoryItem {
  layer: string; name: string; socket: [number, number]; release: number; frames: number; fps: number;
}
export const factoryItems: Record<string, FactoryItem> = {
  blade: { layer:'sun', name:'Солнечный клинок', ...heroSockets.sun, socket:heroSockets.sun.socket as [number,number] },
  mirror: { layer:'mirror', name:'Чудесное зеркальце', ...heroSockets.mirror, socket:heroSockets.mirror.socket as [number,number] },
  bow: { layer: 'hunter', name: 'Охотничий лук', socket: [381.08, 135.056], release: 25, frames: 40, fps: 25 },
  'composite-bow': { layer: 'birch', name: 'Берёзовый лук', socket: [381.077, 135.289], release: 25, frames: 40, fps: 25 },
  staff: { layer: 'staff', name: 'Посох', socket: [334.432, 136.737], release: 33, frames: 54, fps: 30 },
  'fire-staff': { layer: 'broom', name: 'Метла', socket: [349.103, 132.976], release: 33, frames: 54, fps: 30 },
};
// Shared grips and contact frames, different combat definitions.
factoryItems['heavy-blade']={...factoryItems.blade!,name:'Тяжёлый клинок'};
factoryItems['ward-mirror']={...factoryItems.mirror!,name:'Обережное зеркальце'};
export function factoryWeapon(base: WeaponDef): WeaponDef {
  const item = factoryItems[base.id];
  if (!item) return base;
  if (base.kind === 'blade') return {...base, name:item.name, gestureDuration:base.cooldown};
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
  ], weapons: base.weapons.map(w=>w.kind==='blade'?w:factoryWeapon(w)),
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

/** Dedicated QA save. No new grants, rewards or migrations in the ordinary campaign. */
export function heroLab(base:Content):Content {
  const skill=(name:string,damage:number,range:number,cooldown=0)=>({name,damage,range,cooldown,heal:0});
  return {...base,configId:'restore-hero-lab',
    encounters:base.encounters.map(e=>({...e,tacticalRules:'reference-v1'})),
    heroes:[...base.heroes,
      {id:'dobrynya',epicId:'slavic',name:'Добрыня',color:0xe9aa58,maxHp:125,speed:178,damageScale:1,
        weaponKinds:['blade'],weaponProfile:'factory',costumes:['forest'],passive:{name:'Выдержка',kind:'riposte',amount:.2},
        skills:{ability1:skill('Парирование',0,105,7),ability2:skill('Точный выпад',36,125,4.5),ultimate:skill('Богатырский натиск',87,118)}},
      {id:'vasilisa',epicId:'slavic',name:'Василиса',color:0x60edcf,maxHp:100,speed:185,damageScale:1,
        weaponKinds:['mirror'],weaponProfile:'factory',costumes:['forest'],passive:{name:'Премудрость',kind:'wisdom',amount:.2},
        skills:{ability1:skill('Обережная нить',0,55,10),ability2:skill('Чудесный узор',29,385,4),ultimate:skill('Пир чудес',59,235)}}],
    weapons:[...base.weapons,{id:'mirror',name:'Чудесное зеркальце',kind:'mirror',color:0x7affec,damage:16,range:355,cooldown:1.15,windup:.16,
      projectile:{visual:'ice',speed:410,radius:6}}],
    starter:{...base.starter,heroIds:[...base.starter.heroIds,'dobrynya','vasilisa'],
      squadIds:['dobrynya','vasilisa','vanguard'],equipment:{...base.starter.equipment,dobrynya:'blade',vasilisa:'mirror'}}};
}
