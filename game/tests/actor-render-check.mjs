import assert from 'node:assert/strict';
import { ACTOR_TEXTURE_ASSETS, BODY_ART, WEAPON_ART, WALK_ART } from '../test-build/actor-assets.js';

const assetIds = ACTOR_TEXTURE_ASSETS.map(asset => asset.id).sort();
const finitePoint = (value, label) => assert.ok(value && Number.isFinite(value.x) && Number.isFinite(value.y), 'Invalid rendered ' + label);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Values come from the actual Phaser image transforms, not requested placement. */
export function assertActorAttachment(view) {
  const body = BODY_ART[view.bodyId];
  assert.ok(body, 'Unknown rendered body: ' + view.bodyId);
  assert.equal(view.bodyTexture, body.texture);
  assert.ok(body.frames[view.pose], 'Rendered pose has no authored frame: ' + view.pose);
  assert.ok(body.frames[view.sourcePose], 'Actual body source pose is missing');
  const walking = (view.pose === 'walk-a' || view.pose === 'walk-b') && !!WALK_ART[view.bodyId];
  assert.equal(view.sourcePose, walking ? 'idle' : view.pose, 'Walking must preserve its authored torso and hand');
  assert.equal(view.bodyFrame, walking ? 'walk-torso' : view.pose, 'Actual registered body frame differs from selected pose');
  assert.equal(typeof view.mirrored, 'boolean'); assert.equal(typeof view.weaponFront, 'boolean');
  assert.equal(typeof view.trimmed, 'boolean'); assert.equal(typeof view.weaponVisible, 'boolean');
  finitePoint(view.worldFoot, 'foot'); finitePoint(view.rootPoint, 'actor root');
  const footError = distance(view.worldFoot, view.rootPoint);
  assert.ok(footError <= 0.25, 'Trim or mirror displaced the grounded foot: ' + JSON.stringify({ actor: view.actorId, pose: view.pose, footError }));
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
  if (walking) {
    assert.ok(view.gait && Number.isFinite(view.gait.phase) && view.gait.phase >= 0 && view.gait.phase < 1, 'Rendered walk cycle missing');
    assert.equal(view.gait.legs.length, 2);
    assert.deepEqual(view.gait.legs.map(leg => leg.id).sort(), ['far', 'near']);
    assert.ok(view.gait.legs.some(leg => leg.planted), 'Rendered walk has no supporting foot');
    for (const leg of view.gait.legs) {
      assert.equal(leg.visible, true); assert.equal(leg.frame, 'walk-' + leg.id);
      finitePoint(leg.worldHip, 'leg hip'); finitePoint(leg.worldSole, 'leg sole'); finitePoint(leg.groundPoint, 'leg ground contact');
      const target = { x: leg.groundPoint.x, y: leg.groundPoint.y - leg.lift };
      assert.ok(distance(leg.worldSole, target) <= .25, 'Actual leg image misses its planted/lifted sole target: ' + JSON.stringify({ actor: view.actorId, leg: leg.id, error: distance(leg.worldSole, target) }));
      if (leg.planted) assert.ok(distance(leg.worldSole, leg.groundPoint) <= .25, 'A supporting sole is visibly above the ground');
    }
    const [a, b] = view.gait.legs;
    const phaseDistance = ((a.phase - b.phase) % 1 + 1) % 1;
    assert.ok(Math.abs(phaseDistance - .5) < 1e-9, 'Legs are not alternating');
  } else assert.equal(view.gait, null, 'Nonwalking actor retained split gait imagery');
  return { gripError, footError };
}

export function assertActorArt(value) {
  const art = value.renderer?.art?.actors;
  assert.ok(art, 'Read-only actor art diagnostics missing');
  assert.equal(art.ready, true); assert.deepEqual([...art.loaded].sort(), assetIds); assert.deepEqual(art.missing, []);
  assert.ok(Array.isArray(art.views) && art.views.some(view => view.actorId === 'player'), 'Painted player is not rendered');
  for (const view of art.views) assertActorAttachment(view);
  assert.ok(Array.isArray(art.observed), 'Rendered pose evidence missing');
  for (const sample of art.observed) assertActorAttachment(sample);
  return art;
}
