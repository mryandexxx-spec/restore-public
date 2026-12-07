import type { ProgressView } from './content.js';
import { factoryItems, factoryOutfit, isFactoryHero } from './factory-content.js';
import { factoryCatalog } from './factory-catalog.js';

export const factoryImageIndex = new Map<string, typeof factoryCatalog[number]>(factoryCatalog.map(asset => [asset.key, asset]));
export function factoryAssetPlan(progress: ProgressView): string[] {
  const keys = new Set<string>();
  for (const hero of progress.squad) {
    if (!isFactoryHero(hero)) throw new Error('Unknown factory hero: ' + hero);
    const item = progress.items[progress.equipment[hero]!];
    const layer = item && factoryItems[item.definitionId]?.layer;
    if (!layer) throw new Error('Unknown factory equipment: ' + hero);
    for (const suffix of [factoryOutfit(hero, progress.costumes?.[hero] ?? 'forest')[0], layer]) {
      const key = 'factory-' + hero + '-' + suffix;
      if (!factoryImageIndex.has(key)) throw new Error('Unknown factory image: ' + key);
      keys.add(key);
    }
  }
  const plan = [...keys].sort();
  const rgbaBytes = plan.reduce((sum, key) => { const asset = factoryImageIndex.get(key)!; return sum + asset.width * asset.height * 4; }, 0);
  if (rgbaBytes > 48 * 1024 * 1024) throw new Error('Selected squad exceeds image memory budget');
  return plan;
}

