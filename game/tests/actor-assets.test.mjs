import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, matchesGlob } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { ACTOR_ART_ASSETS, ACTOR_TEXTURE_ASSETS, BODY_ART, WEAPON_ART, WALK_ART, advanceLocomotion, bodyForActor, locomotionProfile, sampleWalkCycle, sampleWalkLeg, selectActorPose } from '../test-build/actor-assets.js';
import { pwaOptions } from '../pwa.config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), publicRoot = join(root, 'public');
const poseIds = ['idle', 'walk-a', 'walk-b', 'windup', 'strike', 'cast', 'dodge', 'recoil', 'defeated'];
const provenance = JSON.parse(readFileSync(join(publicRoot, 'actors/provenance.json'), 'utf8'));
const positiveInt = value => Number.isInteger(value) && value > 0;
const nonnegativeInt = value => Number.isInteger(value) && value >= 0;

function pngInfo(bytes, id) {
  assert.ok(bytes.length >= 45, 'Truncated PNG: ' + id);
  assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  let offset = 8, header, imageData = false, transparency = false, ended = false;
  while (offset < bytes.length) {
    assert.ok(offset + 12 <= bytes.length, 'Truncated PNG chunk: ' + id);
    const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8), next = offset + length + 12;
    assert.ok(next <= bytes.length, 'PNG chunk extends beyond file: ' + id);
    if (!header) assert.equal(type, 'IHDR');
    if (type === 'IHDR') {
      assert.equal(header, undefined); assert.equal(length, 13);
      header = { width: bytes.readUInt32BE(offset + 8), height: bytes.readUInt32BE(offset + 12), colorType: bytes[offset + 17] };
      assert.ok(positiveInt(header.width) && positiveInt(header.height));
    }
    if (type === 'IDAT') imageData = true;
    if (type === 'tRNS') transparency = length > 0;
    if (type === 'IEND') { assert.equal(length, 0); assert.equal(next, bytes.length); ended = true; break; }
    offset = next;
  }
  assert.ok(header && imageData && ended, 'Incomplete PNG structure: ' + id);
  return { ...header, alpha: header.colorType === 4 || header.colorType === 6 || transparency };
}
function rectInside(rect, bounds, label) {
  assert.ok(rect && nonnegativeInt(rect.x) && nonnegativeInt(rect.y) && positiveInt(rect.width) && positiveInt(rect.height), 'Invalid rectangle: ' + label);
  assert.ok(rect.x >= (bounds.x || 0) && rect.y >= (bounds.y || 0) && rect.x + rect.width <= (bounds.x || 0) + bounds.width && rect.y + rect.height <= (bounds.y || 0) + bounds.height, 'Rectangle exceeds source: ' + label);
}
function pointInside(point, bounds, label) {
  assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= (bounds.x || 0) && point.y >= (bounds.y || 0) && point.x <= (bounds.x || 0) + bounds.width && point.y <= (bounds.y || 0) + bounds.height, 'Anchor exceeds source: ' + label);
}
function frameContract(frame, png, label) {
  assert.ok(positiveInt(frame.source.width) && positiveInt(frame.source.height), 'Invalid untrimmed source size: ' + label);
  rectInside(frame.rect, png, label + ' atlas rectangle'); rectInside(frame.trim, frame.source, label + ' trim');
  assert.equal(frame.rect.width, frame.trim.width); assert.equal(frame.rect.height, frame.trim.height);
}

test('painted actor assets match byte provenance, atlas bounds and the offline shell', () => {
  assert.equal(provenance.schema, 1); assert.ok(Array.isArray(provenance.assets));
  const referencedTextures = new Set([...Object.values(BODY_ART), ...Object.values(WEAPON_ART)].map(value => value.texture));
  assert.deepEqual(ACTOR_TEXTURE_ASSETS.map(asset => asset.key).sort(), [...referencedTextures].sort(), 'GPU loads must cover exactly the actor sprites, not the DOM portrait');
  const textures = new Map(), ids = new Set(), files = new Set();
  for (const asset of ACTOR_ART_ASSETS) {
    assert.match(asset.id, /^[a-z][a-z0-9-]*$/); assert.match(asset.file, /^actors\/[a-z][a-z0-9-]*\.png$/);
    assert.ok(typeof asset.key === 'string' && asset.key.length > 0);
    assert.ok(asset.usage === 'sprite' || asset.usage === 'portrait');
    assert.equal(ids.has(asset.id), false); assert.equal(files.has(asset.file), false); assert.equal(textures.has(asset.key), false);
    ids.add(asset.id); files.add(asset.file);
    const bytes = readFileSync(join(publicRoot, asset.file)), png = pngInfo(bytes, asset.id); textures.set(asset.key, png);
    assert.equal(asset.width, png.width); assert.equal(asset.height, png.height);
    assert.ok(bytes.length <= pwaOptions.workbox.maximumFileSizeToCacheInBytes, 'Actor asset exceeds offline file cap: ' + asset.id);
    assert.ok(pwaOptions.workbox.globPatterns.some(pattern => matchesGlob(asset.file, pattern)), 'Actor asset omitted from precache: ' + asset.id);
    const records = provenance.assets.filter(record => record.id === asset.id); assert.equal(records.length, 1);
    const record = records[0]; assert.equal(record.file, asset.file); assert.equal(record.bytes, bytes.length);
    assert.equal(record.width, png.width); assert.equal(record.height, png.height);
    assert.match(record.sha256, /^[a-f0-9]{64}$/); assert.equal(record.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(record.source?.type, 'generated'); assert.equal(record.source?.tool, 'native-imagegen');
  }
  assert.deepEqual(provenance.assets.map(record => record.id).sort(), [...ids].sort());
  assert.deepEqual(readdirSync(join(publicRoot, 'actors')).filter(file => file.endsWith('.png')).map(file => 'actors/' + file).sort(), [...files].sort(), 'Unused PNG would enter the actor precache');
  let trimmedFrames = 0;
  for (const [id, body] of Object.entries(BODY_ART)) {
    assert.equal(body.id, id); assert.ok(Number.isFinite(body.scale) && body.scale > 0);
    const png = textures.get(body.texture); assert.ok(png?.alpha, 'Body atlas must encode transparency: ' + id);
    assert.deepEqual(Object.keys(body.frames).sort(), [...poseIds].sort());
    const rectangles = [];
    for (const [pose, frame] of Object.entries(body.frames)) {
      const label = id + '/' + pose; frameContract(frame, png, label);
      pointInside(frame.foot, frame.source, label + ' foot'); pointInside(frame.hand, frame.source, label + ' hand');
      rectInside(frame.handRect, frame.rect, label + ' visible fist crop');
      const absoluteHand = { x: frame.rect.x + frame.hand.x - frame.trim.x, y: frame.rect.y + frame.hand.y - frame.trim.y };
      pointInside(absoluteHand, frame.handRect, label + ' gripping fist anchor');
      for (const other of rectangles) assert.ok(frame.rect.x + frame.rect.width <= other.x || other.x + other.width <= frame.rect.x || frame.rect.y + frame.rect.height <= other.y || other.y + other.height <= frame.rect.y, 'Body poses overlap in atlas: ' + label);
      rectangles.push(frame.rect);
      if (frame.trim.x || frame.trim.y || frame.trim.width !== frame.source.width || frame.trim.height !== frame.source.height) trimmedFrames++;
    }
  }
  assert.ok(trimmedFrames > 0, 'Trim contract was never exercised by actual frames');
  for (const [id, walk] of Object.entries(WALK_ART)) {
    const body = BODY_ART[id], idle = body.frames.idle, png = textures.get(body.texture);
    assert.ok(walk.torsoBottom < idle.rect.y + idle.rect.height && walk.torsoBottom > idle.rect.y);
    for (const legId of ['near', 'far']) {
      const leg = walk[legId], label = id + '/walk-' + legId;
      rectInside(leg.upper, png, label + ' upper crop'); rectInside(leg.lower, png, label + ' lower crop');
      pointInside(leg.hip, idle.rect, label + ' hidden hip');
      pointInside(leg.knee, leg.upper, label + ' upper knee'); pointInside(leg.knee, leg.lower, label + ' lower knee');
      pointInside(leg.sole, leg.lower, label + ' sole');
      assert.ok(leg.upper.y < walk.torsoBottom && leg.hip.y < leg.upper.y, 'Tunic must cover the hidden hip and upper crop seam: ' + label);
      assert.ok(leg.upper.y + leg.upper.height > leg.lower.y, 'Knee crops need overlap: ' + label);
      assert.ok(leg.sole.y > walk.torsoBottom, 'The independently moving sole must extend below the torso: ' + label);
    }
    for (const part of ['upper', 'lower']) assert.ok(walk.near[part].x + walk.near[part].width <= walk.far[part].x, 'Separate leg crops must not duplicate the other leg');
  }
  assert.deepEqual(Object.keys(WEAPON_ART).sort(), ['blade', 'staff']);
  for (const [id, weapon] of Object.entries(WEAPON_ART)) {
    assert.equal(weapon.id, id); assert.ok(Number.isFinite(weapon.scale) && weapon.scale > 0);
    const png = textures.get(weapon.texture); assert.ok(png?.alpha, 'Weapon atlas must encode transparency');
    assert.ok(typeof weapon.frame === 'string' && weapon.frame.length > 0);
    frameContract(weapon, png, id); pointInside(weapon.grip, weapon.source, id + ' grip');
    for (const body of Object.values(BODY_ART)) assert.notEqual(weapon.texture, body.texture, 'Independent weapon cannot be baked into a body atlas');
  }
});

test('bounded gait alternates contact phases without a large boot swing', () => {
  for (const speed of [96, 160, 262.5]) {
    const profile = locomotionProfile(speed), contacts = { near: 0, far: 0 }, before = { near: false, far: false };
    for (let tick = 0; tick <= 360; tick++) {
      const phase = tick / 120, cycle = sampleWalkCycle(phase, profile.stance, 2 + profile.run);
      if (profile.run <= .5) assert.ok(cycle.near.planted || cycle.far.planted, 'Slow walking needs overlapping apparent contacts');
      for (const id of ['near', 'far']) {
        const step = cycle[id];
        assert.ok(step.travel >= -1 && step.travel <= 1 && step.lift >= 0 && step.lift <= 3 + 1e-9);
        if (step.planted) assert.equal(step.lift, 0);
        if (step.planted && !before[id]) contacts[id]++;
        before[id] = step.planted;
        const repeated = sampleWalkCycle(phase + 1, profile.stance, 2 + profile.run)[id];
        assert.ok(Math.abs(repeated.travel - step.travel) < 1e-9 && Math.abs(repeated.lift - step.lift) < 1e-9);
        for (const angle of [0, Math.PI / 4, Math.PI / 2, Math.PI * .75, Math.PI]) {
          const pose = sampleWalkLeg(step, profile.run, { x: Math.cos(angle), y: Math.sin(angle) }, 1);
          // Includes the maximum coherent torso lean applied in the renderer.
          assert.ok(Math.abs(pose.upperRotation) + .024 <= 12 * Math.PI / 180);
          assert.ok(Math.abs(pose.lowerRotation) + .024 <= 16 * Math.PI / 180);
          assert.ok(Math.abs(pose.hipOffset.x) <= 1.5 + 1e-9 && Math.abs(pose.hipOffset.y) <= 6 + 1e-9);
          const stopped = sampleWalkLeg(step, profile.run, { x: 1, y: 0 }, 0);
          assert.ok(Math.abs(stopped.upperRotation) + Math.abs(stopped.lowerRotation) + Math.hypot(stopped.hipOffset.x, stopped.hipOffset.y) + stopped.lift === 0, 'Stopped parts must return exactly to authored alignment');
        }
      }
      const opposite = sampleWalkCycle(phase + .5, profile.stance, 2 + profile.run);
      assert.ok(Math.abs(opposite.near.travel - cycle.far.travel) < 1e-9 && Math.abs(opposite.near.lift - cycle.far.lift) < 1e-9);
    }
    assert.ok(contacts.near >= 3 && contacts.far >= 3);
  }
});

test('actual distance drives cadence while pause, obstruction and teleport cannot add steps', () => {
  const travel = (rate, speed) => {
    let motion = advanceLocomotion(null, { x: 0, y: 0 }, 0, false);
    for (let tick = 1; tick <= rate * 2; tick++) motion = advanceLocomotion(motion, { x: tick / rate * speed, y: 0 }, tick / rate, true);
    return motion;
  };
  for (const speed of [24, 96, 240, 262.5, 292.5]) {
    const a = travel(30, speed), b = travel(60, speed);
    assert.ok(Math.abs(a.distance - speed * 2) < 1e-8 && Math.abs(a.distance - b.distance) < 1e-8);
    assert.ok(Math.abs(a.phase - b.phase) < 1e-9, 'Presentation rate changed the gait');
    assert.equal(a.blend, 1); assert.equal(b.blend, 1);
  }
  const slow = locomotionProfile(96), fast = locomotionProfile(262.5);
  assert.ok(Math.abs(96 / slow.strideWorld - 1) < 1e-9);
  for (const speed of [240, 262.5, 292.5]) assert.ok(Math.abs(speed / locomotionProfile(speed).strideWorld - 1.6) < 1e-9);
  assert.ok(slow.stance >= .5 && fast.stance < .5);
  let motion = travel(60, 96), phase = motion.phase, travelled = motion.distance;
  const paused = advanceLocomotion(motion, motion.point, motion.time, true);
  assert.equal(paused.phase, phase); assert.equal(paused.blend, motion.blend);
  for (let tick = 1; tick <= 12; tick++) motion = advanceLocomotion(motion, motion.point, 2 + tick / 60, true);
  assert.equal(motion.phase, phase); assert.equal(motion.distance, travelled);
  assert.equal(motion.walking, false); assert.equal(motion.blend, 0, 'A held stick blocked by collision must settle');
  const reset = advanceLocomotion(motion, { x: 900, y: 700 }, motion.time + 1 / 60, true);
  assert.equal(reset.reset, true); assert.equal(reset.distance, 0); assert.equal(reset.blend, 0);
  assert.equal(advanceLocomotion(motion, motion.point, 0, false).reset, true, 'A new simulation clock resets visual history');
});

test('pose selection covers actual combat timing without mutating simulation input', () => {
  const actor = (pose, poseTime = 0, hp = 100) => Object.freeze({ id: 'actor-fixture', x: 0, y: 0, radius: 18, hp, maxHp: 100, facing: Object.freeze({ x: 1, y: 0 }), pose, poseTime, poseRemaining: 1 });
  const windup = 0.25;
  assert.equal(selectActorPose(actor('idle'), windup), 'idle');
  const walking = new Set(Array.from({ length: 16 }, (_, index) => selectActorPose(actor('walk', index / 16), windup)));
  assert.deepEqual([...walking].sort(), ['walk-a', 'walk-b']);
  assert.equal(selectActorPose(actor('walk', .2), windup, true), 'walk-b', 'The unrigged enemy keeps its existing authored walk timing');
  for (const kind of ['blade', 'staff']) assert.equal(selectActorPose(actor('attack', windup - 0.01), windup, false, kind), 'windup');
  assert.equal(selectActorPose(actor('attack', windup + 0.01), windup, false, 'blade'), 'strike');
  assert.equal(selectActorPose(actor('attack', windup + 0.01), windup, false, 'staff'), 'cast');
  assert.equal(selectActorPose(actor('skill'), windup, false, 'staff'), 'cast');
  assert.equal(selectActorPose(actor('skill'), windup, true), 'windup');
  assert.equal(selectActorPose(actor('attack'), windup, true), 'strike', 'Enemy attack begins after its telegraph, not a second windup');
  assert.equal(selectActorPose(actor('dodge'), windup), 'dodge');
  assert.equal(selectActorPose(actor('hit'), windup), 'recoil');
  assert.equal(selectActorPose(actor('dead', 0, 0), windup), 'defeated');
  for (const heroId of ['vanguard', 'ranger', 'warden']) assert.ok(BODY_ART[bodyForActor(heroId).id], 'Owned hero lacks an explicit reusable body');
  assert.equal(bodyForActor(undefined, true).id, 'shadow-guardian');
});
