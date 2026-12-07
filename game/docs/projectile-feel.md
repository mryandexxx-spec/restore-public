# Projectile presentation review

The `feel=before` URL parameter selects the original projectile drawing. Omit it for the revised drawing. It never changes equipment, simulation, storage or rewards. The factory trial remains `?combat=factory`; both views use the same isolated factory save.

The revision replaces the fixed 90-unit departure correction with a release-time predicted contact distance. It uses the original swept ray against the then-current walls and living actors only to calibrate presentation. There is no homing or change to collisions. The projected path starts at the registered weapon socket and approaches torso height (72 image units above the ground in the existing enemy artwork). After the original predicted endpoint, a miss continues along the real ground ray. The arrow artwork follows its screen-space tangent and is registered at its tip. Fire and ice have distinct silhouettes.

Enemy and wall effects retain a snapshot of the exact last projectile position. Their artwork uses the same transform as the flight, preventing a jump to the enemy's centre. Expiry has a quiet fade and does not emit a hit event, deal damage or grant charge. Fixed-step simulation, gesture timing, multishot damage partition and projectile ownership remain authoritative. Enemy hit cues now use the shared combat feedback lifecycle. There are no independent effect timers, camera changes, extra audio stacks or gameplay pauses. Return/result screens suppress flights; the shared feedback layer finishes fatal contacts on the result scene before the result panel appears.

`public/actors/projectile-feel.svg` is original RESTORE artwork authored as three 96×48 cells on a 288×48 transparent canvas. It has no external images, fonts, scripts or filters. Decoded base pixels: 55,296 bytes before renderer overhead. Phaser loads it through the existing actors offline allowlist. Sprite images are reused, with at most 32 inactive images retained per scene; active flights retain the core's existing bounds. The Graphics object already owned by the scene draws trails and brief contacts.

## Verification

- `tests/projectile-feel.test.mjs`: 864 deterministic 300-tick cases over four weapons, three distances, four world directions, single/parallel/ultimate patterns, hit/moving-target miss/wall/dodge cancellation/swap/retreat. The baseline digest was generated from the original core at `8dff129be1a5922e7037fe3e40b3ee96bd019a5e`, before rebuilding the modified sources. The recipe is `tests/projectile-cases.mjs`. Each case hashes all dynamic gameplay state per tick, excluding cosmetic effects, effect serials, static content and the new decorative visualSpan. Static content and outcome recipes are the same. This checks much more than final damage alone; it does not measure phone latency or sustained performance.
- Socket, tangent, continuity, immutable contact snapshots, outcome distinction and offline asset tests.
- `tests/factory-game-smoke.mjs`: actual world/scout/arena/retreat/return, both URL variants, four loadouts, two orientations, independent outfits, reload, ordinary-save isolation, before/after frames, and a short continuous revised-flight recording. Original baseline and local A/B recordings are retained separately in the review evidence. It uses real UI commands and read-only diagnostics.
- `tests/projectile-review.html` + `.ts` are a test-only fixture served by Vite development, excluded from the production build. `node tests/projectile-review.mjs` with a dev server on port 4173 captures identical fixed-tick A/B states through the actual renderer/core. Four weapon fixtures cover both mirror directions and both phone layouts, with release/flight/contact images and a trace. This fixture has no persistence or reward implementation and must not be presented as an ordinary player journey.

Existing game CI runs the affected domain contracts and required mobile/PWA smoke. Historical lab/qualification tests are outside this change. Physical iPhone art acceptance and sustained performance remain separate.

Artifact budget: full resolution frames and every assertion are retained. Scenic JPEG capture uses quality 72, while the pixel-based PNG checks remain lossless. The revised-flight recording starts just before the authored release, includes contact and recovery, and uses the actual 430×932 viewport. Existing baseline recordings remain in the saved comparison evidence. The complete CI dist/evidence archive uses xz -9e without deleting outputs or increasing the 25 MB limit.

## Ranged reach and scale revision

Default auto acquisition ranges: ice staff 235→360, fire staff 215→340,
bow 270→420, composite bow 305→460 world units. Ranged offensive skills apply
an explicit optional weapon `skillRangeMultiplier` of 1.5 to their original
range. Healing/ward ability2 and melee ranges are unchanged. Speeds, collision
radii, damage, shot count and cooldowns are unchanged. Collision still resolves
the swept ray and respects walls; image scale does not enlarge hitboxes.

Arrow image scale is .82 instead of .46; magic 1.05 instead of .55. Longer and
higher-contrast trails follow the same registered sockets and actual contact.
The historical 864-case golden remains checked with its original range inputs;
separate current-content tests exercise the extended edge and blocking walls.
