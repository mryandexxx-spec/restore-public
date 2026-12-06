import type Phaser from 'phaser';

/** Small modular world pilot. Width is the full untrimmed image width in projected pixels.
 * Anchors are measured ground-contact points, not automatic image centres.
 * Keep the original RGBA bytes; the renderer supplies placement and draw order.
 */
export interface WorldAsset {
  readonly id: string; readonly key: string; readonly file: string;
  readonly anchorX: number; readonly anchorY: number; readonly width: number;
}
export const WORLD_ASSETS: readonly WorldAsset[] = [
  { id: 'bridge-ready', key: 'world-bridge-ready', file: 'world/bridge-ready.png', anchorX: .5, anchorY: .485, width: 310 },
  { id: 'bridge-ruined', key: 'world-bridge-ruined', file: 'world/bridge-ruined.png', anchorX: .5, anchorY: .485, width: 310 },
  { id: 'forge-ready', key: 'world-forge-ready', file: 'world/forge-ready.png', anchorX: .5, anchorY: .82, width: 275 },
  { id: 'forge-ruined', key: 'world-forge-ruined', file: 'world/forge-ruined.png', anchorX: .5, anchorY: .82, width: 275 },
  { id: 'pine', key: 'world-pine', file: 'world/pine.png', anchorX: .5, anchorY: .92, width: 245 },
  { id: 'rock', key: 'world-rock', file: 'world/rock.png', anchorX: .5, anchorY: .835, width: 95 }
];

export function getWorldAsset(id: string): WorldAsset {
  const asset = WORLD_ASSETS.find(value => value.id === id);
  if (!asset) throw new Error('Unknown world asset: ' + id);
  return asset;
}

export function preloadWorldAssets(scene: Phaser.Scene, baseUrl: string): void {
  for (const asset of WORLD_ASSETS) scene.load.image(asset.key, baseUrl + asset.file);
}

export function worldAssetsReady(scene: Phaser.Scene): boolean {
  return WORLD_ASSETS.every(asset => scene.textures.exists(asset.key));
}
