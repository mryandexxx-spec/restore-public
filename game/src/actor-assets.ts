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
export interface WalkLegArt { readonly upper: ArtRect; readonly lower: ArtRect; readonly hip: ArtPoint; readonly knee: ArtPoint; readonly sole: ArtPoint }
export interface WalkArt { readonly torsoBottom: number; readonly near: WalkLegArt; readonly far: WalkLegArt }
export interface WalkStep { readonly phase: number; readonly travel: number; readonly lift: number; readonly planted: boolean }
export interface WalkCycle { readonly phase: number; readonly near: WalkStep; readonly far: WalkStep }
export interface WalkLegPose { readonly upperRotation: number; readonly lowerRotation: number; readonly hipOffset: ArtPoint; readonly lift: number }
export interface LocomotionState {
  readonly point: ArtPoint; readonly time: number; readonly phase: number; readonly distance: number;
  readonly speed: number; readonly blend: number; readonly walking: boolean; readonly run: number;
  readonly strideWorld: number; readonly stance: number; readonly reset: boolean;
}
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

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smooth = (value: number): number => { const t = clamp01(value); return t * t * (3 - 2 * t); };

export function locomotionProfile(speed: number): { run: number; strideWorld: number; stance: number } {
  const run = smooth((speed - 110) / 100);
  // About one cycle/second at small-stick travel, rising to a compact 1.6 Hz
  // jog. Slower precision movement keeps slowing; distance still owns phase.
  const cadence = speed <= 110 ? speed / 96 : 110 / 96 + (1.6 - 110 / 96) * run;
  const strideWorld = speed > .001 ? speed / cadence : 96;
  const stance = run <= .5 ? .52 : .52 - .08 * (run - .5) * 2;
  return { run, strideWorld, stance };
}

/** Read actual simulation displacement. Render rate and idle time cannot add steps. */
export function advanceLocomotion(previous: LocomotionState | null, point: ArtPoint, time: number, walking: boolean): LocomotionState {
  const dt = previous ? time - previous.time : 0;
  const travelled = previous ? Math.hypot(point.x - previous.point.x, point.y - previous.point.y) : 0;
  const reset = !previous || dt < 0 || travelled > Math.max(80, Math.max(0, dt) * 900);
  if (!previous || reset) return { point: { x: point.x, y: point.y }, time, phase: .6, distance: 0, speed: 0, blend: 0, walking: false, run: 0, strideWorld: 96, stance: .52, reset: true };
  if (dt <= 0) return { ...previous, reset: false };
  walking = walking && travelled > .0001;
  const speed = walking ? travelled / dt : 0;
  const { run, strideWorld, stance } = walking ? locomotionProfile(speed) : previous;
  const phase = walking ? ((previous.walking ? previous.phase : .6) + travelled / strideWorld) % 1 : previous.phase;
  const blend = walking ? Math.min(1, previous.blend + dt / .12) : Math.max(0, previous.blend - dt / .12);
  return { point: { x: point.x, y: point.y }, time, phase, distance: previous.distance + (walking ? travelled : 0), speed, blend, walking, run, strideWorld, stance, reset: false };
}

/** Phase comes from travelled distance. Faster travel has a shorter support duty. */
export function sampleWalkCycle(phase: number, stance = .52, lift = 2): WalkCycle {
  phase = ((phase % 1) + 1) % 1;
  const step = (value: number): WalkStep => {
    const p = value % 1, planted = p < stance;
    if (planted) return { phase: p, travel: 1 - 2 * p / stance, lift: 0, planted };
    const swing = (p - stance) / (1 - stance), eased = smooth(swing);
    return { phase: p, travel: -1 + 2 * eased, lift: Math.sin(swing * Math.PI) * lift, planted };
  };
  return { phase, near: step(phase), far: step(phase + .5) };
}

/** Small rotations relative to each leg's own authored angles; no reach chase. */
export function sampleWalkLeg(step: WalkStep, run: number, axis: ArtPoint, blend: number): WalkLegPose {
  const profile = .4 + .6 * Math.min(1, Math.abs(axis.x)), swing = step.lift / (2 + run);
  const upperRotation = -step.travel * (.14 + .035 * run) * profile * blend;
  const lowerRotation = Math.max(-.24, Math.min(.24, -step.travel * (.055 + .02 * run) * profile + swing * (.12 + .07 * run))) * blend;
  const lift = step.lift * blend;
  return { upperRotation, lowerRotation, lift, hipOffset: {
    x: axis.x * step.travel * (1 + .5 * run) * blend,
    y: axis.y * step.travel * (2 + run) * blend - lift
  } };
}

/** Representative bodies only. The existing roster and its rules remain data-driven. */
export function bodyForActor(heroId?: string, enemy = false): BodyArt {
  return BODY_ART[enemy ? 'shadow-guardian' : heroId === 'warden' ? 'guardian-variant' : 'guardian'];
}

/** Every key follows simulation pose time, including pause and slow frames. */
export function selectActorPose(actor: Pick<Actor, 'pose' | 'poseTime'>, windup: number, enemy = false, weaponKind: 'blade' | 'staff' = 'blade'): ActorPoseId {
  switch (actor.pose) {
    case 'walk': return Math.floor(actor.poseTime / (enemy ? .18 : .34)) % 2 ? 'walk-b' : 'walk-a';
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

export function preloadActorArt(scene: Phaser.Scene, baseUrl: string, assets = ACTOR_TEXTURE_ASSETS): void {
  for (const asset of assets) scene.load.image(asset.key, baseUrl + asset.file);
}

function addFrame(texture: Phaser.Textures.Texture, name: string, value: ArtFrame): void {
  const rect = value.rect;
  const frame = texture.add(name, 0, rect.x, rect.y, rect.width, rect.height);
  if (!frame) throw new Error('Duplicate actor frame: ' + name);
  frame.setTrim(value.source.width, value.source.height, value.trim.x, value.trim.y, value.trim.width, value.trim.height);
}

/** Phaser retains the original cell size while sampling only the measured crop. */
export function registerActorFrames(scene: Phaser.Scene, assets = ACTOR_TEXTURE_ASSETS): void {
  const keys = new Set(assets.map(asset => asset.key));
  for (const body of Object.values(BODY_ART)) {
    if (!keys.has(body.texture)) continue;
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
        for (const part of ['upper', 'lower'] as const) {
          const rect = walk[id][part];
          if (!texture.add('walk-' + id + '-' + part, 0, rect.x, rect.y, rect.width, rect.height)) throw new Error('Duplicate walk leg: ' + id + '/' + part);
        }
      }
    }
  }
  for (const weapon of Object.values(WEAPON_ART)) if (keys.has(weapon.texture)) addFrame(scene.textures.get(weapon.texture), weapon.frame, weapon);
}

export function actorArtReady(scene: Phaser.Scene, assets = ACTOR_TEXTURE_ASSETS): boolean {
  return assets.every(asset => scene.textures.exists(asset.key));
}
