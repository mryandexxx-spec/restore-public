import type Phaser from 'phaser';
import { directAssets, directClips, heldBowFrames } from './direct-art-data.js';
export { directAssets, directClips, heldBowFrames };
export type DirectClipId = keyof typeof directClips;
export const CLIP_DURATIONS = [.42, .16, .16, .22, .12, .18, .18, .48] as const;
export const CLIP_RELEASE = .96;
export const CLIP_DURATION = 1.92;
/** Authored release index four maps exactly to the simulation windup. */
export function directFrame(time: number, windup: number, cycle: number): number {
  const phase = ((time % cycle) + cycle) % cycle;
  let t = phase <= windup ? phase / windup * CLIP_RELEASE : CLIP_RELEASE + (phase - windup) / (cycle - windup) * (CLIP_DURATION - CLIP_RELEASE);
  for (let i = 0; i < CLIP_DURATIONS.length; i++) { if (t < CLIP_DURATIONS[i]! - 1e-8) return i; t -= CLIP_DURATIONS[i]!; }
  return 7;
}
export function preloadDirectArt(scene: Phaser.Scene, base: string): void {
  for (const asset of directAssets) scene.load.image(asset.key, base + asset.file);
}
export function registerDirectFrames(scene: Phaser.Scene): void {
  for (const clip of Object.values(directClips)) {
    const texture = scene.textures.get(clip.texture);
    for (const [i, frame] of clip.frames.entries()) {
      const [x, y, w, h] = frame.rect;
      if (!texture.add(String(i), 0, x, y, w, h)) throw new Error('Duplicate direct frame');
      if ('hand' in frame) {
        const [hx, hy] = frame.hand, half = 13;
        texture.add('hand-' + i, 0, Math.round(x + hx - half), Math.round(y + hy - half), half * 2, half * 2);
      }
    }
  }
  for (const [i, frame] of heldBowFrames.entries()) { const [x, y, w, h] = frame.rect; scene.textures.get('direct-held-bows').add(String(i), 0, x, y, w, h); }
}
