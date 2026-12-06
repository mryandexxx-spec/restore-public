import type Phaser from 'phaser';
import { getWeapon, type Actor, type GameState } from './core.js';
import { project } from './assets.js';
import { BODY_ART, WEAPON_ART, bodyForActor, selectActorPose, weaponAngle, type BodyArt, type ActorPoseId, type ArtPoint } from './actor-assets.js';
import { paintActorGroundShadow } from './scenery-light.js';

export interface PaintedActorDiagnostics {
  actorId: string; bodyId: string; bodyTexture: string; bodyFrame: string; pose: ActorPoseId;
  weaponId: 'blade' | 'staff'; weaponTexture: string; weaponFrame: string;
  mirrored: boolean; weaponFront: boolean; weaponVisible: boolean; trimmed: boolean;
  order: { body: number; weapon: number; hand: number };
  worldHand: ArtPoint; worldGrip: ArtPoint; worldFoot: ArtPoint; rootPoint: ArtPoint;
}

/** Images have no physics. A foot-root puppet mirrors all attachments together. */
export class PaintedActor {
  readonly root: Phaser.GameObjects.Container;
  private readonly puppet: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly weapon: Phaser.GameObjects.Image;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly health: Phaser.GameObjects.Graphics;
  private bodyArt: BodyArt = BODY_ART.guardian;
  private pose: ActorPoseId = 'idle';
  private weaponId: 'blade' | 'staff' = 'blade';
  private front = true;
  private actorId = '';

  constructor(scene: Phaser.Scene) {
    const shadow = scene.add.graphics().setName('actor-ground-shadow');
    paintActorGroundShadow(shadow);
    this.body = scene.add.image(0, 0, BODY_ART.guardian.texture, 'idle');
    this.weapon = scene.add.image(0, 0, WEAPON_ART.blade.texture, WEAPON_ART.blade.frame);
    this.hand = scene.add.image(0, 0, BODY_ART.guardian.texture, 'hand-idle');
    this.puppet = scene.add.container(0, 0, [this.body, this.weapon, this.hand]);
    this.root = scene.add.container(0, 0, [shadow, this.puppet]);
    this.health = scene.add.graphics().setDepth(11000);
  }

  update(actor: Actor, state: GameState, player: boolean): void {
    this.actorId = actor.id;
    this.bodyArt = bodyForActor(actor.heroId, !player);
    const equipment = player ? getWeapon(state) : state.content.weapons[0]!;
    this.weaponId = equipment.kind;
    this.pose = selectActorPose(actor, equipment.windup, !player, this.weaponId);
    const frame = this.bodyArt.frames[this.pose], weapon = WEAPON_ART[this.weaponId];
    const at = project(actor.x, actor.y), face = project(actor.facing.x, actor.facing.y);
    const alive = actor.hp > 0;
    this.root.setPosition(at.x, at.y).setDepth(at.y + 0.5).setName('actor-' + actor.id).setAlpha(alive ? 1 : 0.58);
    this.puppet.setScale(face.x < 0 ? -1 : 1, 1);
    // setTrim preserves realWidth/realHeight, so origins use original source cells.
    this.body.setTexture(this.bodyArt.texture, this.pose)
      .setOrigin(frame.foot.x / frame.source.width, frame.foot.y / frame.source.height)
      .setScale(this.bodyArt.scale).setFlipX(false).clearTint();
    const handX = (frame.hand.x - frame.foot.x) * this.bodyArt.scale;
    const handY = (frame.hand.y - frame.foot.y) * this.bodyArt.scale;
    const sourceX = frame.rect.x - frame.trim.x, sourceY = frame.rect.y - frame.trim.y;
    const patchGripX = sourceX + frame.hand.x - frame.handRect.x;
    const patchGripY = sourceY + frame.hand.y - frame.handRect.y;
    this.hand.setTexture(this.bodyArt.texture, 'hand-' + this.pose)
      .setOrigin(patchGripX / frame.handRect.width, patchGripY / frame.handRect.height)
      .setPosition(handX, handY).setScale(this.bodyArt.scale).setVisible(alive);
    this.weapon.setTexture(weapon.texture, weapon.frame)
      .setOrigin(weapon.grip.x / weapon.source.width, weapon.grip.y / weapon.source.height)
      .setScale(weapon.scale * this.bodyArt.scale / BODY_ART.guardian.scale)
      .setPosition(handX, handY).setRotation(weaponAngle(this.pose, this.weaponId))
      .setFlipX(false).setVisible(alive);
    this.front = face.y >= 0 || this.pose === 'windup' || this.pose === 'strike' || this.pose === 'cast';
    if (this.front) this.puppet.moveAbove(this.weapon, this.body);
    else this.puppet.moveBelow(this.weapon, this.body);
    this.puppet.bringToTop(this.hand);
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
    const frame = this.bodyArt.frames[this.pose], weapon = WEAPON_ART[this.weaponId];
    const bodyMatrix = this.body.getWorldTransformMatrix();
    const weaponMatrix = this.weapon.getWorldTransformMatrix();
    const worldHand = bodyMatrix.transformPoint(frame.hand.x - this.body.displayOriginX, frame.hand.y - this.body.displayOriginY);
    const worldFoot = bodyMatrix.transformPoint(frame.foot.x - this.body.displayOriginX, frame.foot.y - this.body.displayOriginY);
    const worldGrip = weaponMatrix.transformPoint(weapon.grip.x - this.weapon.displayOriginX, weapon.grip.y - this.weapon.displayOriginY);
    return {
      actorId: this.actorId, bodyId: this.bodyArt.id, bodyTexture: this.body.texture.key, bodyFrame: String(this.body.frame.name), pose: this.pose,
      weaponId: this.weaponId, weaponTexture: this.weapon.texture.key, weaponFrame: String(this.weapon.frame.name),
      mirrored: this.puppet.scaleX < 0, weaponFront: this.front, weaponVisible: this.weapon.visible,
      trimmed: this.body.frame.trimmed,
      order: { body: this.puppet.list.indexOf(this.body), weapon: this.puppet.list.indexOf(this.weapon), hand: this.puppet.list.indexOf(this.hand) },
      worldHand: { x: worldHand.x, y: worldHand.y }, worldGrip: { x: worldGrip.x, y: worldGrip.y },
      worldFoot: { x: worldFoot.x, y: worldFoot.y }, rootPoint: { x: this.root.x, y: this.root.y }
    };
  }

  destroy(): void { this.root.destroy(true); this.health.destroy(); }
}
