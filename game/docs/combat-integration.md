# Combat presentation integration standard

The fixed60Hz core owns attacks, projectile motion/contact, HP, cooldowns, charge,
AI, rewards and save receipts. Render scheduling and presentation have no write
access to that authority. A capped catch-up frame drops wall time; comparing
outcomes after different wall-clock durations would be misleading. Compare the
same authoritative ticks and inputs instead.

## Reuse the current recipes

| Layer | Source and ownership | Lifetime / bound |
|---|---|---|
| Release, flight, wall | `projectile-visual.ts`, `projectile-art.ts`, `projectile-feel.ts`; authored emitter → fixed flight → actual swept endpoint | Wall and expiry remain distinct; no successful-hit cue on a miss |
| Body contact | `projectile-body.ts` and registered `body-hit-data.ts` | Visible body bands; gameplay navigation and melee reach are separate |
| Slash, hurt, death, dodge | `feedback.ts`, `combat-feedback.ts`, `actor-accent.ts` | Contacts420ms, fatal750ms, blade280ms, dodge480ms;96/48 decorative fragments at60/30FPS,24 with reduced motion |
| Enemy warning | `drawWarnings` reads the real warning boundary and remaining time | Essential warning/contact marks never consume the decorative budget |
| Sound | `CombatCues`, `SoundPort`, `sound-recipes.ts` | Read-once IDs; six active SFX, two lazy variants per recipe,55ms identical-cue grouping |
| Camera | `CameraImpulse` | Confirmed skill/ultimate hit only;3CSSpx maximum,180ms settle,280ms retrigger gate; reduced motion disables it |
| Result and persistence | `main.ts`, `persistence.ts`, `progression.ts` | Result commit starts immediately;700ms visual reveal except retreat; durable receipt owns reward |

See [projectile feel](projectile-feel.md), [body hits](projectile-body-hits.md),
[visual feedback](combat-feedback.md), [sound/camera](combat-sensory.md),
[resource budgets](resource-budgets.md) and [PWA](pwa.md) for detailed contracts.
Original sound synthesis adds no external sample licence or media download.
Do not add another audio stack, gameplay timer, global timeScale, invented hit
radius, per-frame effect allocation or a duplicate hit consumer. New hero art
uses existing registered anchors, poses and selected-squad resource planning.

## Reproduce the affected checks

Use the pinned Node/npm and committed lock; run typecheck and native tests before
the one existing public game job. Do not copy the historical LAB/qualification
suite into this check. Browser setup is owned by that job; it supplies WebKit
for game/rendering and Chromium for actual service-worker/offline transitions.

| Check | Evidence it supplies |
|---|---|
| `projectiles.test.mjs`, `feedback.test.mjs`, `sensory.test.mjs` | Golden per-tick outcomes, real hit/miss/wall/cancel facts, sound ownership/headroom, late resume, cue/camera lifecycle |
| `combat-integration.test.mjs` | Joint sound/feedback/camera consumers on melee, both bows, ice and fire; identical per-tick state at60/30, jitter, dropped frames, effects off/reduced;128 simultaneous contacts retain essential marks within96/48/24 decorative fragments |
| `smoke.mjs` | Real world/scout/decline/arena/aim cancel/skills/dodge/result/return; victory/replay reward-once, upgrade, interruption recovery; both layouts and30/60 preference |
| `direct-combat-smoke.mjs`, `factory-game-smoke.mjs` | Existing actual loadouts and durable equipment/costume changes in both orientations |
| `mixed-roster-smoke.mjs` | Same ordinary profile across old/Factory heroes, actual arrows/casts/strong contact; live60→30→60 preference, mute/reduced,650ms paused core/audio/feedback cleanup, explicit resume, retreat/no reward, reload/offline |
| `feedback-review.mjs` | Matched A/B renderer ticks, real image differences, warning and contact, result settling, pause and retreat; separate real-clock motion capture |
| `pwa-smoke.mjs` | Delayed/failed installation, working old shell, busy-window veto, coordinated multiwindow update, second foreground update and offline reopen with the same save |

The read-only `restoreGame.snapshot()` is for inspection; it cannot win fights,
seed saves or bypass the actual UI. Fixture replays are labelled separately from
real journeys. Render receipts prove the requested core tick was drawn, not
physical input latency. The16.7/33.3ms latency proposal is not a measured phone
claim. Synthetic blur and emulated reduced motion do not establish OS behaviour.

## Visible release identity

The header displays `v<appVersion> · <7-character source SHA>`. Settings shows
`Версия <appVersion> · сборка <short SHA>`. Both use the running bundle's embedded
build metadata. Offline documents never fetch a new version string to relabel
old code. Development without recorded provenance says `dev`. Package and lock
root versions must agree; the exact public CI head and published merge have
different source SHAs even when their trees match.

Reviewers verify label text, bounds and absence of Settings overlap in portrait
and landscape, plus reload, selected profile and offline/update journeys.
`build-info.json`, worker proof and strict storage fencing retain their existing
roles; a visible label cannot authorize a worker or storage write.

## Entry while a checkpoint commits

A native Enter click in an open scout remains available while an ordinary
checkpoint commits. The host retains only that encounter ID, waits for the ACK,
and then uses the existing begin-encounter transaction at the new revision.
Decline, pause, failure, scene/encounter change or disposal discards the intent.
Other pending writes still disable entry; updates cannot prepare while entry
is queued. No session or reward exists before the ordinary transaction commits.
The mobile journey forces a competing checkpoint at native pointer-down and
checks one click, two receipts (checkpoint then entry), and cancellation controls.

## Acceptance limits

Exact source/base/tree CI, artifact, guarded merge and live Pages identity are
technical delivery gates. Listening/comfort on an installed physical iPhone,
OS interruptions, process kill/eviction and sustained FPS/heat/battery remain
separate. An automated pass does not accept art or enjoyment for the owner, close
the full visual milestone, authorize new battle formats or allow mass content.
