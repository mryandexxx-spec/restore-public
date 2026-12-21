# Checks in Codex

Codex executes development checks and prepares evidence. GitHub stores source,
reviews and release records. GitHub Actions only transports an already prepared
site to Pages. A successful Pages deployment does not certify game tests.

The operator selects checks for the actual diff and its dependencies. The
executor does not automatically run every historical suite or decide that an
unknown dependency is safe to exclude. Existing gameplay assertions, browser
journeys, resource budgets and native-input proof helpers remain in use.

## Prepare the environment

Use the qualified Node **24.23.0**, npm **11.21.3**, and the checked-in dependency
locks. In a new environment, install dependencies in Codex with
`npm ci --ignore-scripts --no-audit --no-fund` in the required package. Existing
qualified dependencies may be reused with the preparation recorded in the plan.
Do not silently update a pin, manufacture an Actions run or use Actions as a
fallback when the local environment is missing a capability.

Browser checks use Playwright and their existing engines. Qualify actual browser
launch and host dependencies. `RESTORE_RESOURCE_BROWSER_PATH` may identify an
explicitly qualified Chromium/Chrome executable: the plan captures its absolute
path, the prerequisite log records the launched version, and PWA reports record
the path and version. This is not permission to replace WebKit with Chromium or
to call a different browser version equivalent. Physical iPhone acceptance
remains separate.

Use a clean committed candidate checkout and an immutable full base SHA. Do not
run two check executors in the same checkout. The executor creates a worktree
lock; inspect an interrupted session before removing a stale lock.

## Create and complete the plan

From the repository root:

```bash
node game/scripts/codex-check.mjs plan --base <full-base-sha> --out /tmp/restore-plan.json
```

The new JSON is a **NOT RUN** draft. It includes the actual source and base
commit/tree, exact changed paths and digest, and the available unit-test files.
Fill its selections and rationale before execution:

- `checks.install`: run the locked game dependency installation in this attempt.
- `checks.typecheck`: run the existing game typecheck.
- `checks.compile`: compile fresh game test sources; also fresh qualification
  test sources when qualification unit tests are selected.
- `checks.build`: run the existing game build and validate its provenance.
- `unitTests`: explicit repository-relative paths such as
  `game/tests/persistence.test.mjs` or `tests/core.test.mjs`. No glob
  expansion or automatic full unit run. Tests are grouped by their package.
- `browserSuites`: names from the table below, in its order.
- `chromiumExecutable`: `null` for Playwright's browser, or the reviewed absolute
  Chromium/Chrome path captured from the environment.
- `scope.type`: `docs`, `tooling` or `runtime`; `unreviewed` is not executable.
- `scope.rationale`, `dependencyPreparation`, `otherUnitTests`: substantive
  explanations of scope, qualified dependencies and unselected unit tests.
- `scope.coverage`: one entry per actual changed path, in the recorded order,
  with rationale and selected check IDs. IDs include `typecheck`, `compile`,
  `build`, `unit:<repository-path>`, `browser:<suite>`, or `inspection` for an
  explicitly justified review. An entry cannot name an unselected check.
- `scope.excludedBrowserSuites`: a reason for each unselected suite and no
  selected suite. Unknown impact needs investigation or a blocker.
- `scope.fullRegressionApproval`: the actual owner's approval reference and
  scope when every browser suite is deliberately selected. Otherwise `null`.

The CLI validates exact paths, unique selections and changed unit-test inclusion.
Runtime source/assets cannot be classified as tooling: runtime plans require
typecheck, affected unit tests, a fresh build and the existing common smoke.
Browser plans also require fresh compiled test sources. The two map orders are
selected together. The operator and independent reviewer still assess semantic
coverage; these structural checks do not prove that the selected scope is enough.

Game HTML entry points, the PWA configuration and lock changes also require
runtime scope. Changes to Vite, package scripts or build tooling may remain
tooling scope only with a normal build and affected units explicitly mapped to
each sensitive path. The independent reviewer must confirm the stated ordinary
runtime equivalence; the CLI does not infer that a build change is harmless.

| Suite | Existing coverage | Engine |
|---|---|---|
| `foundation` | Native common boot, equipment, voluntary encounter, fight, restoration, durable reopen | WebKit |
| `foundation-full` | Full historical foundation/art journey | WebKit |
| `resource-ui` | Resource cancellation/residency and live R5 screens | Chromium and WebKit |
| `direct` | Direct combat and native motion evidence | WebKit |
| `factory` | Factory combat, mixed roster and feedback | WebKit |
| `creature` | Creature reference and update lifecycle | Chromium |
| `map-forward` | S3 → S4, checkpoints and native kit swap | Chromium |
| `map-reverse` | S4 → S3 and durable map state | Chromium |
| `platform` | Offline documents, failed install and two consecutive PWA updates | Chromium |

The old impact graph remains available as analysis input. Its old Actions route,
artifact and run/attempt admission wrappers are historical and are not an
authority for a Codex run. A reasoned scope is required even if a path graph
suggests exclusions.

## Execute and verify

```bash
node game/scripts/codex-check.mjs run --plan /tmp/restore-plan.json --out /tmp/restore-check-01
node game/scripts/codex-check.mjs verify --report /tmp/restore-check-01/result.json
```

Each output directory must be new and outside the checkout. Use the same
filesystem as the checkout so previous generated directories can be preserved
by atomic rename. Old `game/evidence`, `game/dist` and `game/test-build` are moved
to `previous/`; only this attempt's newly generated evidence can satisfy it.
Selected qualification unit checks similarly isolate old compiled test sources.
The result directory contains:

| File | Meaning |
|---|---|
| `plan.json` | Exact input bytes bound by `planSha256` |
| `result.json` | Actual commands, outcomes, identity, timing and artifact hashes |
| `logs/` | Command stdout/stderr and the local preview log |
| `evidence/` | Current reports and media copied from this attempt |
| `previous/` | Preserved old generated outputs; excluded from current evidence |

The executor checks clean source and plan identity before every command and at
completion. It records argv, package directory, real exit code, signal, elapsed
time, and log digest. It does not execute plan-provided shell commands. Failed
checks stop dependent work; later commands remain **NOT RUN**. Missing inputs or
browser/preview capability produce **BLOCKED**; failing tests or changed inputs
produce **FAIL**. Only a complete selected run with valid evidence is **PASS**.

A built `dist` is hashed immediately and checked again after the tests. The
source/base/tree and Codex session in its build metadata must match the attempt.
Existing common-input, PWA, both-map-orders, native kit-swap, and required native
media validators run for their selected suites. Test-specific synthetic PWA
releases are allowed only in an explicit `codex-check` session with a plan digest
and exact source/base/test-target identity. They remain forbidden in ordinary
publication builds. Historical qualification PWA probes use the same guard with
`QUALIFY_*` identity variables.

`verify` checks the saved plan, expected commands, statuses, exit codes, log and
evidence bytes, current clean source and canonical build again. Keep the report,
plan and evidence together. A missing output is not repaired with a summary or a
previous run's PASS. An incomplete report stays incomplete.

## Receipt and merge boundary

The stable receipt is `schema: 1`, `kind: restore-codex-check`,
`repository: mryandexxx-spec/restore-public`. It contains
`status`, a real `sessionId` UUID, `identity.sourceSha/sourceTree/baseSha/baseTree`,
`planSha256`, `changes`, `commands`, `files` relative to its `evidence/` directory,
`distDigest`, and `buildInfo`. `distDigest` uses the existing
`inventoryDigest(inventory(game/dist))` contract. Commands record `PASS`, `FAIL`,
`BLOCKED` or `NOT RUN`; executed successful commands have exit code zero and no
signal. A plan with no selected build has `distDigest: null` and
`buildInfo: null`, so it cannot be used as evidence for publishing a build.

Every receipt says `mergeAdmission: NOT_EVALUATED` and
`physicalAcceptance: NOT RUN`. Local technical PASS does not approve its own
scope, test changes or merge. The separate independent review binds the actual
repository, current head/base, tested tree, plan digest and result-file digest.
Before merging, recheck current GitHub refs and intended merge tree; merge with
the expected head and verify the resulting tree. A moving base invalidates the
old admission. A Pages transport run is a deployment result only.

The game runner includes selected root/lab/qualification **unit** tests, but it
does not silently launch historical browser regressions. For actual changes to
those fixtures, run their existing affected local browser commands with exact
source identity and preserve their evidence separately. Every required check
must be accounted for before independent admission. There is no Actions fallback
and no physical-device claim from headless browsers.

## Architecture and campaign checks

For runtime plans and changes to architecture policy, codex-check, game
package, Vite or TypeScript configuration, select typecheck, fresh compile
and `game/tests/chapter-architecture.test.mjs`. The executor additionally
runs `node scripts/architecture.mjs` in game and requires its exit status
and log in the verified report. Read [runtime architecture](architecture.md)
for the boundary and fixture policy. The resource-ui suite in Codex adds the
WebKit chapter progression and practice journey to the original checks.

An optional software GL backend for Chromium requires a verified local Mesa
installation, RESTORE_MESA_GL=1 and VK_DRIVER_FILES pointing at its ICD.
Record the actual engine and driver. Keep native controls, effective viewport,
time limits, worker policy and all original interaction assertions.
