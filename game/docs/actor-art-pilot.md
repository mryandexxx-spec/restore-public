# Painted actors and arena pilot

Open `game/?art=pilot` to use the painted presentation. The ordinary `game/` route
retains the technical presentation as a comparison/fallback. Both URLs use the
same actual save, equipment, progression, encounters and combat rules. Switching
presentation does not grant items, reset restoration or create a separate profile.

## Included presentation

- One original empty-handed human body, one alternate costume, one stone/root
  opponent, a portrait, and a separate equipment texture containing blade/staff.
- Nine authored keyposes per body: idle, two walk keys, windup, strike, cast,
  dodge, recoil and defeated. Pose selection follows fixed-step simulation time.
  The two human bodies use independently moving lower-leg crops during walking;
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

The battle core, content definitions, collision, economy, durable save, rewards and
service interfaces are unchanged. Existing procedural sound remains in use.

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
The human walk adds three runtime sampling frames from the original idle cell:
an overlapping tunic/torso and two separate legs. Hips, soles and crop bounds are
measured separately for each costume. Leg length and rotation follow its sole
trajectory; shoe width stays fixed. No source PNG is rewritten or repacked.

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
cannot create the missing opposite step. The human bodies therefore reuse the
separate original idle legs in a 0.68-second alternating plant/swing cycle, with
brief double support and a lifted returning foot. The movement plane determines
the foot trajectory, while the torso, facing and gripping hand retain their
original orientation. This is a bounded sprite-part pilot, not a fully authored
animation set. It uses no new source pixels, whole-body half-cycle flipping,
external rigging dependency or changes to combat timing. The original walk frames
remain available, and the enemy uses them until its own gait is authored.

There is one idle key and two mirrored side views. The torso remains a single
painted view; eight directions, bent-knee articulation, production-quality gait
and individual animation sets for each skill are not claimed. Actual paired
walking frames require visual review in addition to the matrix checks.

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
The walk contract checks continuous opposite support phases and that measured
leg crops remain inside the original source. During the browser journey actual
leg image matrices are checked against planted or lifted sole targets; the body
foot/root and independent weapon/grip checks remain in force.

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
