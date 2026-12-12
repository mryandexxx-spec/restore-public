# Game build and verification contract

`game/` is the game foundation. `lab/` and `qualify/` remain independent historical fixtures. No game code imports their runtime, and their saved profiles are not game saves.

## Reproducible inputs

The first game build reuses the already qualified dependency resolution. Only the package name and version differ in the copied lockfile. Direct versions are exact: Node 24.23.0, npm 11.21.3, Phaser 4.2.1, TypeScript 7.0.2, Vite 8.4.1, idb 8.0.4, Playwright 1.65.2, fake-indexeddb 6.2.9, vite-plugin-pwa 2.0.0, and Workbox 7.4.1. Registry URLs and package integrity are verified before installation. Lifecycle scripts are disabled during `npm ci`; explicitly reviewed project build commands run separately.

`npm run build` accepts only `GAME_BUILD_MODE=demo` (also the default). This entry includes mock commerce and cannot be relabeled as a commercial build. A future commercial entry needs its own dependency graph and tests; runtime adapter/storage guards provide independent enforcement.

`build-info.json` records the exact source SHA and Git tree, source commit time, package/lock SHA-256, installed versions, run/event/attempt and, for PR checks, the explicit base SHA/tree. It describes build provenance and never declares a test PASS. Runtime license notices are collected from installed production and shipped Workbox packages; missing notices fail the build. Launcher icons reuse the original procedural project asset generator.

## One game check with explicit ownership

The `Game foundation` workflow checks the exact PR head, not GitHub's implicit merge commit. Nine independent shards fetch the exact event base, validate pins and lockfile, build the same canonical dist, execute the existing real browser routes and clean-source checks; the foundation also runs all unit tests, typecheck, shadow impact audit and the mandatory short native-input journey. The original full foundation journey is retained in its own shard; selective execution is not yet enabled. The final aggregate requires all actual jobs, exact same-attempt receipts, complete file/hash inventories and both map routes. Skipped/failed required checks or missing evidence cannot PASS.

The [independent artifact contract](ci-parallel.md) retains the exact build once, per-shard reports, stills, original native videos and a compact final verdict with manifest. Seven-day retention and no symlinks/unsafe paths; no combined 25 MB / 500-file transfer gate. Actual storage and the separate PWA/runtime resource guards remain subject to review. Before merging, a reviewer verifies current head/base, actual required checks and merge tree; stale green cannot certify an unseen result.

The shared publisher is an actual integration dependency. Extending `lab-pages.yml` for this first game delivery triggers the existing qualification workflow as well; that established check remains intact. Historical LAB tests are excluded because their code, vendors, root packages and test inputs are untouched. A later game-only change does not trigger old qualification tests unless it also changes their runtime or the shared publisher. There is no scheduled full regression and no new private-repository runtime CI.

## Publication

The existing Pages job builds the historical LAB with its original Node 22 vendor path, then qualification and game with the qualified Node version. It assembles `site/lab/`, `site/qualify/`, and `site/game/` as distinct directories, and writes the actual publication SHA to each `build-sha.txt`. The game worker scope is `/restore-public/game/`; it cannot replace the other applications' caches or saved state.

The Pages job binds checkout, build metadata, artifact name and deployment to the same main SHA. Publication acceptance additionally checks main/tree, the successful Pages run and live build identity. CI browser execution is not physical iPhone acceptance, measured device performance, product approval, or commercial readiness.

The running header and Settings expose the embedded appVersion and short source SHA; see [combat integration and release identity](combat-integration.md). A newer network manifest must never relabel an already executing older bundle.
