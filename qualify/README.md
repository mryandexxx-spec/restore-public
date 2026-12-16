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

`qualify/package.json` and its committed `package-lock.json` are independent of the historical root package. Codex uses `npm ci --ignore-scripts --no-audit --no-fund`. Optional platform packages are retained because the build toolchain needs its platform binaries. Browser installation is an explicit later step using the locked Playwright package.

`scripts/build-info.mjs` verifies the installed direct versions against the source package and lock. `scripts/notices.mjs` collects the license and notice files of installed production dependencies and installed Workbox packages into the public build. The generated `THIRD_PARTY_NOTICES.txt` accompanies the runtime; development tools are listed in build provenance.

## Checks in Codex

The qualification and lockfile-bootstrap Actions workflows were retired on
2026-12-16. Codex executes the affected checks from this package using its exact
lockfile. Follow the [current check procedure](../game/docs/codex-checks.md),
record source head/base/tree, selected commands, exit codes and evidence digests.
A game-only change does not automatically request this fixture's complete suite.

For an affected fixture, select the necessary steps: typecheck, test compilation
and named unit files, build, real WebKit mobile journey and/or the Chromium
service-worker smoke. The latter preserves actual offline navigation, update
refusal in battle, an unresponsive client, safe activation and transactional
controls. It builds a temporary second identity from the same source; ordinary
release output is preserved. These assertions remain in the existing tests.

The reviewer checks the current base, exact head and intended merge tree. Missing
or failed required commands remain BLOCKED/FAIL; no automatic Actions fallback,
implicit approval from a deploy badge or fabricated hosted run ID.

## Evidence and its limits

`build-info.json` and `evidence/provenance.json` identify the source commit/tree,
base/test target when supplied, package and lock hashes, installed versions and
execution context. Local execution leaves hosted event/run/attempt fields null.
Build metadata does not declare test success. Preserve local commands, exit codes,
logs and actual browser reports with their hashes, including failed observations.

The old combined 25 MB Actions artifact gate and seven-day Actions retention are
historical transport details. Runtime cache/storage limits and evidence integrity
remain binding. Do not copy private review text or development dependencies into
the public site. Physical acceptance remains separate:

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

## Lockfile changes

The existing lockfile is the starting point. Generate or update a lock in Codex
only for an approved dependency change, with package lifecycle scripts disabled.
Review exact direct versions, allowed registries, integrity entries and the actual
diff before committing. The retired bootstrap branch is not a build service.

## Pages publication

Codex builds the fixture and assembles it alongside the game and historical lab.
The [Pages procedure](../game/docs/codex-pages.md) checks output provenance,
allowlisted files and hashes. The sole workflow uploads and deploys an immutable
prepared package. The three URLs and service-worker scopes remain distinct.

`qualify/build-sha.txt` and `qualify/build-info.json` identify the built source.
Check the live files after publication; a successful deploy only confirms delivery.

## Maintainer commands

Use the pinned Node version and lockfile. These are individual building blocks,
not an instruction to run every check for every task:

```sh
cd qualify
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
node node_modules/typescript/bin/tsc -p tsconfig.test.json
node --test tests/persistence.test.mjs
npm run build
node node_modules/playwright/cli.js install webkit chromium
npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

With the preview running, the affected WebKit journey uses:

```sh
QUALIFY_BASE_URL=http://127.0.0.1:4173/restore-public/qualify/ npm run smoke
```

`npm run smoke:pwa` owns a bounded server and uses a source-bound Codex test context
for the synthetic second worker identity. See the Codex check procedure for the
session and exact-source requirements. Do not set `GITHUB_ACTIONS=true` locally.
Ordinary publication must reject test variants. Browser reports and screenshots
remain local evidence until deliberately saved; failure output is retained.
