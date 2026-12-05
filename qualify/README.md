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
| Playwright | 1.65.2 | WebKit browser smoke |

`qualify/package.json` and its committed `package-lock.json` are independent of the historical root package. CI uses `npm ci --ignore-scripts --no-audit --no-fund`. Optional platform packages are retained because the build toolchain needs its platform binaries. Browser installation is an explicit later step using the locked Playwright package.

`scripts/build-info.mjs` verifies the installed direct versions against the source package and lock. `scripts/notices.mjs` collects the license and notice files of installed production dependencies into the public build. The generated `THIRD_PARTY_NOTICES.txt` accompanies the runtime; development tools are listed in build provenance.

## What the qualification workflow checks

The pull-request job runs only for a same-repository PR targeting `main`, when fixture inputs or either relevant workflow change. Fixture README and documentation-only changes are excluded. It checks out the **PR head commit** explicitly.

The sequence is:

1. Verify the source head, fetch the exact PR base for its tree identifier, and validate the dependency allowlist and committed lock.
2. Install the lock without package lifecycle scripts.
3. Run `npm run typecheck`.
4. Run `npm test`: compile the test target and execute `tests/*.test.mjs` with Node's built-in test runner.
5. Run `npm run build`: generate fixture assets, build metadata and runtime notices, then invoke Vite.
6. Install only the pinned Playwright WebKit browser.
7. Start the production preview on port 4173, wait for the fixture URL, and run `npm run smoke` against a mobile WebKit viewport.
8. Check that tracked sources were not changed and preserve bounded evidence.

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
| Physical iPhone acceptance | Only observations made on that physical device and OS | Other devices or operating-system versions |

This fixture has an install shell, but this phase does not implement an application service worker, offline update policy, or durable save storage. Cached assets, when added later, will not establish durable saves. No trusted server clock is provided. This qualification also excludes native builds, simulators, signing, IPA/APK, real payments, production readiness, gameplay approval, and measured device frame-rate claims.

## One-time lockfile bootstrap

The workflow's push job is restricted to the exact branch `bootstrap/qualification-b-lock-20261206` in this public repository. Ordinary implementation branches do not start this job.

The bootstrap:

- Pins the checkout to the triggering source SHA and verifies the source `package.json` bytes and hash.
- Allows only the four exact direct dependency versions listed above and rejects extra dependency directives.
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
npm exec -- playwright install --with-deps webkit
npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

With the preview running, the smoke command uses:

```sh
QUALIFY_BASE_URL=http://127.0.0.1:4173/restore-public/qualify/ npm run smoke
```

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
