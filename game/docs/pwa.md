# Game PWA shell and update contract

OPT1 optional resources (2026-12-07): Factory images now use immutable content-addressed paths, load for the selected squad and stay outside install precache. A same-origin CacheFirst cache retains at most 64 images. A new outfit/equipment/squad selection prepares its required images before the ordinary durable operation; an unavailable image refuses that selection without changing progress. Previously prepared packs support offline use until browser storage eviction. Shell update still uses native waiting. See resource-budgets.md for boundaries and verification.

The game has its own manifest, service-worker scope `/restore-public/game/`, bounded cache and IndexedDB namespace. It does not import historical qualification progress.

## Offline shell

Workbox generates a precache from the local game HTML, hashed JS/CSS, shipped actors, launcher icons, manifest, build metadata and license notices. Each precache file is limited to 2 MiB. No remote/runtime cache, arbitrary navigation fallback, API response or other application route is added. Only the game scope root and `index.html` may fall back to the cached game document. Unknown URLs retain their own result.

The build's installed worker script graph includes `build-info-sw.js`. An explicit `RESTORE_GAME_BUILD` request over a MessageChannel returns the installed worker's build identity. The application must distinguish the bundle, active worker, waiting worker and controller identities. First install uses `clientsClaim:false`; an initially open online document can remain uncontrolled until navigation while the shell is already installed.

Offline readiness means the bounded shell installed successfully and its active worker identity was verified in that browser context. It does not promise permanent storage, a completed save write, account backup, standalone installation, or protection against browser data removal.

Startup observes the exact registration's `updatefound` and worker `statechange` events until its active worker reaches `activated`. The container's `ready` promise alone is insufficient because it can resolve while that active worker is still activating. First-install precaching has a bounded 120-second preparation window and visible installation/activation status; crossing 20 seconds is not a failure. The timeout rechecks current state before rejecting, including after a suspended page resumes. An already activated registration is immediately usable while another worker installs or waits. An empty failed registration receives one normal registration attempt; prepared offline launches do not require it.

The single identity request to the identical active worker/controller has a 15-second response limit. The page rechecks the exact worker objects, activated state, scope and build after the response, before accessing saves. Failure messages identify the failed preparation phase instead of hiding it behind one generic worker message. Installation, activation and identity failures do not reset storage or bypass this proof.

The first-install PWA smoke holds a real precache response for at least 23 seconds after observing an installing worker. Until release it requires visible loading, no error, no active/controller worker and no save database. It then requires successful startup with exactly the initial navigation plus one application-owned control reload, without a test-owned reload. Focused lifecycle unit checks cover activation transitions, failed/replaced candidates, timeout state rechecks and listener cleanup.

## Native waiting updates

There is no forced `skipWaiting`, update coordinator, countdown, automatic update reload or permission inferred from a missing response. The first uncontrolled installation navigates once before any game save access, so its document receives the installed controller. Subsequent prepared offline launches reuse the existing registration; they do not depend on a new online registration request. Workbox uses `skipWaiting:false`, `clientsClaim:false` and prompt registration. The imported identity script blocks the generated worker's generic `SKIP_WAITING` message before Workbox can handle it.

A newly installed worker therefore remains waiting while an old controlled client is open. The game reports the update as waiting and asks the player to leave safely and close the game's tabs/windows. The browser activates naturally after the old controlled clients close; the next matching launch uses the new shell. Closing a tab is not itself proof that an outstanding write committed: the host must save checkpoints and confirm durable outcomes through the normal storage transaction.

Natural waiting is paired with storage build fencing. Before adopting a different build, the host verifies the actual active worker and matching mandatory controller against its bundle, then uses a compare-and-set adoption against the previously observed persisted build. Each mutation rechecks the persisted build and revision transactionally. A late old document, including a formerly uncontrolled one, cannot silently demote the store or write through a new build's fence. Worker identity failures or an incompatible saved schema are explicit blocking conditions, never grounds to reset progress.

The store remains the sole authority for durable progress. An update does not move battle state between builds. Reloaded battles recover to their committed world checkpoint without inventing combat rewards; future recovery policies require their own migration and gameplay checks.

## Bounded browser verification

The regular build identity is the exact source SHA. Public CI alone may set `GAME_SW_TEST_REVISION=candidate-a` or `candidate-b`; this produces distinct worker/bundle identities from the same exact checkout while retaining the original source SHA/tree in provenance. These are synthetic release identities, not evidence for an untested future schema.

The focused PWA smoke must exercise real registration, a prepared fresh offline document and saved progress, a negative uncached context, a new worker left waiting while an old game is open, and native activation after clients close. During that transition it asserts that only the uncontrolled observer remains and passively observes the exact waiting worker's `statechange` within 25 seconds. Identity messages resume only after activation: repeatedly messaging the outgoing worker can keep it busy while the browser waits for it to become idle. It must check the preserved profile and a subsequent real mutation after relaunch. Mobile WebKit game/storage results and Chromium worker results are separate evidence. Physical iPhone Safari/standalone lifecycle, process termination, storage eviction, heat, battery and sustained frame-rate acceptance remain separate.
