import type Phaser from 'phaser';
import { getWeapon, type Actor, type GameState } from './core.js';
import { project } from './assets.js';
import { BODY_ART, WEAPON_ART, WALK_ART, bodyForActor, selectActorPose, sampleWalkCycle, weaponAngle, type BodyArt, type ActorPoseId, type ArtPoint, type WalkArt, type WalkCycle, type WalkLegId } from './actor-assets.js';
import { ActorGroundShadow } from './scenery-light.js';

export interface PaintedWalkLegDiagnostics {
  id: WalkLegId; frame: string; visible: boolean; planted: boolean; phase: number; lift: number;
  worldHip: ArtPoint; worldSole: ArtPoint; groundPoint: ArtPoint;
}

export interface PaintedActorDiagnostics {
  actorId: string; bodyId: string; bodyTexture: string; bodyFrame: string; pose: ActorPoseId; sourcePose: ActorPoseId;
  weaponId: 'blade' | 'staff'; weaponTexture: string; weaponFrame: string;
  mirrored: boolean; weaponFront: boolean; weaponVisible: boolean; trimmed: boolean;
  order: { body: number; weapon: number; hand: number };
  worldHand: ArtPoint; worldGrip: ArtPoint; worldFoot: ArtPoint; rootPoint: ArtPoint;
  gait: { phase: number; blend: number; legs: PaintedWalkLegDiagnostics[] } | null;
}

/** Images have no physics. A foot-root puppet mirrors all attachments together. */
export class PaintedActor {
  readonly root: Phaser.GameObjects.Container;
  private readonly puppet: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly legNear: Phaser.GameObjects.Image;
  private readonly legFar: Phaser.GameObjects.Image;
  private readonly weapon: Phaser.GameObjects.Image;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly health: Phaser.GameObjects.Graphics;
  private readonly groundShadow: ActorGroundShadow;
  private bodyArt: BodyArt = BODY_ART.guardian;
  private pose: ActorPoseId = 'idle';
  private sourcePose: ActorPoseId = 'idle';
  private walk: { rig: WalkArt; cycle: WalkCycle; ground: Record<WalkLegId, ArtPoint> } | null = null;
  private weaponId: 'blade' | 'staff' = 'blade';
  private front = true;
  private actorId = '';

  constructor(scene: Phaser.Scene) {
    this.groundShadow = new ActorGroundShadow(scene);
    this.body = scene.add.image(0, 0, BODY_ART.guardian.texture, 'idle');
    this.legNear = scene.add.image(0, 0, BODY_ART.guardian.texture, 'walk-near').setVisible(false);
    this.legFar = scene.add.image(0, 0, BODY_ART.guardian.texture, 'walk-far').setVisible(false);
    this.weapon = scene.add.image(0, 0, WEAPON_ART.blade.texture, WEAPON_ART.blade.frame);
    this.hand = scene.add.image(0, 0, BODY_ART.guardian.texture, 'hand-idle');
    this.puppet = scene.add.container(0, 0, [this.legFar, this.legNear, this.body, this.weapon, this.hand]);
    this.root = scene.add.container(0, 0, [this.groundShadow.root, this.puppet]);
    this.health = scene.add.graphics().setDepth(11000);
  }

  update(actor: Actor, state: GameState, player: boolean): void {
    this.actorId = actor.id;
    this.bodyArt = bodyForActor(actor.heroId, !player);
    const equipment = player ? getWeapon(state) : state.content.weapons[0]!;
    this.weaponId = equipment.kind;
    this.pose = selectActorPose(actor, equipment.windup, !player, this.weaponId);
    const rig = actor.pose === 'walk' ? WALK_ART[this.bodyArt.id] : undefined;
    this.sourcePose = rig ? 'idle' : this.pose;
    const frame = this.bodyArt.frames[this.sourcePose], weapon = WEAPON_ART[this.weaponId];
    const at = project(actor.x, actor.y), face = project(actor.facing.x, actor.facing.y);
    const alive = actor.hp > 0;
    this.root.setPosition(at.x, at.y).setDepth(at.y + 0.5).setName('actor-' + actor.id).setAlpha(alive ? 1 : 0.58);
    this.puppet.setScale(face.x < 0 ? -1 : 1, 1);
    // setTrim preserves realWidth/realHeight, so origins use original source cells.
    this.body.setTexture(this.bodyArt.texture, rig ? 'walk-torso' : this.sourcePose)
      .setOrigin(frame.foot.x / frame.source.width, frame.foot.y / frame.source.height)
      .setScale(this.bodyArt.scale).setFlipX(false).clearTint();
    const handX = (frame.hand.x - frame.foot.x) * this.bodyArt.scale;
    const handY = (frame.hand.y - frame.foot.y) * this.bodyArt.scale;
    const sourceX = frame.rect.x - frame.trim.x, sourceY = frame.rect.y - frame.trim.y;
    const patchGripX = sourceX + frame.hand.x - frame.handRect.x;
    const patchGripY = sourceY + frame.hand.y - frame.handRect.y;
    this.hand.setTexture(this.bodyArt.texture, 'hand-' + this.sourcePose)
      .setOrigin(patchGripX / frame.handRect.width, patchGripY / frame.handRect.height)
      .setPosition(handX, handY).setScale(this.bodyArt.scale).setVisible(alive);
    this.weapon.setTexture(weapon.texture, weapon.frame)
      .setOrigin(weapon.grip.x / weapon.source.width, weapon.grip.y / weapon.source.height)
      .setScale(weapon.scale * this.bodyArt.scale / BODY_ART.guardian.scale)
      .setPosition(handX, handY).setRotation(weaponAngle(this.sourcePose, this.weaponId) + (rig ? Math.sin(sampleWalkCycle(actor.poseTime).phase * Math.PI * 2) * .07 : 0))
      .setFlipX(false).setVisible(alive);
    this.front = face.y >= 0 || this.pose === 'windup' || this.pose === 'strike' || this.pose === 'cast';
    if (this.front) this.puppet.moveAbove(this.weapon, this.body);
    else this.puppet.moveBelow(this.weapon, this.body);
    this.puppet.bringToTop(this.hand);
    this.walk = null;
    this.legNear.setVisible(!!rig); this.legFar.setVisible(!!rig);
    if (rig) {
      const cycle = sampleWalkCycle(actor.poseTime), length = Math.hypot(face.x, face.y) || 1;
      // The torso keeps its authored facing. Only the foot trajectory follows
      // the projected movement axis; left-facing is applied by the shared puppet.
      const axis = { x: Math.abs(face.x) / length, y: face.y / length * .45 };
      const ground = { near: { x: 0, y: 0 }, far: { x: 0, y: 0 } };
      for (const id of ['far', 'near'] as const) {
        const leg = id === 'near' ? this.legNear : this.legFar, art = rig[id], step = cycle[id], scale = this.bodyArt.scale;
        const hip = { x: (art.hip.x - frame.foot.x) * scale, y: (art.hip.y - frame.foot.y) * scale };
        const authored = { x: (art.sole.x - frame.foot.x) * scale, y: (art.sole.y - frame.foot.y) * scale };
        const stride = 15 * cycle.blend * step.travel;
        ground[id] = { x: authored.x * (1 - .84 * cycle.blend) + axis.x * stride, y: authored.y + axis.y * stride };
        const target = { x: ground[id].x - hip.x, y: ground[id].y - step.lift * cycle.blend - hip.y };
        const original = { x: (art.sole.x - art.hip.x) * scale, y: (art.sole.y - art.hip.y) * scale };
        // Stretch the leg's length only. The shoe width must not inflate as the
        // foot reaches forward or recedes along the projected ground plane.
        const scaleY = Math.sqrt(Math.max(1, target.x * target.x + target.y * target.y - original.x * original.x)) / (art.sole.y - art.hip.y);
        const rotation = Math.atan2(target.y, target.x) - Math.atan2((art.sole.y - art.hip.y) * scaleY, original.x);
        leg.setTexture(this.bodyArt.texture, 'walk-' + id)
          .setOrigin((art.hip.x - art.rect.x) / art.rect.width, (art.hip.y - art.rect.y) / art.rect.height)
          .setPosition(hip.x, hip.y).setScale(scale, scaleY).setRotation(rotation).setFlipX(false).clearTint();
      }
      this.walk = { rig, cycle, ground };
    }
    const feet = this.walk ? (['near', 'far'] as const).map(id => ({
      x: this.walk!.ground[id].x * this.puppet.scaleX, y: this.walk!.ground[id].y,
      weight: this.walk!.cycle[id].planted ? 1 : .16
    })) : undefined;
    this.groundShadow.update([this.legFar, this.legNear, this.body, this.weapon, this.hand], this.puppet.scaleX < 0, feet);
    this.health.clear();
    if (!player && alive) {
      const ratio = Math.max(0, Math.min(1, actor.hp / actor.maxHp));
      const color = state.enemies.find(enemy => enemy.id === actor.id)?.color ?? 0xb5b481;
      const idle = this.bodyArt.frames.idle;
      const top = at.y - (idle.foot.y - idle.trim.y) * this.bodyArt.scale - 14;
      this.health.fillStyle(0x142824, 0.95).fillRoundedRect(at.x - 34, top, 68, 9, 4)
        .fillStyle(color).fillRoundedRect(at.x - 31, top + 3, 62 * ratio, 3, 1.5);
    }
  }

  /** Read the actual independent image matrices after the current render update. */
  diagnostics(): PaintedActorDiagnostics {
    const frame = this.bodyArt.frames[this.sourcePose], weapon = WEAPON_ART[this.weaponId];
    const bodyMatrix = this.body.getWorldTransformMatrix();
    const weaponMatrix = this.weapon.getWorldTransformMatrix();
    const worldHand = bodyMatrix.transformPoint(frame.hand.x - this.body.displayOriginX, frame.hand.y - this.body.displayOriginY);
    const worldFoot = bodyMatrix.transformPoint(frame.foot.x - this.body.displayOriginX, frame.foot.y - this.body.displayOriginY);
    const worldGrip = weaponMatrix.transformPoint(weapon.grip.x - this.weapon.displayOriginX, weapon.grip.y - this.weapon.displayOriginY);
    return {
      actorId: this.actorId, bodyId: this.bodyArt.id, bodyTexture: this.body.texture.key, bodyFrame: String(this.body.frame.name), pose: this.pose, sourcePose: this.sourcePose,
      weaponId: this.weaponId, weaponTexture: this.weapon.texture.key, weaponFrame: String(this.weapon.frame.name),
      mirrored: this.puppet.scaleX < 0, weaponFront: this.front, weaponVisible: this.weapon.visible,
      trimmed: this.body.frame.trimmed,
      order: { body: this.puppet.list.indexOf(this.body), weapon: this.puppet.list.indexOf(this.weapon), hand: this.puppet.list.indexOf(this.hand) },
      worldHand: { x: worldHand.x, y: worldHand.y }, worldGrip: { x: worldGrip.x, y: worldGrip.y },
      worldFoot: { x: worldFoot.x, y: worldFoot.y }, rootPoint: { x: this.root.x, y: this.root.y },
      gait: this.walk ? {
        phase: this.walk.cycle.phase, blend: this.walk.cycle.blend,
        legs: (['near', 'far'] as const).map(id => {
          const image = id === 'near' ? this.legNear : this.legFar, art = this.walk!.rig[id], step = this.walk!.cycle[id];
          const matrix = image.getWorldTransformMatrix();
          const hip = matrix.transformPoint(art.hip.x - art.rect.x - image.displayOriginX, art.hip.y - art.rect.y - image.displayOriginY);
          const sole = matrix.transformPoint(art.sole.x - art.rect.x - image.displayOriginX, art.sole.y - art.rect.y - image.displayOriginY);
          const ground = this.walk!.ground[id];
          return { id, frame: String(image.frame.name), visible: image.visible, planted: step.planted, phase: step.phase, lift: step.lift * this.walk!.cycle.blend,
            worldHip: { x: hip.x, y: hip.y }, worldSole: { x: sole.x, y: sole.y },
            groundPoint: { x: this.root.x + ground.x * this.puppet.scaleX, y: this.root.y + ground.y } };
        })
      } : null
    };
  }

  destroy(): void { this.root.destroy(true); this.health.destroy(); }
}
