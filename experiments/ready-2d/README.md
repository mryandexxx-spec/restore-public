# Authored 2D motion probe

Isolated visual review, based on the existing map renderer and Phaser 4.2.1. This is not a game release or a second saved game. It does not import persistence, grant rewards, simulate ranged combat, or qualify physical iPhone performance.

The probe plays the vendor's existing Idle, Walk, Run and Attack_1 PNG sequences, in four directions and two stock costumes. Timing is read from the matching SCML: 1000 ms for Idle/Walk, 500 ms for Run/Attack_1, 30 frames per second. It applies one common image origin and uniform scale to the whole authored frame. It does not reconstruct anatomy, pose joints, synthesize intermediate frames or recenter each pose. A first cropped preparation was rejected when a sword pose exceeded that crop; the deliverable retains the full 1100×1100 source canvas before uniformly resizing it to 160×160.

## Source and rights

- [Free Warrior 4-direction](https://craftpix.net/freebies/free-warrior-4-direction-character-sprites/), obtained through the owner's authenticated download.
- [CraftPix license](https://craftpix.net/file-licenses/). Use in games and modification are permitted subject to its terms; this is not an open-source asset license. No vendor images, SCML, original archive, edited parts or owner-only embedded review are committed here. Do not upload these assets to generative models or publish a source pack by default.
- The checkpoint contains only our code and non-pixel inventory. Source bytes and the owner-only review are retained separately. The source archive is identified in manifest.json; no authentication URL, token or account information is retained.
- Phaser is MIT licensed. The packaging script embeds the complete Phaser license notice in the standalone HTML. Vendor fonts and unrelated popup graphics are not used.

## Reproduce with authorized source access

Use the existing pinned dependencies in game/package-lock.json. With Pillow installed, run `python prepare_stock.py /absolute/path/to/the/vendor-archive.zip` from this directory. Build using the existing Vite binary with this vite.config.mjs, then run `python package_review.py`. The resulting review/RESTORE-07-ready-2D-probe.html contains its images and engine and needs no external asset requests. `node check.mjs` runs the isolated WebKit checks and records a video; it does not run the game's CI or full regression.

The simple SCML CLI screened earlier is not qualified for the whole source. Hurt uses non-linear curves in every direction; Died also uses them in Front and Left_Side. Walk/Run/Idle/Attack_1 were observed to be linear, but no regeneration from SCML or custom-costume export is claimed. The probe uses already exported PNGs.

## Evidence boundary

This verifies source availability, playback, stock costume consistency and review controls. The art is strongly chibi, with large heads and short limbs. That is a deliberate style of this candidate and is not accepted as RESTORE's character direction. Four cardinal views do not provide eight-direction isometric coverage. Ground speed is a review setting, not a measured game movement calibration. Native motion quality and style require owner review; stock costume playback is not proof of cheap original costume production. Independent weapons, bow/cast poses, own-costume export and game/save/offline integration remain open.

Stock atlases alone contain 73,728,000 uncompressed RGBA bytes, before world textures, mipmaps, render targets or driver overhead. This is not measured process/GPU memory. It must not be added wholesale to the game's near-limit CI artifact without a separate integration/budget decision. No editor or paid character sets were purchased.
