import { obscuresHero } from './encounter-art-model.js';
import { applyAccent, type ActorAccent } from './actor-accent.js';
import type Phaser from 'phaser';
import { advanceLocomotion, type LocomotionState } from './actor-assets.js';
import { project } from './assets.js';
import { getWeapon, type Actor, type GameState } from './core.js';
import { factoryItems, factoryOutfit, isFactoryHero } from './factory-content.js';
import { factoryFrames } from './factory-frames.js';
import { ActorGroundShadow } from './scenery-light.js';

export function registerFactory(scene: Phaser.Scene, keys: string[]): void {
  for (const key of keys) {
    const clips = factoryFrames[key];
    if (!scene.textures.exists(key)) throw new Error('Не удалось загрузить ' + key);
    const atlas = scene.textures.get(key);
    for (const [clip, frames] of Object.entries(clips)) frames.forEach(([x, y, w, h], i) => { if (!atlas.has(clip + i)) atlas.add(clip + i, 0, x, y, w, h); });
  }
}
function drawLayer(sprite: Phaser.GameObjects.Image, key: string, clip: string, i: number): void {
  const [, , w, h, fx, fy] = factoryFrames[key][clip][i];
  sprite.setTexture(key, clip + i).setOrigin(fx / w, fy / h);
}
export interface FactoryDiagnostics {
  actorId: string; bodyId: string; pose: string; weaponId: string; mirrored: boolean; weaponFront: boolean;
  factory: { hero: string; outfit: string; item: string; clip: string; frame: number; held: boolean };
}
export class FactoryActor {
  readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly item: Phaser.GameObjects.Image;
  private readonly figure: Phaser.GameObjects.Container;
  private readonly shadow: ActorGroundShadow;
  private motion: LocomotionState | null = null;
  private sample!: FactoryDiagnostics;
  private deathStart: number | undefined;
  constructor(private readonly scene: Phaser.Scene) {
    this.body = scene.add.image(0, 0, '__DEFAULT');
    this.item = scene.add.image(0, 0, '__DEFAULT');
    this.shadow = new ActorGroundShadow(scene);
    this.figure = scene.add.container(0, 0, [this.body, this.item]);
    this.root = scene.add.container(0, 0, [this.shadow.root, this.figure]);
  }
  update(actor: Actor, state: GameState): void {
    const hero = state.activeHeroId;
    if (!isFactoryHero(hero)) throw new Error('Неизвестный герой фабрики');
    const outfit = factoryOutfit(hero, state.progress.costumes?.[hero] ?? 'forest')[0];
    const weapon = getWeapon(state), item = factoryItems[weapon.id], action = actor.action;
    const prefix = 'factory-' + hero + '-', bodyKey = prefix + outfit, itemKey = prefix + item.layer;
    this.motion = advanceLocomotion(this.motion, actor, state.time, actor.pose === 'walk' || actor.pose === 'dodge');
    let clip = 'idle', index = Math.floor(actor.poseTime * 25);
    if (actor.pose !== 'dead') this.deathStart = undefined;
    if (action) {
      clip = action.clip;
      // The simulation owns both the gesture clock and projectile release.
      const phase = (actor.poseTime+(action.clip==='sword'?1e-8:0)) % action.cycle;
      index = phase < action.windup - 1e-8
        ? Math.floor(phase / action.windup * item.release)
        : item.release + Math.floor(Math.max(0, phase - action.windup + 1e-8) * (action.clip==='sword'?(item.frames-item.release)/(action.cycle-action.windup):item.fps));
    } else if ((state.heroCombat[hero]!.parryUntil??0)>state.tick) {
      clip='sword';index=5;
    } else if (actor.pose === 'hit') {
      clip = 'hit';
      index = Math.floor(actor.poseTime / Math.max(.001, actor.poseRemaining + actor.poseTime) * 17);
    } else if (actor.pose === 'dead') {
      clip = 'death';
      // Combat time freezes on the result screen. Only the falling pose continues.
      this.deathStart ??= this.scene.time.now;
      index = Math.floor((this.scene.time.now - this.deathStart) * .025);
    } else if (actor.pose === 'walk' || actor.pose === 'dodge') {
      clip = 'walk';
      index = Math.floor(this.motion.phase * factoryFrames[bodyKey][clip].length);
    }
    const length = factoryFrames[bodyKey][clip].length;
    index = clip === 'idle' ? index % length : Math.min(length - 1, index);
    const facing = action?.direction ?? actor.facing, mirrored = project(facing.x, facing.y).x < 0;
    const foot = project(actor.x, actor.y);
    let depth=foot.y+.5;
    for(const enemy of state.enemies)if(obscuresHero(enemy,actor))
      depth=Math.max(depth,project(enemy.x,enemy.y).y+1);
    this.root.setPosition(foot.x, foot.y).setDepth(depth);
    this.figure.setScale(mirrored ? -1 : 1, 1);
    drawLayer(this.body, bodyKey, clip, index);
    const held = !!factoryFrames[itemKey][clip];
    this.item.setVisible(held);
    if (held) drawLayer(this.item, itemKey, clip, index);
    this.shadow.update([this.body, this.item], mirrored);
    this.sample = { actorId: actor.id, bodyId: bodyKey, pose: actor.pose, weaponId: weapon.id, mirrored, weaponFront: held,
      factory: { hero, outfit, item: item.layer, clip, frame: index, held } };
  }
  diagnostics(): FactoryDiagnostics { return this.sample; }
  feedback(accent: ActorAccent): void { applyAccent(this.figure, [this.body, this.item], accent); }
  destroy(): void { this.root.destroy(true); }
}
