# Phaser PWA qualification fixture

This isolated fixture exercises the pinned Phaser toolchain and a small mobile interaction contract. It is an engineering check, not a released game or a claim that a physical device has passed acceptance.

The fixture is built at `/restore-public/qualify/`. The historical experiment remains at `/restore-public/lab/` with its existing package and vendor versions.

## Package boundary

| Tool | Exact version | Purpose |
| --- | --- | --- |
| Node.js | 24.23.0 | Qualification build and checks |
| Phaser | 4.2.1 | Browser game runtime |
| TypeScript | 7.0.2 | Application and test compilation |
| Vite | 8.4.1 | Production build and preview |
| Playwright | 1.65.2 | WebKit journey and bounded Chromium SW smoke |
| idb | 8.0.4 | Transactional IndexedDB adapter |
| fake-indexeddb | 6.2.9 | Development-only transaction tests |
| vite-plugin-pwa | 2.0.0 | Generate the scoped service worker |
| Workbox build/window and modules | 7.4.1 | Pinned build/runtime worker dependencies |

`qualify/package.json` and its committed `package-lock.json` are independent of the historical root package. CI uses `npm ci --ignore-scripts --no-audit --no-fund`. Optional platform packages are retained because the build toolchain needs its platform binaries. Browser installation is an explicit later step using the locked Playwright package.

`scripts/build-info.mjs` verifies the installed direct versions against the source package and lock. `scripts/notices.mjs` collects the license and notice files of installed production dependencies and installed Workbox packages into the public build. The generated `THIRD_PARTY_NOTICES.txt` accompanies the runtime; development tools are listed in build provenance.

## What the qualification workflow checks

The pull-request job runs only for a same-repository PR targeting `main`, when fixture inputs or either relevant workflow change. Fixture README and documentation-only changes are excluded. It checks out the **PR head commit** explicitly.

The sequence is:

1. Verify the source head, fetch the exact PR base for its tree identifier, and validate the dependency allowlist and committed lock.
2. Install the lock without package lifecycle scripts.
3. Run `npm run typecheck`.
4. Run `npm test`: compile the test target and execute `tests/*.test.mjs` with Node's built-in test runner.
5. Run `npm run build`: generate fixture assets, build metadata and runtime notices, then invoke Vite.
6. Install the pinned WebKit browser and Chromium headless shell.
7. Start the production preview on port 4173 and run the affected WebKit game journey, including durable reload and a played first-clear replay.
8. Run one bounded Chromium platform smoke: real SW install, new-document offline navigation, arena update refusal, an unresponsive second client, explicit safe activation, and mock/reservation controls. It builds a second release identity from the same exact source into a temporary directory, preserving the original production `dist`. One separately labelled fault case seeds an obsolete control record in real browser IndexedDB, then verifies recovery under the already active worker without changing state or receipts; it does not simulate three actual worker releases.
9. Check that tracked sources were not changed and preserve bounded evidence.

The job does not test an implicit GitHub merge reference. Before integration, the reviewer must verify the latest PR head, current base, and resulting merge tree. A result for an earlier source or base does not qualify a changed integration.

The historical lab smoke workflow does not select `qualify/**`. This package does not request the historical lab's unit or browser regression suites.

## Evidence and its limits

`build-info.json` in the built fixture and `evidence/provenance.json` identify the source commit and tree, PR base commit and tree when available, test target, package and lock SHA-256 hashes, installed versions, workflow event, run ID and attempt. Build metadata explicitly reports no test result.

`evidence/qualification-result.json` records each check's outcome. Its `checksPassed` value describes the listed checks before artifact upload; the workflow's final conclusion is also required. A failed or skipped check remains visible.

The artifact `qualification-<run-id>-<attempt>` contains only the qualification build and evidence. The workflow rejects a payload of 25,000,000 bytes or more, reserves space for the size report, and retains accepted artifacts for seven days. It does not upload `node_modules`, source-control history, or historical lab builds.

| Evidence | What it establishes | What remains separate |
| --- | --- | --- |
| Source and lock review | Exact intended inputs and dependency resolution | Successful installation or execution |
| Typecheck, unit tests and build | Those checks passed for the recorded source and tool versions | Browser interaction and physical-device behavior |
| WebKit mobile-viewport smoke | The production build passed the scripted browser interaction contract | Installed iOS standalone behavior, hardware performance and device memory limits |
| Chromium platform smoke | Real service worker cache, waiting/activation and coordinated update for two identities of the same source | Physical iOS SW/lifecycle, OS process kill, disk eviction, future incompatible schemas |
| Physical iPhone acceptance | Only observations made on that physical device and OS | Other devices or operating-system versions |

## Persistence and offline behavior

The fixture now uses schema-2 IndexedDB saves with atomic state/receipt commits. Selected hero, equipment, settings, restoration, first-clear rewards and the technical transaction ledger survive a normal reload. An unfinished battle resumes at its committed world entry point, with no offline battle simulation. World movement is checkpointed at significant commands and best-effort lifecycle suspension; it is not written every frame. The app pauses important actions until their transaction commits.

A retry with the same operation ID cannot credit a reward or debit a reservation again. A new operation from an obsolete revision fails rather than overwriting another tab's work. Storage errors pause the app and preserve the previous committed state; corrupt or future-schema records are never silently reset. Schema 1 in the tests is a synthetic migration predecessor: the previous online-only fixture never wrote a durable save.

The service worker caches only the complete qualification fixture after a successful first online preparation. The settings panel reports readiness. Its scope is `/restore-public/qualify/`; it does not control the historical LAB. The application cache and the save database are separate. Browser storage clearing, quota/eviction and device disk failures remain limits of local storage.

Updates wait for an explicit action at a safe world checkpoint. Every open fixture window must acknowledge preparation; an arena or unresponsive window prevents activation. A persistent barrier and build fencing prevent later clients from writing during activation. An interrupted activation stays blocked until recovered, without a clock-based forced unlock. See [PWA-CONTRACT.md](PWA-CONTRACT.md) for the exact cooperative protocol and recovery limits, and [PERSISTENCE-CONTRACT.md](PERSISTENCE-CONTRACT.md) for storage, receipts and migration.

The separate transaction panel uses **test credits and mock offers only**. It supports reserve/commit/refund and replaying the same mock receipt. No payment SDK, account, server or payment request exists. Both normal build commands and Vite configuration reject `QUALIFY_BUILD_MODE=commercial`; a future commercial entry point must exclude the mock adapter and implement real receipt reconciliation.

The read-only `restoreFixture.snapshot()` and `report()` expose save/platform status, actual bundle identity and measurement context; they provide no gameplay setters. Diagnostic benchmarks never write their temporary state.

No trusted server clock is provided. This qualification excludes native builds, simulators, signing, IPA/APK, real payments, production readiness, gameplay approval, physical storage durability, and measured device frame-rate claims.

## One-time lockfile bootstrap

The workflow's push job is restricted to the exact branch `bootstrap/qualification-c-lock-20261206` in this public repository. Ordinary implementation branches do not start this job.

The bootstrap:

- Pins the checkout to the triggering source SHA and verifies the source `package.json` bytes and hash.
- Allows only the eight exact direct dependency versions and the two exact Workbox overrides; it rejects other dependency directives.
- Runs `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`.
- Verifies package integrity entries, registry URLs, direct resolved versions, and that only `qualify/package-lock.json` changed.
- Uploads the generated lock and source provenance before attempting the branch write.
- Confirms the remote bootstrap branch still points to the triggering SHA, then commits only the lock and makes a normal fast-forward push to that fixed branch.

The bootstrap performs no application build, test, browser installation or publication. Its artifact is named `qualification-lock-<run-id>-<attempt>`. A generated lock still needs source review and the normal qualification job after integration into the PR.

## Pages publication

The Pages workflow builds only from an exact `main` commit. It keeps the historical Node 22 vendor preparation, then uses Node 24.23.0 and the isolated lock to build this fixture. It stages both `/lab/` and `/qualify/` and links both from the site root.

Each Pages artifact is named `github-pages-<run-id>-<attempt>`; the deployment step receives that same name. Repeating a workflow attempt therefore cannot select an artifact from a previous attempt by the generic name.

Publication does not repeat the PR tests. Its `build-info.json` uses the `pages-build` context and has no test target. Published source identity is available from `qualify/build-sha.txt` and `qualify/build-info.json`; a deploy conclusion alone does not establish a successful physical-device check.

## Maintainer commands

The workflows are the automated delivery path. These commands document the equivalent fixture operations for a qualified development environment:

```sh
cd qualify
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
npm run build
npm exec -- playwright install --with-deps webkit chromium --only-shell
npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

With the preview running, the smoke command uses:

```sh
QUALIFY_BASE_URL=http://127.0.0.1:4173/restore-public/qualify/ npm run smoke
```

The platform update fixture uses `npm run smoke:pwa` in the public PR workflow. Its second-release identity is deliberately restricted to that CI context. It records this limitation instead of posing as a separate production release.

The browser smoke should write its machine-readable observations and small screenshots under `evidence/`. The workflow preserves those files even when a check fails, provided the artifact bound is satisfied.

## Workflow action sources

The workflows pin their directly referenced GitHub Actions to commits obtained from the official repositories' existing major tags:

| Action | Major | Commit |
| --- | --- | --- |
| [checkout](https://github.com/actions/checkout) | v4 | `11d5960a326750d5838078e36cf38b85af677262` |
| [setup-node](https://github.com/actions/setup-node) | v4 | `49933ea5288caeca8642d1e84afbd3f7d6820020` |
| [upload-artifact](https://github.com/actions/upload-artifact) | v4 | `ea165f8d65b6e75b540449e92b4886f43607fa02` |
| [configure-pages](https://github.com/actions/configure-pages) | v5 | `983d7736d9b0ae728b81ab479565c72886d7745b` |
| [upload-pages-artifact](https://github.com/actions/upload-pages-artifact) | v3 | `56afc609e74202658d3ffba0e8f6dda462b719fa` |
| [deploy-pages](https://github.com/actions/deploy-pages) | v4 | `d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e` |

The official upload-pages-artifact composite internally references upload-artifact's v4 tag. Direct workflow pins do not make that nested reference immutable.
