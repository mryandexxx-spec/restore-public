import type Phaser from 'phaser';
import type { ActorAccent } from './feedback.js';
export type { ActorAccent } from './feedback.js';

/** Local painted response, never a body move, stagger, pose or input lock. */
export function applyAccent(figure: Phaser.GameObjects.Container, images: Phaser.GameObjects.Image[], accent: ActorAccent): void {
  // Lean around the registered foot, keeping the support and grip attached.
  figure.setRotation(accent.x * .007);
  const tint = (255 << 16) | ((255 - Math.round(190 * accent.warmth)) << 8) | (255 - Math.round(190 * accent.warmth));
  for (const image of images) if (accent.warmth > 0) image.setTint(tint); else if (image.isTinted) image.clearTint();
}
