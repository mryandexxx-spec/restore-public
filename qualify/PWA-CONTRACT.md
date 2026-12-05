# Qualification PWA platform contract

This technical fixture qualifies a small offline shell and a cooperative update protocol. It does not provide account sync, a cloud backup, payments, production deployment compatibility, or on-device performance evidence.

## Build and cache

The regular release ID is the exact source SHA embedded in the application and in the installed worker script graph. The public build-info source SHA is never substituted with an update-test identity. The browser reports the bundle ID, active worker ID, waiting worker ID, control status, cache readiness, and update phase separately.

The existing handwritten manifest remains authoritative. Vite PWA uses generateSW with prompt semantics, manual native registration, skipWaiting:false and clientsClaim:false. The generated worker imports a tiny build identity script and the original update coordinator. Its generic SKIP_WAITING message is blocked by the earlier coordinator listener; the application activates through the guarded protocol only.

Scope is /restore-public/qualify/. The cache allowlist contains index.html, hashed JS/CSS, the three existing actor atlas files, two generated icons, the manifest, notices and build metadata. Every file retains the 2 MiB limit. Oversized precache files fail the plugin build. No runtime network cache, remote asset cache, old LAB route, API, save export, arbitrary navigation fallback or private content is added.

Only the scope root and index.html have the cached navigation fallback. An unknown route does not become a copy of the game. Workbox manages its own prefixed, scope-specific cache; the worker never deletes IndexedDB. Worker imports are installed in the browser's worker script graph and do not require a separate online fetch when a saved worker starts offline.

First-install offlineReady means the active worker answered with its installed build identity after activation. It proves availability of the successfully installed allowlisted shell in that browser context at that moment. It does not mean standalone installation, permanent storage, a completed save write, or protection against browser data removal. The initially open page can remain uncontrolled until its next navigation because clientsClaim is intentionally disabled.

## Update state and ownership

The application owns gameplay pause, checkpoint persistence and the update control record. PWA code owns worker registration and coordination. The store's normal state transitions and control gate are transactional. A gate is not a BroadcastChannel mutex.

1. An explicit update request addresses the actual waiting worker and obtains its exact target build ID.
2. That worker enumerates every same-origin window under this fixture's scope, including uncontrolled windows. Every window must acknowledge PREPARE within five seconds.
3. Each participating app freezes input synchronously and saves its safe world checkpoint before acknowledging. Arena/result/pending transaction/error states refuse. A window with no handler or an unresponsive background window blocks activation. No timeout is treated as consent.
4. Only after every acknowledgement does the requesting client atomically begin the persistent barrier. This order permits the other windows to flush before writes become forbidden.
5. The worker enumerates clients again. A new client causes an abort while the barrier is still preparing. Once this check succeeds, the store marks the gate activating, then the worker calls skipWaiting.
6. A later-opening client must observe the barrier before beginning play; every normal mutation also checks it transactionally. It cannot enter combat or commit a reward through a stale pre-check. Prepared windows remain paused, and reload after observing the expected newly active worker. A newly opened or otherwise unprepared window does not reload an active battle automatically.
7. A new bundle can adopt the active storage build only after the actual active worker (and the controller, if present) returns the same ID. The adoption takes the previously observed activeBuildId and compares it inside its transaction, preventing a delayed old handshake from demoting a newer active build.

The main app must treat a different active build or any barrier as blocked for new play, and provide an explicit restart action for a late old document. A worker-change event alone is not permission to discard unsaved game state.

## Failure and restart

An aborted preparation sends ABORT to all prepared clients. Each may compare-and-clear only its own preparing barrier after verifying that its original worker is still active, then release the paused checkpoint. No barrier is created if a participant refuses before the all-ready step.

An activating gate is never cancelled or expired by wall-clock time. If the initiating document or worker disappears between marking and activation, the saved state stays blocked and the same token/target can retry the bounded protocol. If all clients close, browser-native activation can occur; a later matching bundle may adopt the verified active build and clear the corresponding barrier, including a preparing barrier left by that interruption. Unknown tokens or stale bundles do not clear it. Ordinary adoption retains the exact prepared target check.

A later deployment can replace a waiting worker while the old barrier survives. For this interrupted-update case, the manager can reconcile an already-active superseding bundle: the active worker and controller, if present, must identify the current bundle, with no installing or waiting worker before or after the handshake. The active/controller references must remain the observed objects. The store compares the entire previously observed control record (owner and barrier token/from/target/phase) in one transaction, then aligns only activeBuildId and clears that obsolete barrier. Save and receipts are unchanged. This path does not force worker activation, expire a gate, or accept a merely waiting candidate. A concurrent change invalidates the control proof. If another worker is pending, reconciliation stays blocked until the browser has settled its worker lifecycle.

A noninitiating document whose worker is killed without delivering an abort can remain paused until restart. This is a conservative availability limitation, not permission to drop a save or force another active battle to reload. No expiry lease assumes that a mobile background page remains responsive.

The coordinator's event lifetime is bounded to 18 seconds, its app-side request to 24 seconds, and initial registration waiting to 8 seconds; a slow initial install may complete later through native events. The initial register operation is not cancelled when the UI wait expires. Unsupported or failed service worker registration is reported; online play can continue only under the main app's existing matching-build storage gate. It does not receive an offline qualification.

The protocol is cooperative and scoped to this application's clients. It is not protection against same-origin malicious code, manual developer-tool mutation, browser storage eviction, OS/disk failure or unqualified future releases that stop following the contract. Compatibility with a future schema requires that release's migration tests; success with two same-source build identities is not that proof.

## Integration API

src/pwa.ts exports PWA_BUILD_ID and createPwa(options). Options supply gate.readControl, beginUpdate(token,toBuildId), markUpdateActivating(token), cancelUpdate(token), adoptActivatedBuild(expectedActiveBuildId), reconcileActivatedBuild(expectedControl), prepareUpdate(token), releaseUpdate(token), and optional onChange(snapshot).

Methods: start(), check(), apply(), verifyActiveBuild(), snapshot(), dispose(). apply() returns false for a refusal/error and true once activation was requested successfully; the expected document reload then completes the user-visible update. start() catches platform failures and publishes them. No diagnostics function mutates state.

Snapshot fields: buildId, status, offlineReady, controlled, activeBuildId, waitingBuildId, updatePhase, lastError. status is starting/ready/waiting/updating/blocked/unsupported/error. Storage blocking is determined from the persisted control record, not from a cosmetic PWA error string.

For retry after an interrupted barrier, prepareUpdate must refuse a dirty checkpoint that cannot be committed; a clean previously committed world checkpoint can acknowledge while the matching gate is present. Fresh normal checkpoints are written before the first gate is created.

## Bounded automated qualification

The real worker test serves two actual Vite builds from the same exact checkout. Production output is unchanged. Only public Actions may set QUALIFY_SW_TEST_REVISION=candidate-a or candidate-b; that changes PWA_BUILD_ID and build-info-sw.js while preserving the original source SHA and adding the explicit pwaTestRevision field to inlined metadata. The test records output hashes and the test identity.

Required coverage: first install; cache scope; fresh offline document and saved profile; uncached negative control; an update left waiting during combat; a real unresponsive second window veto; explicit safe activation; the profile and a subsequent real mutation after reload. Chromium service-worker evidence and WebKit game/storage evidence are reported separately. A separate fault-seeded startup case may insert an obsolete barrier into the actual test IndexedDB while retaining the actual current worker, then verify recovery and unchanged saves/receipts. That is a synthetic interrupted-control fixture, not evidence that a real third release replaced a waiting worker. Physical iPhone Safari/standalone/offline/lifecycle acceptance remains separate.

## Source decisions

The existing prompt option is retained; its standard single-window update callback alone cannot establish that other windows have committed their state. The small coordinator supplies that missing handshake while Workbox continues to generate all cache handling. A fully handwritten cache worker and immediate automatic update were not needed.

Primary references reviewed for this integration:
- https://vite-pwa-org.netlify.app/guide/prompt-for-update
- https://github.com/vite-pwa/vite-plugin-pwa/blob/v2.0.0/src/types.ts
- https://github.com/GoogleChrome/workbox/blob/v7.4.1/packages/workbox-build/src/templates/sw-template.ts
- https://developer.chrome.com/docs/workbox/modules/workbox-build
- https://w3c.github.io/ServiceWorker/#register-algorithm
- https://w3c.github.io/ServiceWorker/#installation-algorithm

Dependency versions and license text belong in the committed lockfile and generated notices. Since generated worker code is shipped, notices include installed Workbox packages even when their npm role is development tooling.
