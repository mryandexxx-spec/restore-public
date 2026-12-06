import type Phaser from 'phaser';
import type { Actor } from './core.js';
import { actorFiles, bodyDefinitions, weaponDefinitions, walkDefinitions } from './actor-art-data.js';

export type ActorPoseId = 'idle' | 'walk-a' | 'walk-b' | 'windup' | 'strike' | 'cast' | 'dodge' | 'recoil' | 'defeated';
export type BodyArtId = 'guardian' | 'guardian-variant' | 'shadow-guardian';
export interface ArtPoint { readonly x: number; readonly y: number }
export interface ArtRect extends ArtPoint { readonly width: number; readonly height: number }
export interface ArtFrame {
  /** Absolute crop in the original PNG; the PNG itself is never rewritten. */
  readonly rect: ArtRect;
  /** Original untrimmed cell dimensions and the crop offset within that cell. */
  readonly source: { readonly width: number; readonly height: number };
  readonly trim: ArtRect;
}
export interface BodyArtFrame extends ArtFrame {
  readonly foot: ArtPoint;
  readonly hand: ArtPoint;
  /** Absolute crop of the same visible fist, for the grip's foreground pixels. */
  readonly handRect: ArtRect;
}
export interface BodyArt {
  readonly id: BodyArtId;
  readonly texture: string;
  readonly scale: number;
  readonly frames: Readonly<Record<ActorPoseId, BodyArtFrame>>;
}
export type WalkLegId = 'near' | 'far';
export interface WalkLegArt { readonly rect: ArtRect; readonly hip: ArtPoint; readonly sole: ArtPoint }
export interface WalkArt { readonly torsoBottom: number; readonly near: WalkLegArt; readonly far: WalkLegArt }
export interface WalkStep { readonly phase: number; readonly travel: number; readonly lift: number; readonly planted: boolean }
export interface WalkCycle { readonly phase: number; readonly blend: number; readonly near: WalkStep; readonly far: WalkStep }
export interface WeaponArt extends ArtFrame {
  readonly id: 'blade' | 'staff'; readonly texture: string; readonly frame: string;
  readonly grip: ArtPoint; readonly scale: number;
}
export interface ActorArtAsset {
  readonly id: string; readonly key: string; readonly file: string;
  readonly width: number; readonly height: number;
  readonly usage: 'sprite' | 'portrait';
}

export const ACTOR_ART_ASSETS: readonly ActorArtAsset[] = actorFiles;
export const ACTOR_TEXTURE_ASSETS = ACTOR_ART_ASSETS.filter(asset => asset.usage === 'sprite');
export const BODY_ART = bodyDefinitions as Readonly<Record<BodyArtId, BodyArt>>;
export const WEAPON_ART = weaponDefinitions as Readonly<Record<'blade' | 'staff', WeaponArt>>;
export const WALK_ART: Readonly<Partial<Record<BodyArtId, WalkArt>>> = walkDefinitions;

/** One complete left/right cycle in simulation seconds, including double support. */
export const WALK_PERIOD = .68;
export function sampleWalkCycle(time: number): WalkCycle {
  const elapsed = Math.max(0, Number.isFinite(time) ? time : 0), phase = (elapsed / WALK_PERIOD) % 1;
  const step = (value: number): WalkStep => {
    const p = value % 1, planted = p < .6;
    if (planted) return { phase: p, travel: 1 - 2 * p / .6, lift: 0, planted };
    const swing = (p - .6) / .4, eased = swing * swing * (3 - 2 * swing);
    return { phase: p, travel: -1 + 2 * eased, lift: Math.sin(swing * Math.PI) * 4.2, planted };
  };
  return { phase, blend: Math.min(1, elapsed / .12), near: step(phase), far: step(phase + .5) };
}

/** Representative bodies only. The existing roster and its rules remain data-driven. */
export function bodyForActor(heroId?: string, enemy = false): BodyArt {
  return BODY_ART[enemy ? 'shadow-guardian' : heroId === 'warden' ? 'guardian-variant' : 'guardian'];
}

/** Every key follows simulation pose time, including pause and slow frames. */
export function selectActorPose(actor: Pick<Actor, 'pose' | 'poseTime'>, windup: number, enemy = false, weaponKind: 'blade' | 'staff' = 'blade'): ActorPoseId {
  switch (actor.pose) {
    case 'walk': return enemy ? (Math.floor(actor.poseTime / .18) % 2 ? 'walk-b' : 'walk-a') : sampleWalkCycle(actor.poseTime).phase < .5 ? 'walk-a' : 'walk-b';
    // Enemy damage happens when its warning ends. Never add a second windup here.
    case 'attack': return enemy ? 'strike' : actor.poseTime < windup ? 'windup' : weaponKind === 'staff' ? 'cast' : 'strike';
    case 'skill': return enemy ? 'windup' : 'cast';
    case 'dodge': return 'dodge';
    case 'hit': return 'recoil';
    case 'dead': return 'defeated';
    default: return 'idle';
  }
}

export function weaponAngle(pose: ActorPoseId, kind: 'blade' | 'staff'): number {
  if (kind === 'staff') return pose === 'windup' ? -0.5 : pose === 'strike' ? 0.9 : pose === 'dodge' ? -0.48 : pose === 'cast' ? 0.24 : -0.08;
  const angles: Record<ActorPoseId, number> = { idle: -0.2, 'walk-a': -0.34, 'walk-b': 0.12, windup: -0.75, strike: 1.18, cast: -0.2, dodge: -0.54, recoil: 0.18, defeated: 0 };
  return angles[pose];
}

export function preloadActorArt(scene: Phaser.Scene, baseUrl: string): void {
  for (const asset of ACTOR_TEXTURE_ASSETS) scene.load.image(asset.key, baseUrl + asset.file);
}

function addFrame(texture: Phaser.Textures.Texture, name: string, value: ArtFrame): void {
  const rect = value.rect;
  const frame = texture.add(name, 0, rect.x, rect.y, rect.width, rect.height);
  if (!frame) throw new Error('Duplicate actor frame: ' + name);
  frame.setTrim(value.source.width, value.source.height, value.trim.x, value.trim.y, value.trim.width, value.trim.height);
}

/** Phaser retains the original cell size while sampling only the measured crop. */
export function registerActorFrames(scene: Phaser.Scene): void {
  for (const body of Object.values(BODY_ART)) {
    const texture = scene.textures.get(body.texture);
    for (const [pose, frame] of Object.entries(body.frames)) {
      addFrame(texture, pose, frame);
      const hand = frame.handRect;
      if (!texture.add('hand-' + pose, 0, hand.x, hand.y, hand.width, hand.height)) throw new Error('Duplicate actor hand: ' + pose);
    }
    const walk = WALK_ART[body.id];
    if (walk) {
      const idle = body.frames.idle, height = walk.torsoBottom - idle.rect.y;
      addFrame(texture, 'walk-torso', { ...idle, rect: { ...idle.rect, height }, trim: { ...idle.trim, height } });
      for (const id of ['near', 'far'] as const) {
        const rect = walk[id].rect;
        if (!texture.add('walk-' + id, 0, rect.x, rect.y, rect.width, rect.height)) throw new Error('Duplicate walk leg: ' + id);
      }
    }
  }
  for (const weapon of Object.values(WEAPON_ART)) addFrame(scene.textures.get(weapon.texture), weapon.frame, weapon);
}

export function actorArtReady(scene: Phaser.Scene): boolean {
  return ACTOR_TEXTURE_ASSETS.every(asset => scene.textures.exists(asset.key));
}
