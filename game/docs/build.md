# Game build and verification contract

`game/` is the game foundation. `lab/` and `qualify/` remain independent historical fixtures. No game code imports their runtime, and their saved profiles are not game saves.

## Reproducible inputs

The first game build reuses the already qualified dependency resolution. Only the package name and version differ in the copied lockfile. Direct versions are exact: Node 24.23.0, npm 11.21.3, Phaser 4.2.1, TypeScript 7.0.2, Vite 8.4.1, idb 8.0.4, Playwright 1.65.2, fake-indexeddb 6.2.9, vite-plugin-pwa 2.0.0, and Workbox 7.4.1. Registry URLs and package integrity are verified before installation. Lifecycle scripts are disabled during `npm ci`; explicitly reviewed project build commands run separately.

`npm run build` accepts only `GAME_BUILD_MODE=demo` (also the default). This entry includes mock commerce and cannot be relabeled as a commercial build. A future commercial entry needs its own dependency graph and tests; runtime adapter/storage guards provide independent enforcement.

`build-info.json` records the exact source SHA and Git tree, source commit time, package/lock SHA-256, installed versions, the explicit base SHA/tree and execution context. Historical run/event/attempt fields are nullable. It describes build provenance and never declares a test PASS. Runtime license notices are collected from installed production and shipped Workbox packages; missing notices fail the build. Launcher icons reuse the original procedural project asset generator.

## Checks in Codex

The active procedure is [Codex checks](codex-checks.md). The operator creates a
plan for the exact clean head and current base, selects affected unit and browser
checks with a scope rationale, and executes that plan in Codex. There is no
Actions test workflow, scheduled regression or fallback runner. A missing tool,
failed command, changed source or incomplete evidence cannot become PASS.

The local report records the session, exact source/base/tree, plan digest,
commands, exit codes, logs, browser identity and a manifest of the canonical
build. Historical GitHub run/attempt fields remain null during local execution;
they are not fabricated. A build provenance file alone does not certify tests.

Review changes to verification policy, assertions, publication and significant
save/reward invariants independently. Verify the fresh current base, head and
expected merge tree before guarded merge, then check resulting main. Reuse an
unchanged report only when its exact inputs and tested tree still apply. Physical
iPhone acceptance is a separate observation.

Historical lab and qualification checks run in Codex only when their inputs or
contracts are affected. Shared publication changes require coverage of the three
output routes and source/file integrity. They do not automatically require every
historical gameplay suite. Full regression needs explicit authorization.

## Publication

[Pages delivery](codex-pages.md) assembles the checked game, qualification fixture
and lab in Codex, with distinct `site/game/`, `site/qualify/` and `site/lab/` paths.
Each includes its exact `build-sha.txt`; both built applications retain their
source-bound metadata. The game worker scope remains `/restore-public/game/`.

The prepared package is saved in an artifact branch. A small immutable publication
pointer on main starts the sole Pages workflow. The workflow verifies the package
and uploads/deploys its existing files. It does not install game dependencies,
compile, generate assets or run tests. This is the technical Pages exception to
the prohibition on development Actions.

After delivery, verify the actual Pages run, live version, metadata and file
hashes. Deployment success does not replace the Codex check report, independent
review, measured device performance or physical acceptance. For the retired
hosted CI and its earlier releases, see [historical CI evidence](ci-parallel.md).

The running header and Settings expose the embedded appVersion and short source SHA; see [combat integration and release identity](combat-integration.md). A newer network manifest must never relabel an already executing older bundle.
