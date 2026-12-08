# Painted actors and arena pilot

Delivery encoding update (OPT1, 2026-12-07): the original generated PNGs remain in Git history at f54a0ed. The current delivery files are lossless WebP with identical decoded RGBA, dimensions, frames and pivots. art-masters/image-encoding.json and provenance.json retain original and delivered hashes. Statements below about untouched PNG file bytes describe the original pilot, not the current delivery encoding.

Open `game/?art=pilot` to use the painted presentation. The ordinary `game/` route
retains the technical presentation as a comparison/fallback. Both URLs use the
same actual save, equipment, progression, encounters and combat rules. Switching
presentation does not grant items, reset restoration or create a separate profile.

## Included presentation

- One original empty-handed human body, one alternate costume, one stone/root
  opponent, a portrait, and a separate equipment texture containing blade/staff.
- Nine authored keyposes per body: idle, two walk keys, windup, strike, cast,
  dodge, recoil and defeated. Pose selection follows fixed-step simulation time.
  The two human bodies use articulated thigh and shin/boot crops during walking;
  the stone opponent retains its authored walk keys.
- The existing vanguard and ranger reuse the representative guardian body. The
  warden uses the alternate costume. Both existing encounters reuse the same
  opponent. These are explicit visual reuses, not a fully illustrated roster.
- The vanguard collection card uses the portrait. Existing HUD controls and their
  layout are retained.
- Existing arena geometry is dressed as a woodland clearing with a quiet combat
  floor, low rock ledges at the exact original walls and scenery outside bounds.
  The second encounter reuses that template. The world shares its ground/trail
  materials, while keeping the independent bridge and smithy state modules.
- Enemy danger circles follow live warning coordinates/radius/time. Blade, staff,
  pulse and hit effects are compact cosmetic feedback; they do not invent a
  projectile or claim to reproduce every underlying skill hit shape.

Battle movement, attack timing, content definitions, collision, economy, durable
save, rewards and service interfaces are retained. Free exploration movement is
1.5 times the previous pace, with proportional analogue control. Existing
procedural sound remains in use.

## Atlas and attachment contract

Original PNG bytes are checked in unchanged; `public/actors/provenance.json`
records dimensions, SHA256, byte size and generated origin. The five PNG files
total **6,766,701 bytes**. Each file stays below the existing **2 MiB** precache
limit; the existing flat `actors/*.{svg,json,png}` rule covers them.

`actor-art-data.ts` records each absolute source crop, original cell size, trim
offset, foot anchor, gripping-hand anchor and same-source fist patch. Most source
cells are 418×418 pixels. The enemy recoil/death partition moves to x810 because
the complete defeated silhouette crosses the nominal x836 grid line. A measured
transparent gap separates it from recoil; no source pixels are cut off or painted
over. Runtime frame extraction does not rewrite the image.

Phaser `Texture.add` addresses the measured crop and `Frame.setTrim` restores the
original cell dimensions. Image origins therefore use foot/source dimensions.
Every authored pose of a body uses one uniform scale; crouched and defeated poses
are not enlarged to the standing height. Frames are set before explicit origins.
The human walk adds five runtime sampling frames from the original idle cell:
an overlapping tunic/torso and separate thigh and shin/boot regions for each leg.
Hip, knee, sole and crop coordinates are recorded separately for each costume.
The hidden hip pivots lie above the visible crops. Each segment retains the
body's uniform scale; its length and shoe width do not stretch during a step.
Small rotations are relative to each leg's own authored angle. No source PNG is
rewritten or repacked.

An inner puppet container mirrors around the foot root with signed X scale. This
avoids `flipX` reflecting an off-centre anchor around the texture centre. A separate
weapon image uses its measured grip as origin and is placed at the current hand.
Container order puts it behind/in front of the torso as appropriate. A small crop
of the same painted fist covers the grip in front, using the original pixels.
Defeated actors hide both weapon and fist overlay. The shadow remains outside the
mirrored puppet; health bars remain readable above scenery.

The blade and staff are **one-handed** attachments. This does not establish a
two-handed staff, bow, heavy-weapon or arbitrary equipment pipeline.

## Timing and limits

Hero blade release uses the actual weapon windup; staff release uses the cast key.
Generic active skills use the shared cast pose. Enemy `skill` is its warning phase;
enemy `attack` starts its strike immediately, when the existing core resolves the
warning. A second player-style windup is not added after damage.

The authored walk keys both retain the same leading leg. Changing their timing
cannot create the missing opposite step. The human bodies therefore articulate
separate original idle parts in opposed contact/swing phases. Actual simulation
displacement drives the cycle, with a calmer small-stick walk and quicker full-
pace motion. Blocked movement stops the cycle and the limbs settle back to the
original idle pose. Small coherent torso motion also moves the gripping hand and
independent equipment. The shadow follows those actual part transforms.

The joint angles and lift stay deliberately restrained. A single painted 3/4 view
cannot supply the changing leg length seen in depth projection. A source-only
world-pinned IK candidate was rejected because it required extreme boot angles
or rapid shuffling in some directions. This bounded animation allows foot slip:
its contact phase is relative to the moving actor, not a stationary world anchor.
Recorded sole drift is an observation, not a claim of perfect ground contact.

This remains a sprite-part pilot with one painted torso view and its mirror.
It does not provide rear views, eight authored directions, cloth or arm counter-
swing, or individual animation sets for each skill. A consistently authored
sequence of contact, passing and recovery poses has a higher quality ceiling.
The original walk frames remain available and the enemy uses them. There is no
new rigging dependency or change to combat timing. Review continuous motion as
well as joint matrices and selected contact frames.

Five included PNGs came from six native generation/edit calls: initial hero,
targeted hero walk edit, equipment, enemy, alternate costume and portrait. The
initial hero sheet was replaced in the runtime package by the repaired sheet.
The alternate costume required a new measured atlas; its alignment is not assumed
to be identical to the base body. No paid/API fallback or third-party asset pack
was used.

At 1254×1254 RGBA, the five additional sources represent about 30 MiB of
uncompressed pixel data before GPU/engine overhead. Only the four sprite atlases
are loaded into Phaser (about 24 MiB); the portrait loads in the DOM collection card
on demand, without a duplicate Phaser texture. Transfer limits and automated
correctness checks do not qualify sustained mobile performance, memory pressure,
heat, battery or final production asset optimization.

## Verification

The existing game workflow remains the delivery gate; no dependency, workflow or
shared publisher change is needed. The unit contract checks real PNG bytes and
source bounds, trim/anchor consistency, independent texture identity, PWA coverage
and actual pose-selection timing.
The walk contract checks opposite contact phases, fixed segment lengths, bounded
joint angles, source crop bounds and movement/stop/reset response. During the
browser journey the actual thigh and shin image matrices establish connected
knees and uniform scales. The weapon/grip check remains strict; the original
body-foot/root check applies to non-rig poses because the torso moves during gait.

The same journey records bounded continuous video for each representative body,
landscape and portrait respectively, including real full/.4-stick movement and
opposite contacts. Video is finalized with dimensions, duration, codec and hash;
world-space foot slip is recorded explicitly. Full-scene art evidence uses JPEG92
while actor crops remain PNG, within the existing artifact limit. This changes
neither original texture bytes nor dependencies/workflow count.

The existing WebKit journey adds short real joystick movement in four directions
with each weapon, actual inventory equipment changes, matched weapon screenshots
and one blade replay in an already-present fight. Read-only diagnostics sample the
actual independent Phaser body/weapon transformation matrices, foot/root alignment,
mirroring and child order. The bounded sample ledger records poses rendered by the
real simulation; it cannot set combat state or manufacture victories. Existing
reward-once, restoration, storage and interruption checks remain.

The existing platform smoke checks the new assets in the real service-worker cache
and after offline document launch/reload/update. During the offline stage the test
origin is stopped and its connections are closed, in addition to browser offline
emulation. This prevents a worker update check from reaching a still-running test
server. The zero-server-requests assertion and uncached/unprepared negative controls
remain; the same origin returns before the native update journey. Numerical socket checks are
separate from inspection of the painted hand pixels and complete scene screenshots.
Automated browser evidence is separate from physical iPhone and owner art review.

API references: [Phaser Frame](https://docs.phaser.io/api-documentation/class/textures-frame),
[Texture](https://docs.phaser.io/api-documentation/class/textures-texture), and
[Components](https://docs.phaser.io/phaser/concepts/gameobjects/components).
