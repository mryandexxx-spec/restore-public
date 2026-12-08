# Modular world art pilot

Delivery encoding update (OPT1, 2026-12-07): original PNG pixel data is preserved exactly in lossless WebP. Original PNG files remain in Git history at f54a0ed; art-masters/image-encoding.json records the pixel-equivalence receipt. Geometry, atlas crops and anchors are unchanged. Six standalone scenery sprites now use display-sized derivatives; the native masters remain in art-masters/world. Historical PNG-byte references below describe the initial source files.

Open the existing game with `?art=pilot` to try the modular world presentation. The ordinary route retains the foundation presentation. Both modes use the same gameplay, saved progress, encounters, rewards, equipment and controls. This is an opt-in visual preview, not a second game or a new save profile.

## Runtime contract

- `src/world-assets.ts` lists stable module IDs, texture keys, relative file paths, normalized ground anchors and projected display widths.
- `src/world-art.ts` builds terrain, paths, bounded water, independent scenery and interaction signals in the existing projection. The renderer owns and destroys the resulting objects on scene changes or layout rebuilds.
- The bridge deck is placed at the actual gate centre. Its state follows committed restoration progress; the walking deck stays below actor feet. The crossing's scouting marker remains at its separate interaction point.
- Water occupies the existing collision barrier. Both original routes around its ends remain visible and passable. Scenery does not add collision bodies or change the map.
- The workshop is an open smithy pavilion over the existing passable interaction area. It becomes warm and functional after its existing restoration transaction. The canopy becomes translucent when it would obscure the hero.
- Solid-looking trees and rocks are placed outside the movement bounds or on existing blocked strips. Small ground marks are flat decoration.
- Cosmetic water/glow animation uses simulation time. Existing pause, visibility and modal behavior remains authoritative.
- The opt-in actor, independent weapon and arena modules share this ground treatment. They remain a representative art pilot, not a finished roster or production animation set.

## Assets and reproducibility

Six original RGBA PNG modules are shipped in `public/world/`: intact/broken bridge, active/cold damaged smithy, pine and rock cluster. Each image is 1254 × 1254 pixels. The two damaged variants were derived from the corresponding intact source while retaining the camera, object placement and footprint. Pixel data is retained as generated; the runtime handles scale, placement and depth.

`public/world/provenance.json` records actual bytes, dimensions, SHA-256, source and per-asset generation attempts. These are original assets generated for this project through native image generation, with no imported third-party artwork. Generation provenance is not an assertion of exclusive intellectual-property rights or commercial legal clearance.

The six files total 6,767,005 bytes; the largest is 1,616,947 bytes. Each fits the existing 2 MiB precache limit. PNGs under `world/` are included explicitly in the existing service worker precache so an opted-in scene can open offline after preparation. Decoded RGBA storage for these six images alone is about 37.7 MB before texture/runtime overhead; compressed download size is not a GPU-memory or performance measurement.

For another module: create one isolated transparent object in the same orthographic 2:1 projection and light direction; retain its source bytes; inspect its ground contact and footprint; add its ID/pivot/width; record measured provenance; place it using existing world coordinates and depth. For a state variant, preserve the footprint and verify the actual changed gameplay state selects it. Do not bake the full map or an alternate whole-world illustration into a background.

The present small set demonstrates independent placement and reuse. It does not qualify mass asset production, a full character animation/weapon pipeline, final artwork quality or sustained device performance.

## Validation and review

The asset contract checks PNG structure, dimensions, transparency capability, hashes, sizes, unique IDs, pivots, release inventory and offline allowlist coverage. The existing browser journey plays real victories and captures the same world location before/after in landscape and portrait. It also checks the opened gate, real workshop upgrade, reward-once and reload. The existing PWA smoke opens the opted-in scene in a fresh offline document and reloads it, checking loaded modules and actual cache entries.

Renderer art diagnostics are read-only: mode, loaded/missing module IDs, committed bridge/workshop appearance and camera coordinates. No debug control changes progress or creates a victory.

Browser evidence is separate from owner visual review and physical iPhone acceptance. Landscape and portrait are both supported at this stage. Actual camera/HUD composition and animation remain visual acceptance questions; audio and the remaining revised interface are separate work.

## Woodland composition and ground light

The world and arenas use uneven groups of full-size painted pines. Taller trees sit behind the playable clearing; fewer foreground trees sit farther outside it. Tint separates overlapping members without mirroring the baked upper-left light. A dark, irregular root-and-needle floor ties outside trunks to the woodland boundary. It does not extend the movement bounds or the bright walkable meadow. No trails continue into this border.

The smithy variants use the same 320-pixel full-image width and original ground anchor; the bridge keeps its qualified deck width and anchor. Tree occlusion fading follows actual hero feet, and arena fading includes live enemies. The original geometry, collisions and interaction points remain authoritative.

`scenery-light.ts` reuses original sprite alpha for directional casts, with soft contact Graphics at the ground. All casts share a screen-right/down direction. The 2D affine projection needs no extra source texture, blur target or lighting simulation. Actor ground shade is created outside the mirrored body/weapon container, so facing cannot reverse the light. Layers are destroyed through the existing scene owners.

Grass keeps its original atlas, pivots, placements and count limits. Muted tints reduce isolated gold highlights. Root beds are based on accepted plant clusters and reuse the placement exclusion predicate with conservative circular footprints, preserving routes, bridge approaches, courtyard, spawns and the quiet arena floor. The broader ground palette and softer trail shoulders are shared by world and arena.

Review the existing real journey captures at matching camera/position/state: bridge and smithy before/after, arena, live attack warning and portrait. A green build does not approve the art, and a static frame does not establish smooth animation or sustained device performance.

## API references

- [Phaser Image](https://docs.phaser.io/phaser/concepts/gameobjects/image)
- [Phaser Loader](https://docs.phaser.io/phaser/concepts/loader)


## Continuous landscape and grounded light refinement

The pilot now treats the playable clearing as part of a larger forest floor. The far material matches the scene background, and broad unbounded meadow brushes replace the opaque bounds-shaped floor. A shared, deterministic low root bank, underbrush and small stones indicate the actual movement stop. Its outer shape varies; existing rectangular physics remains the authoritative traversal limit, so this is not an irregular collision or navigation implementation. World river bypasses remain open. The complete projected plant rectangle is kept outside the movement limit, with smaller low foreground plants. Arena water is painted after broad ground brushes. All margin objects belong to the existing scene lifecycle.

Ground shadows reuse each original image alpha with a fixed screen-right/down ground projection, matching the painted upper-left light. A factored affine transform keeps the ground pivot in place; low bridge decks keep their footprint. Small contact shading remains at roots and stone bases. This is lightweight 2D ground projection, not dynamic/self-shadowed3D light, and no performance improvement is claimed without device measurement.

The existing journey retains matched bridge/workshop states in both layouts and adds real joystick contact with the north-west boundary followed by landscape/portrait captures. Actor attachment screenshots are bounded crops; complete scene captures remain for composition review. Original12PNG bytes, collision, saves, restoration authority, dependencies and workflows are unchanged.


## Forest depth, framing and exploration

`buildLandscapeDepth()` adds static, deterministic exterior groves from the same pine texture: detailed middle trees with root contacts and simpler muted distant silhouettes. Atmospheric separation is encoded in the scenery colors, without a fog overlay on the playable floor. Detailed trees retain their painted light; only flat silhouettes may be flipped. Complete upright tree image quads stay outside the playable rectangle and the arena river. The placement envelope covers the current portrait and landscape corner views; it is a bounded scene treatment, not an infinite-world streamer. Approximately320 additional tree images reuse one existing texture. That count still adds rendering work and is not a mobile performance qualification.

The pilot retains its accepted actor scale. World focus moves inward near map limits; a responsive inset constrains the actual interpolated camera and resize result to keep the hero in the reviewable play frame. Arena focus includes the nearest living threat, addressing the previously cropped portrait entry. Collision geometry remains independent. These insets are checked against actual captures; they do not prove every future HUD or device configuration.

Free-world locomotion is1.5 times the hero's existing combat speed in both presentation modes. Analogue magnitude and relative hero speeds are preserved. Arena movement, dodge, enemy pursuit and combat timings keep their authored values. Faster exploration uses the same authoritative movement adapter and save/checkpoint path.

The existing mobile journey measures actual full/.4-stick displacement over fixed simulation ticks, walks the real northwest and southeast limits in both layouts, and traverses both original river bypasses while the bridge is closed. It keeps matching restoration views and records initial hero/threat framing. Full-scene art evidence uses high-quality JPEG to leave the existing bounded artifact room for two short continuous motion videos; source PNGs remain exact and unchanged. Actual images/video and physical owner feedback determine visual acceptance.

## Local daylight and living environment

The same bounded painted floor now serves world and existing arenas. Daylight is a small set of warm clearing/cool woodland fields baked into that floor with alpha-preserving source-atop compositing. Each scene owns exactly one floor and releases it on rebuild/shutdown. Source PNGs, river/collision data and gameplay remain authoritative.

Scenery casts reuse the original alpha with a cached nine-tap soft penumbra, at most 400 × 400 pixels per source frame. Reference-counted cast owners release their derived textures when the last instance is destroyed. Actor shadow projection and character production stay separate. One 64 × 64 radial brush supplies 12 world / 5 arena air flecks; committed workshop restoration enables two hearth spills and four chimney puffs. No screen filter or per-frame texture upload is used.

Grass rotates at its measured root by at most 0.02 radians with unchanged scale and placement. Grass, water and air use simulation time, including pause and visibility behavior. Arena centre remains low detail for combat silhouettes and actual telegraphs; original blocker footprints remain unchanged, covered by existing low rock clusters without a raised geometric platform.

Browser diagnostics verify world/arena texture ownership, bounded casts, committed forge state, actual cosmetic motion and modal freeze during the existing journey. These checks do not establish natural character motion, final art acceptance or sustained physical iPhone performance.

Native scout navigation also retains one latest open/decline intent across an ordinary checkpoint ACK. Those two buttons stay actionable during checkpoint writes; non-checkpoint operations and all battle entry/reward guards remain unchanged. The mobile journey preserves its original single-click checks and adds labelled checkpoint-overlap probes through real production handlers, checking one durable revision and unchanged balances/entitlements/equipment.
