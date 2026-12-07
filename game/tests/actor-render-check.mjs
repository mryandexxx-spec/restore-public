import assert from 'node:assert/strict';
import { ACTOR_TEXTURE_ASSETS, BODY_ART, WEAPON_ART, WALK_ART } from '../test-build/actor-assets.js';
import { directAssets, directClips, directFrame } from '../test-build/direct-art.js';

const assetIds = ACTOR_TEXTURE_ASSETS.map(asset => asset.id).sort();
const finitePoint = (value, label) => assert.ok(value && Number.isFinite(value.x) && Number.isFinite(value.y), 'Invalid rendered ' + label);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Values come from the actual Phaser image transforms, not requested placement. */
export function assertActorAttachment(view) {
  if (view.direct) {
    const clip = directClips[view.direct.clip]; assert.ok(clip, 'Unknown direct clip');
    assert.equal(view.bodyTexture, clip.texture); assert.equal(view.bodyFrame, String(view.direct.frame));
    assert.ok(clip.frames[view.direct.frame]); assert.equal(view.direct.bodyHeight, clip.bodyHeight);
    assert.ok(Math.abs(view.direct.scale * clip.bodyHeight - 116) < 1e-8);
    assert.ok(view.direct.clip.startsWith(view.direct.costume + '-'), 'Costume changed during an action');
    finitePoint(view.worldFoot, 'direct foot'); finitePoint(view.rootPoint, 'direct root');
    const footError = distance(view.worldFoot, view.rootPoint); assert.ok(footError < .025, 'Direct frame foot detached');
    let gripError = 0;
    if (view.direct.bakedWeapon) {
      assert.equal(view.weaponVisible, false, 'Baked held object has a second independent object over it');
      const action = view.direct.action; assert.ok(action);
      assert.equal(view.direct.frame, directFrame(view.direct.time, action.windup, action.cycle));
    } else if (view.weaponVisible) {
      finitePoint(view.worldHand, 'direct hand'); finitePoint(view.worldGrip, 'direct grip');
      gripError = distance(view.worldHand, view.worldGrip); assert.ok(gripError < .025, 'Carried object detached from hand');
      assert.ok(view.order.hand > view.order.weapon && view.order.weapon > view.order.body);
    }
    assert.equal(view.gait, null); return { footError, gripError };
  }
  const body = BODY_ART[view.bodyId];
  assert.ok(body, 'Unknown rendered body: ' + view.bodyId);
  assert.equal(view.bodyTexture, body.texture);
  assert.ok(body.frames[view.pose], 'Rendered pose has no authored frame: ' + view.pose);
  assert.ok(body.frames[view.sourcePose], 'Actual body source pose is missing');
  const rigged = view.gait !== null;
  if (rigged) assert.ok(WALK_ART[view.bodyId], 'A body without measured leg cuts used the human rig');
  assert.equal(view.sourcePose, rigged ? 'idle' : view.pose, 'Walking and settling must preserve the authored torso and hand');
  assert.equal(view.bodyFrame, rigged ? 'walk-torso' : view.pose, 'Actual registered body frame differs from selected pose');
  assert.equal(typeof view.mirrored, 'boolean'); assert.equal(typeof view.weaponFront, 'boolean');
  assert.equal(typeof view.trimmed, 'boolean'); assert.equal(typeof view.weaponVisible, 'boolean');
  finitePoint(view.worldFoot, 'body calibration anchor'); finitePoint(view.rootPoint, 'actor root');
  const footError = distance(view.worldFoot, view.rootPoint);
  assert.ok(footError <= (rigged ? 2 : .25), 'Body calibration anchor exceeds its authored/weight-shift bound: ' + JSON.stringify({ actor: view.actorId, pose: view.pose, footError }));
  const weapon = WEAPON_ART[view.weaponId];
  assert.ok(weapon, 'Unknown independent weapon: ' + view.weaponId);
  assert.equal(view.weaponTexture, weapon.texture); assert.equal(view.weaponFrame, weapon.frame);
  assert.notEqual(view.weaponTexture, view.bodyTexture, 'Weapon must use an independent texture');
  for (const key of ['body', 'weapon', 'hand']) assert.ok(Number.isInteger(view.order?.[key]) && view.order[key] >= 0, 'Invalid actual child order: ' + key);
  finitePoint(view.worldHand, 'hand'); finitePoint(view.worldGrip, 'weapon grip');
  const gripError = distance(view.worldHand, view.worldGrip);
  if (view.weaponVisible) {
    assert.ok(gripError <= 0.25, 'Independent weapon detached from the authored hand: ' + JSON.stringify({ actor: view.actorId, pose: view.pose, mirrored: view.mirrored, gripError }));
    if (view.weaponFront) {
      assert.ok(view.order.weapon > view.order.body, 'Front weapon is behind the body');
      assert.ok(view.order.hand > view.order.weapon, 'Visible gripping fist does not cover the front weapon');
    } else assert.ok(view.order.weapon < view.order.body, 'Rear weapon is in front of the body');
  }
  if (view.pose === 'defeated') assert.equal(view.weaponVisible, false, 'Defeated actor retains a floating active weapon');
  if (rigged) {
    assert.ok(view.gait && Number.isFinite(view.gait.phase) && view.gait.phase >= 0 && view.gait.phase < 1, 'Rendered walk cycle missing');
    assert.equal(view.gait.contactMode, 'relative'); assert.equal(view.gait.worldPinned, false, 'Bounded source art must not claim world-locked support');
    assert.ok(view.gait.blend >= 0 && view.gait.blend <= 1);
    assert.ok(Number.isFinite(view.gait.speed) && view.gait.speed >= 0);
    assert.ok(Number.isFinite(view.gait.distance) && view.gait.distance >= 0);
    assert.ok(Number.isFinite(view.gait.strideWorld) && view.gait.strideWorld > 0);
    assert.ok(view.gait.stance >= .44 - 1e-9 && view.gait.stance <= .52 + 1e-9);
    assert.equal(view.gait.legs.length, 2);
    assert.deepEqual(view.gait.legs.map(leg => leg.id).sort(), ['far', 'near']);
    if (view.gait.moving && view.gait.blend === 1 && view.gait.style === 'walk') assert.ok(view.gait.legs.some(leg => leg.planted), 'Slow walk lost both apparent contact phases');
    for (const leg of view.gait.legs) {
      assert.equal(leg.visible, true); assert.equal(leg.upperFrame, 'walk-' + leg.id + '-upper'); assert.equal(leg.lowerFrame, 'walk-' + leg.id + '-lower');
      for (const key of ['worldHip', 'worldUpperKnee', 'worldKnee', 'worldSole', 'groundPoint', 'upperScale', 'lowerScale']) finitePoint(leg[key], key);
      const art = WALK_ART[view.bodyId][leg.id];
      const upperLength = distance(art.hip, art.knee) * body.scale, lowerLength = distance(art.knee, art.sole) * body.scale;
      assert.ok(Math.abs(distance(leg.worldHip, leg.worldUpperKnee) - upperLength) <= .025, 'Actual upper segment changed length');
      assert.ok(Math.abs(distance(leg.worldKnee, leg.worldSole) - lowerLength) <= .025, 'Actual lower segment changed length');
      assert.ok(distance(leg.worldUpperKnee, leg.worldKnee) <= .025, 'Upper and lower image joints separated');
      for (const scale of [leg.upperScale, leg.lowerScale]) assert.ok(Math.abs(scale.x - body.scale) < 1e-9 && Math.abs(scale.y - body.scale) < 1e-9, 'A leg image stretches or changes boot width');
      assert.ok(Number.isFinite(leg.upperRotation) && Math.abs(leg.upperRotation) <= 12 * Math.PI / 180 + 1e-9, 'Upper part exceeds its small authored-angle delta');
      assert.ok(Number.isFinite(leg.lowerRotation) && Math.abs(leg.lowerRotation) <= 16 * Math.PI / 180 + 1e-9, 'Boot exceeds its small authored-angle delta');
      assert.ok(Number.isFinite(leg.lift) && leg.lift >= 0 && leg.lift <= 3 + 1e-9);
      assert.ok(Number.isInteger(leg.supportId) && leg.supportId >= 0);
      const target = { x: leg.groundPoint.x, y: leg.groundPoint.y - leg.lift };
      assert.ok(distance(leg.worldSole, target) <= .025, 'Foot-contact shadow differs from the actual image endpoint');
      if (leg.planted) {
        assert.equal(leg.lift, 0); assert.ok(leg.supportId > 0); assert.equal(view.gait.moving, true);
        assert.ok(leg.phase < view.gait.stance, 'Apparent contact is outside its phase interval');
      }
    }
    const [a, b] = view.gait.legs;
    const phaseDistance = ((a.phase - b.phase) % 1 + 1) % 1;
    assert.ok(Math.abs(phaseDistance - .5) < 1e-9, 'Legs are not alternating');
  } else assert.equal(view.gait, null, 'Authored actor retained split gait diagnostics');
  return { gripError, footError };
}

export function assertActorArt(value) {
  const art = value.renderer?.art?.actors;
  assert.ok(art, 'Read-only actor art diagnostics missing');
  assert.equal(art.ready, true); assert.deepEqual([...art.loaded].sort(), assetIds); assert.deepEqual(art.missing, []);
  assert.deepEqual([...art.directLoaded].sort(), directAssets.map(asset => asset.id).sort()); assert.deepEqual(art.directMissing, []);
  assert.ok(Array.isArray(art.views) && art.views.some(view => view.actorId === 'player'), 'Painted player is not rendered');
  for (const view of art.views) assertActorAttachment(view);
  assert.ok(Array.isArray(art.observed), 'Rendered pose evidence missing');
  for (const sample of art.observed) assertActorAttachment(sample);
  return art;
}
