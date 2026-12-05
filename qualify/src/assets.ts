import Phaser from 'phaser';
import type { Actor } from './core';

export const BODY_ATLAS = 'qualification-body';
export const BOSS_ATLAS = 'qualification-koschei';
export const ISO_X = 0.72;
export const ISO_Y = 0.36;
export const BODY_SCALE = 0.68;
export const BODY_FOOT_Y = 176;
export const BODY_FRAME_HEIGHT = 192;
// Authored empty hands, in the untrimmed 128 x 192 body frame.
export const BODY_HANDS: readonly (readonly [number, number])[] = [
  [87,111], [88,110], [92,106], [83,112],
  [85,78], [110,97], [102,133], [85,114],
];

export function preloadActors(scene: Phaser.Scene): void {
  const root = import.meta.env.BASE_URL + 'actors/';
  scene.load.atlas(BODY_ATLAS, root + 'technical-atlas.svg', root + 'technical-atlas.json');
  scene.load.spritesheet(BOSS_ATLAS, root + 'koschei-atlas.png', { frameWidth: 256, frameHeight: 256 });
}

export function project(x: number, y: number): { x: number; y: number } {
  return { x: (x - y) * ISO_X, y: (x + y) * ISO_Y };
}

/** Preserve analogue magnitude while converting the screen joystick to world axes. */
export function screenToWorldInput(x: number, y: number): { x: number; y: number } {
  const strength = Math.min(1, Math.hypot(x, y));
  const wx = x + 2 * y, wy = 2 * y - x, length = Math.hypot(wx, wy);
  return length > 0 ? { x: wx / length * strength, y: wy / length * strength } : { x: 0, y: 0 };
}

/** Pose time comes from the fixed-step simulation. No independent animation clock. */
export function bodyFrame(actor: Actor, windup: number): number {
  const t = actor.poseTime;
  switch (actor.pose) {
    case 'walk': return Math.floor(t / 0.16) % 2 + 2;
    case 'attack': case 'skill': return t < windup ? 4 : 5;
    case 'dodge': return 6;
    case 'hit': case 'dead': return 7;
    default: return Math.floor(t / 0.65) % 2;
  }
}
export function bossFrame(actor: Actor): number {
  switch (actor.pose) {
    case 'walk': return Math.floor(actor.poseTime / 0.18) % 2 + 2;
    case 'skill': return 4; // Telegraph windup; core resolves it before switching to attack.
    case 'attack': return 5; // Impact occurs when this pose begins, not after another delay.
    case 'hit': return 6;
    case 'dead': return 7;
    default: return Math.floor(actor.poseTime / 0.65) % 2;
  }
}
