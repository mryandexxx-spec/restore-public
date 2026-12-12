import { applyAccent, type ActorAccent } from './actor-accent.js';
import type Phaser from 'phaser';
import { getWeapon, type Actor, type GameState } from './core.js';
import { project } from './assets.js';
import { BODY_ART, WEAPON_ART, WALK_ART, advanceLocomotion, bodyForActor, selectActorPose, sampleWalkCycle, sampleWalkLeg, weaponAngle, type BodyArt, type ActorPoseId, type ArtPoint, type LocomotionState, type WalkArt, type WalkCycle, type WalkLegId } from './actor-assets.js';
import { ActorGroundShadow } from './scenery-light.js';

export interface PaintedWalkLegDiagnostics {
  id: WalkLegId; upperFrame: string; lowerFrame: string; visible: boolean;
  /** Apparent contact timing. This bounded 2D gait does not lock feet to the world. */
  planted: boolean; phase: number; lift: number; supportId: number;
  worldHip: ArtPoint; worldUpperKnee: ArtPoint; worldKnee: ArtPoint; worldSole: ArtPoint; groundPoint: ArtPoint;
  upperScale: ArtPoint; lowerScale: ArtPoint; upperRotation: number; lowerRotation: number;
}

export interface PaintedActorDiagnostics {
  actorId: string; bodyId: string; bodyTexture: string; bodyFrame: string; pose: ActorPoseId; sourcePose: ActorPoseId;
  weaponId: 'blade' | 'staff'; weaponTexture: string; weaponFrame: string;
  mirrored: boolean; weaponFront: boolean; weaponVisible: boolean; trimmed: boolean;
  order: { body: number; weapon: number; hand: number };
  /** worldFoot is the original body's calibration anchor; walking soles are below. */
  worldHand: ArtPoint; worldGrip: ArtPoint; worldFoot: ArtPoint; rootPoint: ArtPoint;
  gait: {
    phase: number; blend: number; moving: boolean; style: 'walk' | 'jog'; speed: number; distance: number;
    strideWorld: number; stance: number; contactMode: 'relative'; worldPinned: false; legs: PaintedWalkLegDiagnostics[];
  } | null;
}

type LegImages = { upper: Phaser.GameObjects.Image; lower: Phaser.GameObjects.Image };
type FootContact = { phase: number; planted: boolean; supportId: number };
type LegSample = { ground: ArtPoint; planted: boolean; lift: number; supportId: number };
const ids = ['near', 'far'] as const;
const rotate = (point: ArtPoint, angle: number): ArtPoint => ({ x: point.x * Math.cos(angle) - point.y * Math.sin(angle), y: point.x * Math.sin(angle) + point.y * Math.cos(angle) });

/** Images have no physics. This presentation rig reads authoritative movement. */
export class PaintedActor {
  readonly root: Phaser.GameObjects.Container;
  private readonly puppet: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly legs: Record<WalkLegId, LegImages>;
  private readonly weapon: Phaser.GameObjects.Image;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly health: Phaser.GameObjects.Graphics;
  private readonly groundShadow: ActorGroundShadow;
  private bodyArt: BodyArt = BODY_ART.guardian;
  private pose: ActorPoseId = 'idle';
  private sourcePose: ActorPoseId = 'idle';
  private walk: { rig: WalkArt; cycle: WalkCycle; motion: LocomotionState; samples: Record<WalkLegId, LegSample> } | null = null;
  private motion: LocomotionState | null = null;
  private movementAxis: ArtPoint = { x: 1, y: 0 };
  private contacts: Partial<Record<WalkLegId, FootContact>> = {};
  private nextSupportId = 0;
  private weaponId: 'blade' | 'staff' = 'blade';
  private front = true;
  private actorId = '';

  constructor(scene: Phaser.Scene) {
    this.groundShadow = new ActorGroundShadow(scene);
    // update() assigns the actual actor's frames before its first draw. Do not
    // force unrelated player art to be resident just to construct an enemy.
    this.body = scene.add.image(0, 0, '__DEFAULT');
    const leg = (id: WalkLegId): LegImages => ({
      upper: scene.add.image(0, 0, '__DEFAULT').setVisible(false),
      lower: scene.add.image(0, 0, '__DEFAULT').setVisible(false)
    });
    this.legs = { near: leg('near'), far: leg('far') };
    this.weapon = scene.add.image(0, 0, WEAPON_ART.blade.texture, WEAPON_ART.blade.frame);
    this.hand = scene.add.image(0, 0, '__DEFAULT');
    this.puppet = scene.add.container(0, 0, [this.legs.far.lower, this.legs.far.upper, this.legs.near.lower, this.legs.near.upper, this.body, this.weapon, this.hand]);
    this.root = scene.add.container(0, 0, [this.groundShadow.root, this.puppet]);
    this.health = scene.add.graphics().setDepth(11000);
  }

  update(actor: Actor, state: GameState, player: boolean): void {
    const body = bodyForActor(actor.heroId, !player);
    if (this.actorId !== actor.id || body.id !== this.bodyArt.id) { this.motion = null; this.contacts = {}; }
    this.actorId = actor.id; this.bodyArt = body;
    const equipment = player ? getWeapon(state) : state.content.weapons[0]!;
    if (equipment.kind==='mirror') throw Error('Mirror requires the registered factory actor');
    this.weaponId = equipment.kind === 'bow' ? 'staff' : equipment.kind; // Bow views are routed to DirectActor.
    this.pose = selectActorPose(actor, equipment.windup, !player, this.weaponId);
    const previous = this.motion, at = project(actor.x, actor.y), face = project(actor.facing.x, actor.facing.y);
    const mirror = face.x < 0 ? -1 : 1;
    if (this.puppet.scaleX !== mirror) this.contacts = {};
    const dx = previous ? actor.x - previous.point.x : 0, dy = previous ? actor.y - previous.point.y : 0, travelled = Math.hypot(dx, dy);
    const direction = travelled > .0001 ? { x: dx / travelled, y: dy / travelled } : actor.facing;
    const projected = project(direction.x, direction.y), length = Math.hypot(projected.x, projected.y) || 1;
    if (!previous || travelled > .0001 || this.puppet.scaleX !== mirror) this.movementAxis = { x: projected.x * mirror / length, y: projected.y / length };
    const axis = this.movementAxis;
    this.motion = advanceLocomotion(previous, actor, state.time, actor.pose === 'walk');
    if (this.motion.reset) this.contacts = {};
    const available = WALK_ART[this.bodyArt.id];
    const rig = available && (actor.pose === 'walk' || actor.pose === 'idle' && this.motion.blend > 0) ? available : undefined;
    if (!rig) { this.contacts = {}; this.motion = { ...this.motion, blend: 0 }; }
    if (rig && this.motion.walking) this.pose = this.motion.phase < .5 ? 'walk-a' : 'walk-b';
    this.sourcePose = rig ? 'idle' : this.pose;
    const frame = this.bodyArt.frames[this.sourcePose], weapon = WEAPON_ART[this.weaponId], alive = actor.hp > 0;
    const blend = rig ? this.motion.blend : 0, phase = this.motion.phase, gaitRun = this.motion.run;
    const lean = (.008 + gaitRun * .012 + Math.sin(phase * Math.PI * 2) * .004) * blend;
    const pivot = { x: 0, y: -43 }, rotatedPivot = rotate(pivot, lean);
    const shift = { x: Math.sin(phase * Math.PI * 2) * .35 * blend, y: Math.sin(phase * Math.PI * 4) * (.3 + gaitRun * .2) * blend };
    const bodyAt = { x: pivot.x - rotatedPivot.x + shift.x, y: pivot.y - rotatedPivot.y + shift.y };
    const bodyPoint = (point: ArtPoint): ArtPoint => {
      const local = rotate({ x: (point.x - frame.foot.x) * this.bodyArt.scale, y: (point.y - frame.foot.y) * this.bodyArt.scale }, lean);
      return { x: local.x + bodyAt.x, y: local.y + bodyAt.y };
    };
    this.root.setPosition(at.x, at.y).setDepth(at.y + .5).setName('actor-' + actor.id).setAlpha(alive ? 1 : .58);
    this.puppet.setScale(mirror, 1);
    // Direct puppet children share these baked transforms with the ground cast.
    // The hand and independent weapon follow the same small torso weight shift.
    this.body.setTexture(this.bodyArt.texture, rig ? 'walk-torso' : this.sourcePose)
      .setOrigin(frame.foot.x / frame.source.width, frame.foot.y / frame.source.height)
      .setPosition(bodyAt.x, bodyAt.y).setRotation(lean).setScale(this.bodyArt.scale).setFlipX(false).clearTint();
    const hand = bodyPoint(frame.hand), sourceX = frame.rect.x - frame.trim.x, sourceY = frame.rect.y - frame.trim.y;
    this.hand.setTexture(this.bodyArt.texture, 'hand-' + this.sourcePose)
      .setOrigin((sourceX + frame.hand.x - frame.handRect.x) / frame.handRect.width, (sourceY + frame.hand.y - frame.handRect.y) / frame.handRect.height)
      .setPosition(hand.x, hand.y).setRotation(lean).setScale(this.bodyArt.scale).setVisible(alive);
    this.weapon.setTexture(weapon.texture, weapon.frame)
      .setOrigin(weapon.grip.x / weapon.source.width, weapon.grip.y / weapon.source.height)
      .setScale(weapon.scale * this.bodyArt.scale / BODY_ART.guardian.scale)
      .setPosition(hand.x, hand.y).setRotation(lean + weaponAngle(this.sourcePose, this.weaponId) + Math.sin(phase * Math.PI * 2) * .025 * blend)
      .setFlipX(false).setVisible(alive);
    this.front = face.y >= 0 || this.pose === 'windup' || this.pose === 'strike' || this.pose === 'cast';
    if (this.front) this.puppet.moveAbove(this.weapon, this.body); else this.puppet.moveBelow(this.weapon, this.body);
    this.puppet.bringToTop(this.hand);
    this.walk = null;
    for (const id of ids) { this.legs[id].upper.setVisible(!!rig); this.legs[id].lower.setVisible(!!rig); }
    if (rig) this.updateGait(rig, axis, bodyPoint, lean);
    const feet = this.walk ? ids.map(id => ({ x: this.walk!.samples[id].ground.x - at.x, y: this.walk!.samples[id].ground.y - at.y, weight: this.walk!.samples[id].planted ? 1 : .12 }))
      : available && this.sourcePose === 'idle' ? ids.map(id => {
        // The last settling frame converges to these same authored soles.
        const sole = bodyPoint(available[id].sole);
        return { x: sole.x * mirror, y: sole.y, weight: 1 };
      }) : undefined;
    this.groundShadow.update([this.legs.far.lower, this.legs.far.upper, this.legs.near.lower, this.legs.near.upper, this.body, this.weapon, this.hand], mirror < 0, feet);
    this.health.clear();
    if (!player && alive) {
      const ratio = Math.max(0, Math.min(1, actor.hp / actor.maxHp));
      const color = state.enemies.find(enemy => enemy.id === actor.id)?.color ?? 0xb5b481;
      const idle = this.bodyArt.frames.idle, top = at.y - (idle.foot.y - idle.trim.y) * this.bodyArt.scale - 14;
      this.health.fillStyle(0x142824, .95).fillRoundedRect(at.x - 34, top, 68, 9, 4)
        .fillStyle(color).fillRoundedRect(at.x - 31, top + 3, 62 * ratio, 3, 1.5);
    }
  }

  private updateGait(rig: WalkArt, axis: ArtPoint, bodyPoint: (point: ArtPoint) => ArtPoint, lean: number): void {
    const motion = this.motion!, cycle = sampleWalkCycle(motion.phase, motion.stance, 2 + motion.run), scale = this.bodyArt.scale;
    const samples = {} as Record<WalkLegId, LegSample>;
    for (const id of ids) {
      const art = rig[id], images = this.legs[id], step = cycle[id];
      const pose = sampleWalkLeg(step, motion.run, axis, motion.blend), base = bodyPoint(art.hip);
      const hip = { x: base.x + pose.hipOffset.x, y: base.y + pose.hipOffset.y };
      const upperRotation = lean + pose.upperRotation, lowerRotation = lean + pose.lowerRotation;
      const upper = rotate({ x: (art.knee.x - art.hip.x) * scale, y: (art.knee.y - art.hip.y) * scale }, upperRotation);
      const lower = rotate({ x: (art.sole.x - art.knee.x) * scale, y: (art.sole.y - art.knee.y) * scale }, lowerRotation);
      const knee = { x: hip.x + upper.x, y: hip.y + upper.y }, sole = { x: hip.x + upper.x + lower.x, y: hip.y + upper.y + lower.y };
      images.upper.setTexture(this.bodyArt.texture, 'walk-' + id + '-upper')
        .setOrigin((art.hip.x - art.upper.x) / art.upper.width, (art.hip.y - art.upper.y) / art.upper.height)
        .setPosition(hip.x, hip.y).setScale(scale).setRotation(upperRotation).setFlipX(false).clearTint();
      images.lower.setTexture(this.bodyArt.texture, 'walk-' + id + '-lower')
        .setOrigin((art.knee.x - art.lower.x) / art.lower.width, (art.knee.y - art.lower.y) / art.lower.height)
        .setPosition(knee.x, knee.y).setScale(scale).setRotation(lowerRotation).setFlipX(false).clearTint();
      const planted = step.planted && motion.walking && motion.blend >= .5;
      const contact = this.contacts[id];
      const supportId = planted && (!contact?.planted || step.phase + .000001 < contact.phase) ? ++this.nextSupportId : contact?.supportId ?? 0;
      this.contacts[id] = { phase: step.phase, planted, supportId };
      samples[id] = { ground: { x: this.root.x + sole.x * this.puppet.scaleX, y: this.root.y + sole.y + pose.lift }, planted, lift: pose.lift, supportId };
    }
    this.walk = { rig, cycle, motion, samples };
  }

  /** Read the actual independent image matrices after the current render update. */
  diagnostics(): PaintedActorDiagnostics {
    const frame = this.bodyArt.frames[this.sourcePose], weapon = WEAPON_ART[this.weaponId];
    const bodyMatrix = this.body.getWorldTransformMatrix(), weaponMatrix = this.weapon.getWorldTransformMatrix();
    const worldHand = bodyMatrix.transformPoint(frame.hand.x - this.body.displayOriginX, frame.hand.y - this.body.displayOriginY);
    const worldFoot = bodyMatrix.transformPoint(frame.foot.x - this.body.displayOriginX, frame.foot.y - this.body.displayOriginY);
    const worldGrip = weaponMatrix.transformPoint(weapon.grip.x - this.weapon.displayOriginX, weapon.grip.y - this.weapon.displayOriginY);
    return {
      actorId: this.actorId, bodyId: this.bodyArt.id, bodyTexture: this.body.texture.key, bodyFrame: String(this.body.frame.name), pose: this.pose, sourcePose: this.sourcePose,
      weaponId: this.weaponId, weaponTexture: this.weapon.texture.key, weaponFrame: String(this.weapon.frame.name),
      mirrored: this.puppet.scaleX < 0, weaponFront: this.front, weaponVisible: this.weapon.visible, trimmed: this.body.frame.trimmed,
      order: { body: this.puppet.list.indexOf(this.body), weapon: this.puppet.list.indexOf(this.weapon), hand: this.puppet.list.indexOf(this.hand) },
      worldHand: { x: worldHand.x, y: worldHand.y }, worldGrip: { x: worldGrip.x, y: worldGrip.y },
      worldFoot: { x: worldFoot.x, y: worldFoot.y }, rootPoint: { x: this.root.x, y: this.root.y },
      gait: this.walk ? {
        phase: this.walk.cycle.phase, blend: this.walk.motion.blend, moving: this.walk.motion.walking, style: this.walk.motion.run > .5 ? 'jog' : 'walk',
        speed: this.walk.motion.speed, distance: this.walk.motion.distance, strideWorld: this.walk.motion.strideWorld, stance: this.walk.motion.stance,
        contactMode: 'relative', worldPinned: false,
        legs: ids.map(id => {
          const images = this.legs[id], art = this.walk!.rig[id], sample = this.walk!.samples[id];
          const upper = images.upper.getWorldTransformMatrix(), lower = images.lower.getWorldTransformMatrix();
          const hip = upper.transformPoint(art.hip.x - art.upper.x - images.upper.displayOriginX, art.hip.y - art.upper.y - images.upper.displayOriginY);
          const upperKnee = upper.transformPoint(art.knee.x - art.upper.x - images.upper.displayOriginX, art.knee.y - art.upper.y - images.upper.displayOriginY);
          const knee = lower.transformPoint(art.knee.x - art.lower.x - images.lower.displayOriginX, art.knee.y - art.lower.y - images.lower.displayOriginY);
          const sole = lower.transformPoint(art.sole.x - art.lower.x - images.lower.displayOriginX, art.sole.y - art.lower.y - images.lower.displayOriginY);
          return { id, upperFrame: String(images.upper.frame.name), lowerFrame: String(images.lower.frame.name), visible: images.upper.visible && images.lower.visible,
            planted: sample.planted, phase: this.walk!.cycle[id].phase, lift: sample.lift, supportId: sample.supportId,
            worldHip: { x: hip.x, y: hip.y }, worldUpperKnee: { x: upperKnee.x, y: upperKnee.y }, worldKnee: { x: knee.x, y: knee.y }, worldSole: { x: sole.x, y: sole.y }, groundPoint: sample.ground,
            upperScale: { x: images.upper.scaleX, y: images.upper.scaleY }, lowerScale: { x: images.lower.scaleX, y: images.lower.scaleY },
            upperRotation: images.upper.rotation, lowerRotation: images.lower.rotation };
        })
      } : null
    };
  }

  feedback(accent: ActorAccent): void { applyAccent(this.puppet, [this.body, this.hand, this.weapon, this.legs.near.upper, this.legs.near.lower, this.legs.far.upper, this.legs.far.lower], accent); }
  destroy(): void { this.root.destroy(true); this.health.destroy(); }
}
