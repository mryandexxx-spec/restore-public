# Character Factory — CF0/CF1 experiment

Original 2D production experiment, isolated from the game. One 3/4 humanoid,
two source outfits, idle/walk/sword/bow/cast authored in native Rigby2D data.
No vendor character art, demo motion, external generation service or runtime IK
implementation. Upstream code is MIT OR Apache-2.0; see vendor/rigby licenses and PIN.json.

The engine creates a weighted native skeleton, authors five original clips,
compiles outfit skins, bakes CPU frames and exports Phaser atlases with an
event/socket sidecar. Bow uses two hands and a native weighted string mesh;
magic has its own staff/gesture/charge/release/recovery sequence.

The source atlas is an original generated master. A per-master normalization
mask removes the sleeve included in its torso cells. This is measured production
work, not an automatic single-image-to-character claim. All other views, another
body archetype, the price of further original costumes, and production art
acceptance are unqualified. The ochre sample changes torso/pelvis shapes while
reusing the arm/leg materials; it is a limited compatibility control.

Node 24 (no npm dependencies for native rendering):

    npm test
    npm run build

Open dist/index.html via HTTP after providing Phaser 4.2.1 as phaser.min.js.
The bounded public CI supplies Phaser and WebKit from the game's existing
lockfile and produces a review artifact. It does not run the game suite or
change the game/Pages. Device and owner visual acceptance remain separate.

Keep the master, native projects, authored motion, atlas provenance and hashes
together. Build output is ignored. The recipe currently accepts the two declared
outfits and one declared view. Unsupported combinations fail explicitly.
