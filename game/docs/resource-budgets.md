# Resource budgets and optional character packs

OPT1 separates install bytes and runtime image residency from CI evidence delivery.
It uses the existing Phaser/Workbox pins and adds no dependencies. Gameplay rules
and save schemas are unchanged.

The 13 initial painted PNGs have exact lossless WebP masters. Exact decoded RGBA
equality was checked against every original, including RGB under transparent
pixels. Dimensions, crop rectangles, hand/foot registration and resolution stay
fixed. `art-masters/image-encoding.json` records both byte hashes and pixel hashes;
original bytes remain in public Git history at `f54a0ed`.

Factory catalogue metadata declares content-addressed image paths and dimensions.
Only the selected squad's current costumes and equipped item layers load into
Phaser. Default Factory residency is four images instead of eight. Old body/item
images are removed after the actors switch textures; removing a reserve also
releases its images. A changing selection temporarily pins the new images until
the ordinary save transaction finishes. The manager does not preload the roster
or keep all costumes just because they are owned. Factory also skips unused
legacy player bodies and direct-clip images, retaining the shared enemy/equipment.

Optional Factory images do not enter install precache. A same-origin CacheFirst
route accepts only fingerprinted Factory WebP paths and HTTP 200 responses, with
at most 64 cached entries and purge on browser quota error. Existing world,
technical and direct-pilot assets remain in the small common precache. Their
families must be reconsidered if they grow; this is not unlimited world streaming.
Content-addressed URLs keep different versions distinct. An old open client can
continue with cached images; an uncached image removed by a later deployment can
fail, and then its attempted selection is refused. No substitute art is saved.

Equipment, costume and squad operations first validate the existing domain action
and prepare required images, then execute the existing revision-guarded durable
transaction. A missing offline pack produces a recoverable notice and preserves
the previous selection/revision. Failed or timed-out preparation explicitly cancels XHR and image decoding before clearing the loader; a late response cannot insert an untracked texture. A real missing-layer/delayed-layer test checks rollback, stable texture count and complete retry. Cached choices and a prepared squad reopen
offline. Browser eviction still requires reconnection; browser storage is not a
guaranteed permanent download library. Native worker waiting/activation remains.

| Resource | Current enforced budget |
| --- | ---: |
| Common install precache | 16,000,000 bytes |
| Optional image file | 750,000 bytes |
| Selected squad estimated RGBA | 48 MiB |
| Optional disk cache | 64 entries |

The post-PWA Vite build hook follows the resolved output directory, including alternate candidate builds, and keeps normal/candidate budget receipts separate. `resource-budget.mjs` records the size inventory before checking the
budgets, verifies image fingerprints and excludes optional catalogue files from
install precache. Total optional catalogue bytes are reported, not capped by the
size of a small current roster. Adding unused catalogue entries cannot increase
the selected-squad plan. Estimated RGBA is width × height × 4, not a measured total
GPU allocation or a promise of FPS, heat or startup improvements.

`resource-smoke.mjs` checks a real cold installation, selected-only residency,
absence of Factory images in actual precache, failed offline selection before
commit, online body/item replacement, reserve eviction/re-addition, warm offline
choices and portrait offline reload. Existing game/direct/factory journeys and
PWA checkpoint-coordinated update smoke remain. A synthetic catalogue expansion checks
planning scope, not the performance or art quality of a thousand playable heroes.

Codex review artifacts use the source-bound reports in [Codex checks](codex-checks.md); earlier hosted packages are described in [historical CI evidence](ci-parallel.md). The former combined 20/25 MB review-transfer gate is retired; it was not a runtime resource limit. Missing or invalid mandatory evidence still fails verification. Preserve original media and actual storage/retention observations; the game budgets above remain enforced.


## Unified roster

The ordinary entry point owns the three original heroes plus Ivan and Yaga; a
squad still has at most three members. Only selected Factory members contribute
to `factoryAssetPlan`; original members use their existing common assets. Both
renderers share one ordinary progress store and transaction path. Existing
ordinary saves receive missing starter heroes/items idempotently; balances,
upgrades, rewards and the selected squad stay intact. The historical
`?combat=factory` save family remains independent and is not merged for rewards.

Factory release timing and authored hand emitters apply per Factory hero, not
globally to mixed-squad weapons. The primary roster uses the authored Factory
weapon names for Ivan/Yaga. No new image catalogue entries or runtime
dependencies are introduced. The mixed-roster WebKit journey is part of the
existing Factory smoke, including actual combat swaps and offline reopening.


## Scenery and review delivery

Six full-image props use precomputed display-sized WebP derivatives. The original
1254 px masters and the retired pre-R5 portrait live outside the Vite public tree.
The two atlases retain native frame coordinates and pixels. A prop keeps its
normalized anchor and projected size. Rebuild only when a master or its required
display size changes using the offline Pillow script `scripts/scenery-delivery.py`.
Commit the resulting image and provenance together. Game builds consume these
files directly. The build reports world texture RGBA and checks the per-image
8 MiB limit. Region area must grow through bounded sections and shared scenery,
with section transition and eviction checks before shipping new layouts.

The Codex evidence layout preserves original native media and all reports without repacking the entire game and captures into a second archive. The existing per-capture assertions, source identity and completeness checks still apply.
