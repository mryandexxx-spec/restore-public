# R5 shared UI Factory

The eight live views are world, scout, battle, collection, squad, hero,
equipment and result. `ui-factory.ts` supplies shared R5 art URLs, SVG symbols,
portraits, collection navigation and presentation components. `ui-r5.css`
uses the same components in both orientations, with safe-area padding, a fixed
viewport and internal book scrolling. Auxiliary settings, workshop, pause,
recovery and update controls retain their original commands and matching skin.

The host in `main.ts` owns authoritative core/save projections. The factory can
request an existing action; it never grants an item, advances combat, writes
storage or confirms its own result. Equipment selection is transient until the
explicit confirmation. Cancellation leaves the save unchanged. The ordinary
asset preflight and revision-guarded transaction still own equipment/costume/
squad commits. Active membership, one-to-three equipped members, unique item
ownership, compatibility, workshop proximity and reward-once remain domain rules.
Result errors use the existing pending operation ID and retry path. No new save
schema, database, ledger, balance or combat tuning is introduced.

## Production art

`public/ui/manifest.json` records content hashes and byte counts of the approved
R5 derivatives: seven independent materials, one portrait frame, five compact
portraits, three 320px detail portraits, the sentinel illustration and an SVG
symbol sheet. Files have content-addressed names and enter the bounded ordinary
offline shell; no screenshot backgrounds, full mock HTML, scenario controls,
mock timers or mock state ship. UI portraits do not load Factory animation packs.
The two original reserve portraits keep their existing visual fidelity. The
portrait expresses identity; the selected costume is shown by the live actor in
the world and battle. These are existing original artwork derivatives, not a
new external asset dependency. No fonts or new packages are bundled.

Collection, squad and hero views show full-body game figures, rather than the
identity portraits used by the compact HUD and scout summary. `ui-actors.ts`
reads the same frame crops, foot/hand anchors, outfit mapping and equipped item
as the actor renderers. Only the visible cards decode sources, one job at a time;
small static canvases retain their pixels and close temporary bitmaps. The hero
detail animates the authored Factory idle (respects reduced motion); original
figures retain their real idle pose. Scroll-out, rerender, close and background
visibility abort pending work and release bitmaps/timers. Preview failure leaves
an explicit unavailable state, never a substituted portrait or save change.
Previews do not add Phaser textures or change selected-squad residency.

World/battle hero switches are compact 50px controls; HP remains visible as a
bar and available in each button's accessible label. The world launchers keep
44px targets, scouting has a broad 56px-high button, and the optional objective
defaults to a small disclosure. Its local UI preference does not touch gameplay
saves. Portrait and landscape share these controls and retain the qualified
joystick geometry and all combat actions.

## Lifecycle and checks

Held joystick/aim inputs are cleared on resize/orientation change through the
existing controls object. Visibility/blur still use explicit pause and resume.
The static battle controls stay mounted while HP, cooldown/charge fills, skill
names and glyphs update from the real view. Modal background content is inert;
focus is contained and closing returns to the caller. Scout preparation returns
to the same actual encounter; result return uses the saved entry point.

`ui-r5-smoke.mjs` navigates all eight real views in portrait and landscape,
checks root bounds, images, visible hit targets and fixed footers, and exercises
cancel/commit, costume, mixed squad, caller return, native held-input rotation,
real IndexedDB abort/retry on retreat and reload. The fault is test-only and
never seeds a save or fabricates a victory. `ui-actions.mjs` drives visible R5
controls for the existing resource, ordinary, direct and Factory journeys;
assertions on domain outcomes remain. Existing PWA smoke owns genuine offline
and coordinated updates. Resource tests retain selected-only packs and refusal
before a failed asset commit. Emulation is separate from physical iPhone
comfort, multitouch and installed PWA acceptance.
