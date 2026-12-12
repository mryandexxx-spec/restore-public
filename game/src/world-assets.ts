import type Phaser from 'phaser';
import { GRASS_TEXTURE } from './grass-assets.js';

/** Small modular world pilot. Width is the full untrimmed image width in projected pixels.
 * Anchors are measured ground-contact points, not automatic image centres.
 * Keep the original RGBA bytes; the renderer supplies placement and draw order.
 */
export interface WorldAsset {
  readonly id: string; readonly key: string; readonly file: string;
  readonly anchorX: number; readonly anchorY: number; readonly width: number;
  /** Atlas textures use measured named frames instead of the full-image pivot/width. */
  readonly usage?: 'atlas';
}
export const WORLD_ASSETS: readonly WorldAsset[] = [
  { id: 'lesorechye', key: 'world-lesorechye', file: 'world/lesorechye.webp', anchorX: .5, anchorY: 1, width: 700, usage: 'atlas' },
  { id: 'bridge-ready', key: 'world-bridge-ready', file: 'world/bridge-ready.webp', anchorX: .5, anchorY: .485, width: 310 },
  { id: 'bridge-ruined', key: 'world-bridge-ruined', file: 'world/bridge-ruined.webp', anchorX: .5, anchorY: .485, width: 310 },
  { id: 'forge-ready', key: 'world-forge-ready', file: 'world/forge-ready.webp', anchorX: .5, anchorY: .82, width: 320 },
  { id: 'forge-ruined', key: 'world-forge-ruined', file: 'world/forge-ruined.webp', anchorX: .5, anchorY: .82, width: 320 },
  { id: 'pine', key: 'world-pine', file: 'world/pine.webp', anchorX: .5, anchorY: .92, width: 245 },
  { id: 'rock', key: 'world-rock', file: 'world/rock.webp', anchorX: .5, anchorY: .835, width: 95 },
  { id: 'landscape-kit', key: 'world-landscape-kit', file: 'world/landscape-kit.webp', anchorX: .5, anchorY: 1, width: 100, usage: 'atlas' },
  { id: 'meadow-grass', key: GRASS_TEXTURE, file: 'world/meadow-grass.webp', anchorX: .5, anchorY: 1, width: 64, usage: 'atlas' }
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
