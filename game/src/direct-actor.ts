import { applyAccent, type ActorAccent } from './actor-accent.js';
import type Phaser from 'phaser';
import { getWeapon, type Actor, type GameState } from './core.js';
import { project } from './assets.js';
import { advanceLocomotion, selectActorPose, weaponAngle, WEAPON_ART, type LocomotionState, type ArtPoint } from './actor-assets.js';
import { directClips, directFrame, heldBowFrames, type DirectClipId } from './direct-art.js';
import { ActorGroundShadow } from './scenery-light.js';

export interface DirectActorDiagnostics {
  actorId: string; bodyId: string; bodyTexture: string; bodyFrame: string; pose: string; sourcePose: string;
  weaponId: string; weaponTexture: string; weaponFrame: string; mirrored: boolean; weaponFront: boolean; weaponVisible: boolean;
  trimmed: boolean; order: { body: number; weapon: number; hand: number }; worldHand: ArtPoint; worldGrip: ArtPoint; worldFoot: ArtPoint; rootPoint: ArtPoint; gait: null;
  direct: { clip: DirectClipId; frame: number; bakedWeapon: boolean; costume: string; scale: number; bodyHeight: number; action: Actor['action']; time: number; walkPhase: number; distance: number };
}
/** Whole authored frames. No cut body parts, retargeter or second animation clock. */
export class DirectActor {
  readonly root: Phaser.GameObjects.Container;
  private readonly puppet: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly weapon: Phaser.GameObjects.Image;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly shadow: ActorGroundShadow;
  private motion: LocomotionState | null = null;
  private sample: DirectActorDiagnostics | null = null;
  constructor(scene: Phaser.Scene) {
    this.body = scene.add.image(0, 0, 'direct-forest-base', '0');
    this.weapon = scene.add.image(0, 0, WEAPON_ART.blade.texture, WEAPON_ART.blade.frame);
    this.hand = scene.add.image(0, 0, 'direct-forest-base', 'hand-0');
    this.puppet = scene.add.container(0, 0, [this.body, this.weapon, this.hand]);
    this.shadow = new ActorGroundShadow(scene);
    this.root = scene.add.container(0, 0, [this.shadow.root, this.puppet]);
  }
  update(actor: Actor, state: GameState, _player: boolean): void {
    this.puppet.setRotation(0); // Sample the authored frame before this render's local accent.
    const weapon = getWeapon(state), costume = state.progress.costumes?.[state.activeHeroId] ?? 'forest';
    if (weapon.kind==='mirror') throw Error('Mirror requires the registered factory actor');
    this.motion = advanceLocomotion(this.motion, actor, state.time, actor.pose === 'walk');
    const action = actor.action, ranged = !!action && (actor.pose === 'attack' || actor.pose === 'skill');
    const pose = selectActorPose(actor, weapon.windup, false, weapon.kind === 'bow' ? 'staff' : weapon.kind);
    let frameIndex: number = ({ idle: 0, 'walk-a': 1, 'walk-b': 2, windup: 3, strike: 4, cast: 5, dodge: 6, recoil: 7, defeated: 8 } as const)[pose];
    if (actor.pose === 'walk') frameIndex = this.motion.phase < .5 ? 1 : 2;
    const suffix = action?.clip === 'cast' ? 'cast' : weapon.appearance === 'composite' ? 'composite' : 'bow';
    const clipId: DirectClipId = ranged ? `${costume}-${suffix}` : `${costume}-base`;
    const clip = directClips[clipId];
    if (ranged) frameIndex = directFrame(actor.poseTime, action!.windup, action!.cycle);
    const frame = clip.frames[frameIndex]!, [fx, fy] = frame.foot, [, , width, height] = frame.rect;
    const scale = 116 / clip.bodyHeight, at = project(actor.x, actor.y), face = project((action?.direction ?? actor.facing).x, (action?.direction ?? actor.facing).y), mirror = face.x < 0 ? -1 : 1;
    this.root.setPosition(at.x, at.y).setDepth(at.y + .5).setName('actor-' + actor.id).setAlpha(actor.hp > 0 ? 1 : .58);
    this.puppet.setScale(mirror, 1);
    this.body.setTexture(clip.texture, String(frameIndex)).setOrigin(fx / width, fy / height).setPosition(0, 0).setScale(scale).setRotation(0);
    this.weapon.setVisible(!ranged && actor.hp > 0); this.hand.setVisible(!ranged && actor.hp > 0);
    let handPoint = { x: 0, y: 0 }, gripPoint = { x: 0, y: 0 };
    if (!ranged && 'hand' in frame) {
      const [hx, hy] = frame.hand; handPoint = { x: (hx - fx) * scale, y: (hy - fy) * scale };
      this.hand.setTexture(clip.texture, 'hand-' + frameIndex).setOrigin(.5).setPosition(handPoint.x, handPoint.y).setScale(scale);
      if (weapon.kind === 'bow') {
        const variant = weapon.appearance === 'composite' ? 1 : 0, held = heldBowFrames[variant];
        this.weapon.setTexture('direct-held-bows', String(variant)).setOrigin(held.grip[0] / 96, held.grip[1] / 256).setScale(.42).setRotation(-.08);
      } else {
        const held = WEAPON_ART[weapon.kind];
        this.weapon.setTexture(held.texture, held.frame).setOrigin(held.grip.x / held.source.width, held.grip.y / held.source.height).setScale(held.scale).setRotation(weaponAngle(pose, weapon.kind));
      }
      this.weapon.setPosition(handPoint.x, handPoint.y);
      // The visible authored fist covers the independently carried item's grip.
      this.puppet.bringToTop(this.hand);
      const matrix = this.weapon.getWorldTransformMatrix();
      gripPoint = matrix.transformPoint(0, 0);
    }
    this.shadow.update([this.body, this.weapon, this.hand], mirror < 0);
    const worldFoot = this.body.getWorldTransformMatrix().transformPoint(fx - this.body.displayOriginX, fy - this.body.displayOriginY);
    const worldHand = { x: at.x + handPoint.x * mirror, y: at.y + handPoint.y };
    this.sample = { actorId: actor.id, bodyId: 'direct-' + costume, bodyTexture: clip.texture, bodyFrame: String(frameIndex), pose, sourcePose: pose,
      weaponId: weapon.kind, weaponTexture: this.weapon.texture.key, weaponFrame: String(this.weapon.frame.name), mirrored: mirror < 0, weaponFront: true, weaponVisible: this.weapon.visible,
      trimmed: this.body.frame.trimmed, order: { body: this.puppet.list.indexOf(this.body), weapon: this.puppet.list.indexOf(this.weapon), hand: this.puppet.list.indexOf(this.hand) },
      worldFoot, rootPoint: at, worldHand, worldGrip: gripPoint, gait: null,
      direct: { clip: clipId, frame: frameIndex, bakedWeapon: ranged, costume, scale, bodyHeight: clip.bodyHeight, action: action ? structuredClone(action) : undefined, time: actor.poseTime, walkPhase: this.motion.phase, distance: this.motion.distance } };
  }
  diagnostics(): DirectActorDiagnostics { return this.sample!; }
  feedback(accent: ActorAccent): void {
    applyAccent(this.puppet, [this.body, this.hand, this.weapon], accent);
    if (!this.sample) return;
    const angle = this.puppet.rotation, c = Math.cos(angle), s = Math.sin(angle), at = this.sample.rootPoint;
    for (const key of ['worldHand', 'worldGrip', 'worldFoot'] as const) {
      const p = this.sample[key], x = p.x - at.x, y = p.y - at.y;
      this.sample[key] = { x: at.x + x * c - y * s, y: at.y + x * s + y * c };
    }
  }
  destroy(): void { this.root.destroy(true); }
}
