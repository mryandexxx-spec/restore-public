# Painted creature production reference

Open **Settings → Образцы: волколак и Горыныч**, or `creatures.html` in the same
game deployment. This isolated Phaser reference never opens the ordinary save
database or grants rewards. It is not the story boss or a reusable encounter
engine. Return to the game through the link; ordinary progression is separate.

The wolf has idle, locomotion, anticipation/bite/recovery, hit and terminal death.
The dragon uses one body and one shared head/neck set, three independent HP pools
and a single serial scheduler. Target buttons or visible skulls choose priority;
melee, bow and magic approach and damage all three targets. Three removed heads
finish this reference. The head roles are projectile, breath sector and close
lunge. Timing, damage and reach are reference values, not production balance.

The controls expose original motions, reflection, pause, masks and explicit
unloading. A failed, corrupt, cancelled or missing offline pack leaves the
previous sample unchanged. Warm cached samples can reopen offline; an evicted
pack honestly needs reconnection. These are browser checks, not physical iPhone
performance, process-kill recovery, or artistic acceptance.

## Authoring and replay

The three exact transparent masters, original generation prompts, rights notes,
registration and export hashes are in `art-masters/creatures/`. Sources are
original project drawings; no external animation service, vendor monster,
skeletal solver, complex 3D or purchased dependency is involved.

The existing registered-raster Factory provides the canvas/pivot, opaque
silhouette composition, action-event, deterministic export and fingerprint
conventions. `build.py` adapts its piecewise affine remap from the own public
source at `063c2466d1c18b2edf5226e1ba9fc2e158f54670`. SciPy samples replace
OpenCV. Head/neck drawings use this registration. Occluding quadruped legs
rejected the biped correspondence topology in visual review; the final wolf
uses twelve whole authored walking drawings and whole action drawings instead.
This explicitly qualifies a limited anatomy adapter, not a universal biped rig.

From `game/`, using Python 3.12.16, Pillow 13.0.0, NumPy 2.3.5, SciPy 1.17.0:

```sh
python scripts/creatures/build.py --out /tmp/creature-a
python scripts/creatures/build.py --out /tmp/creature-b
diff -qr /tmp/creature-a /tmp/creature-b
python scripts/creatures/install.py /tmp/creature-a
npm run typecheck
npm test
GAME_BUILD_MODE=demo npm run build
node tests/creature-smoke.mjs
```

The exporter produces 64 registered 256² cells: wolf 4 idle/12 walk/12 action/
4 hit/8 death; shared head 4 idle/8 action/4 hit/8 down. Death holds its last
frame. Head roots are `(168,238)`, wolf origin `(128,220)`. Head skull contacts
follow the same registration as the displayed frame. A 32² alpha occupancy grid
gives an explicit 8 px source-cell collision tolerance; the skull area additionally
limits head targeting. This is not pixel-perfect continuous collision.

Runtime files are WebP quality 80 with lossless alpha, checked fingerprints and
the original 256² cell dimensions. This is a new image encoding choice; it does
not alter OPT1's lossless old-asset contracts or their tests. The original masters
remain unchanged outside the runtime. No authoring or generation occurs in CI
or on the phone. Repeat export byte hashes, rather than a repeated prompt,
provide reproducibility.

The four new optional files total 769,626 bytes: wolf 447,152, dragon 322,474.
Each remains below 750,000 bytes, 2048 px per axis and 8 MiB decoded. Estimated
wolf RGBA is 10 MiB; shared heads 6 MiB plus 432,128-byte body. The sample also
loads only its current hero layers; the worst authored old/new transition stays
below 48 MiB. These estimates omit driver padding, mipmaps, render targets,
temporary image decode and the rest of the Safari process.

`CreaturePacks` verifies byte length, full SHA-256 and decoded dimensions before
adding textures, serializes cancelled preparations, removes partial loads and
commits only after old sprite references are hidden. Optional images share the
existing 64-entry fingerprinted cache with Factory packs and are excluded from
install precache. Release destroys textures and removes image sources. The
ordinary game does not preload these samples. Cold direct opening uses worker
identity preparation. When an older worker does not yet know this auxiliary HTML,
the reference first requests a cooperative update instead of reloading that same
uncached HTML in a loop. The exact reference URL and an explicit stateless tag
permit this request; every durable game-root window still has to acknowledge its
ordinary checkpoint. The reference freezes its own disposable scene and never
opens or writes the ordinary save database. Legacy reference windows do not vote
on ordinary checkpoints or prevent a game-root update. Failed preparation has a
finite deadline and a visible retry button; no cache or progress deletion occurs.

The native smoke records real motion in both orientations, all three roles on
all heads, full phases, hash failure, cancellation, offline/eviction/retry,
texture deletion and an unchanged ordinary durable profile. No hidden damage,
teleport or victory command is used. Numerical thresholds here are resource
contracts or fixtures; art and physical device gates remain separate.

Motion evidence follows the existing full-frame review encoding: pinned
Playwright FFmpeg / VP9 CRF36, all native frames, viewport dimensions and timing
retained, with native and review hashes in the receipt. The same full-frame encoding also applies to the direct-combat review recording; the exact screenshots and gameplay assertions are retained. This does not re-encode
runtime paintings or discard evidence. Motion preview triggers the same serial
scheduler without a three-second idle wait in the recording; combat checks still
use ordinary UI attacks and the autonomous scheduler. No frame is cut afterward.
