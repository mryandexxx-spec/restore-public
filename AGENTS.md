# RESTORE — public engineering instructions

## Execution and delivery

Use Codex for development, asset preparation, dependency installation, compilation,
builds, tests, browser checks, evidence and release preparation. GitHub stores
source history, branches, pull requests and the published site. GitHub Actions
is not a development runner or a fallback when a Codex environment is unavailable.
The only workflow exception is deployment of an already built and checked Pages
package; its success is a delivery result, not a test result.

Read the authorized project context supplied separately and the task scope, then
the relevant technical contracts. Do not copy confidential planning, credentials,
private review text or raw internal archives into this public repository.

1. Read fresh main and task-branch refs; preserve unfinished and parallel work.
   Use an isolated branch. Existing branches must incorporate the current process
   before a pull request is opened or updated.
2. Qualify the actual Codex environment: exact checkout, Node/npm and locked
   dependencies, required browser/tool availability and a durable Git transport.
   Authenticated connectors are a valid transport when shell push is unavailable.
3. Use [Codex checks](game/docs/codex-checks.md) to record exact source/base/tree,
   selected tests, scope rationale, commands, exit codes, logs and output hashes.
   Select affected checks and necessary smoke. Full regression requires explicit
   authorization. Missing required tools produce BLOCKED/NOT RUN, never PASS or
   a silent switch to Actions.
4. Review changed assertions, verification/release policy and affected shared
   contracts independently. A passing local report is not its own merge approval.
   Recheck head/base and expected merge tree, merge with the expected head, and
   verify resulting main. Changed inputs invalidate the relevant evidence.
5. Prepare publication in Codex using [Pages delivery](game/docs/codex-pages.md).
   Publish the exact checked files. Check the actual deployment and live identity.
   Keep game, qualification and lab routes separate. Physical iPhone acceptance
   remains a separate observation.

Keep the dependency pins, save/reward/commerce invariants, both phone orientations,
PWA behavior and runtime resource budgets. No new spend or services without consent.
Do not rerun checks solely to obtain a green badge or duplicate unchanged evidence.
Preserve failures and finish independent work when one check is blocked.

The former Actions CI routing/admission records and `ci-parallel.md` describe
historical deliveries. They do not authorize a new Actions run or require a
fabricated GitHub run/attempt ID for local work.

## Runtime changes

Read [runtime architecture](game/docs/architecture.md) first. Identify the
owner and existing extension point. Reuse typed mechanics and projections.
No second ledger, parallel formulas, new shared-engine ID switches, cyclic
imports or platform dependencies in domain code. Preserve fixed ticks,
snapshot compatibility, locked awards, worker fencing and residency limits.
Version changes explicitly. Require migration and negative tests. No silent
reset, assertion weakening, arbitrary refactor or unapproved dependency.

The architecture command and its fixtures are mandatory in the affected
Codex plan. Review the semantics separately. Reconcile older branches with
this contract before opening or updating a PR. This rule supersedes older
instructions for shared runtime ownership.
