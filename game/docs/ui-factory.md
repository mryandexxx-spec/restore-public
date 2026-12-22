# Shared UI Factory

The ordinary campaign uses the collection host in `ui-factory.ts` and the
responsive panels in `hero-hub.css`. The hero hub owns navigation, scroll,
filters, the selected slot, active tab and local proposals. The hero components
share the same identity, explicit party position, XP bar and slots. World,
scout, battle, result and the legacy profiles retain their existing R5 shell.
Settings share the new tokens. Pages inside the dialog are local view state.
The demo grant and clip switch are under About. This is presentation only.
The existing demo ledger still authorizes mock purchases.

The host in `main.ts` owns authoritative core/save projections. The factory can
request an existing action; it never grants an item, advances combat, writes
storage or confirms its own result. Equipment selection is transient until the
explicit confirmation. Cancellation leaves the save unchanged. The ordinary
asset preflight and revision-guarded transaction still own equipment/costume/
squad commits. Active membership, one-to-three equipped members, unique item
ownership, compatibility, forge availability and reward-once remain domain rules.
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

The collection and overview start with identity portraits. Players can switch
to the game figure. The squad, equipment and wardrobe use actual actor previews.
`ui-actors.ts`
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

## Extending the panels

- `hero-growth.ts`, `hero-gear.ts` and `hero-skills.ts` render domain quotes
  and read-only comparisons. `hero-values.ts` resolves the prospective wearer's
  grip, timing and effects. A hypothetical item or training illustration is
  local display data. Use the actual action for confirmation. A changed
  revision invalidates the proposal.
- `hero-wardrobe.ts` uses only registered looks. The uncommitted candidate
  goes to the existing one-at-a-time preview loader. A matching ready frame
  is required even in reserve. The host still performs asset preflight.
  Only the saved appearance can be active on reopen.
- Extend the original 48-unit paths in `hero-symbols.ts` alongside the kit or
  item definition. These inline SVGs use the current text color. Match active
  indices in HUD and menu. Status glyphs come from `battle-status.ts` through
  `battle-display.ts`, which also owns the live eligibility display.
- From game, first compile test sources. Run `node art-masters/ui/valley.mjs`
  with Inkscape and ImageMagick for the original seeded scenery, and
  `node art-masters/ui/outfits.mjs` with ImageMagick for the ten body-only
  crops. These offline production steps update the UI manifest. Verify the
  hashes, dimensions and source rectangles, update `ui-assets.ts` and retire
  replaced derivatives. Run the UI art and resource-budget tests. The
  manifest currently totals 597,511 bytes including the 84,476-byte valley
  and the 19,566-byte strip. Neither generator runs on clients or deployment.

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
