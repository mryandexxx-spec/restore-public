# Character Factory — CF0/CF1 experiment

Original 2D production experiment, isolated from the game. One 3/4 humanoid,
two source outfits, idle/walk/sword/bow/cast authored in native Rigby2D data.
No vendor character art, demo motion, external generation service or runtime IK
implementation. Upstream code is MIT OR Apache-2.0; see vendor/rigby licenses and PIN.json.

The engine creates a weighted native skeleton, authors five original clips,
compiles outfit skins, bakes CPU frames and exports Phaser atlases with an
event/socket sidecar. Bow uses two hands and a native weighted string mesh;
magic has its own staff/gesture/charge/release/recovery sequence.

The body study supplies a complete standing reference, registered teal/ochre cores
and painted grips. Landmark coordinates use the original 1254-pixel study grid.
The body carries continuous paint across the neck, belt and hem. Local shoulder,
elbow, cuff and boot weights attach the original loose limbs. Grip and open-hand
art follows each forearm. The bow draw uses native rotation and projected length
keys for the near elbow. Shared motion keys drive both costumes.

The specimen covers one view. The arm articulation is still a projected 2D
pose, particularly visible on the drawing elbow. Character production cost
and device/owner acceptance remain open.

The right-facing gait uses separate knee and elbow bend directions. The hands counter-swing during walking, and the support foot moves at the nominal ground speed used by the viewer. Combat poses include hip, chest and free-arm keys. Editable projects use lossless ZIP compression and are reopened with the native reader during export.

Node 24 and Python 3 (standard library for ZIP packaging):

    npm test
    npm run build

Open dist/index.html via HTTP after providing Phaser 4.2.1 as phaser.min.js.
The bounded public CI supplies Phaser and WebKit from the game's existing
lockfile and produces a review artifact. It does not run the game suite or
change the game/Pages. Device and owner visual acceptance remain separate.

Keep the master, native projects, authored motion, atlas provenance and hashes
together. Build output is ignored. The recipe currently accepts the two declared
outfits and one declared view. Unsupported combinations fail explicitly.
