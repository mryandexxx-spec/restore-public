# Publishing prebuilt RESTORE Pages from Codex

Codex builds, checks and assembles the site. GitHub only delivers an immutable
package. The only active workflow is the small Pages delivery exception;
ordinary source pushes and pull requests do not start a build or test workflow.

The existing GitHub Pages site keeps its Actions source and its protected
`github-pages` environment on `main`. No Pages settings change is needed.
GitHub documents that Pages deployment itself still uses Actions even when an
external tool builds the site:
[publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
and [custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## What is delivered

The public `pages-artifacts` branch contains only:

```text
pages-manifest.json
site/index.html
site/game/...
site/qualify/...
site/lab/...
```

The artifact commit is never merged into `main`. The site preserves all three
existing routes, their build identities and the lab's six vendor/license files.
The branch contains no workflows. Only `site/` is uploaded to Pages.

`pages-manifest.json` has a sorted map of paths, byte sizes and SHA-256 hashes,
the checked source commit/tree, the canonical game-dist digest, and the digests
of the Codex check and historical-preparation reports. It contains no local report path, review text, test
logs, internal scope rationale or other private evidence. The report itself
stays with the operator's evidence.

## 1. Check and prepare the exact candidate in Codex

Use the qualified Node 24.23.0 / npm 11.21.3 environment. Follow
[Codex checks](codex-checks.md) to create and execute a reviewed, source-bound
check plan. Publishing needs an executed canonical game build and a real
`PASS` report. A documentation-only result without a build is insufficient.

Install qualification dependencies using `qualify/package-lock.json` and make
the lab's three pinned vendor packages available in Codex when needed. The
historical root has exact dependency versions in `package.json`, not a root
lockfile. Preparation checks the three installed versions and fingerprints
their actual source files and licenses before copying them.

The command below causally rebuilds the historical qualification fixture and
regenerates lab vendors from the same clean commit. It never trusts a previous
dist directory or vendor directory merely because its metadata looks current.
The required tests for changed historical fixtures are still selected locally
according to the actual diff; building/copying their files does not claim that
their browser tests ran.

While still checked out at the exact tested source commit:

```sh
node game/scripts/codex-pages.mjs prepare /abs/restore-public /abs/check/result.json /abs/new-pages-package /abs/new-pages-preparation
```

This Codex command reuses the already checked game build, executes
`npm run build` in `qualify/` and `npm run vendor` in the repository root, and
assembles the site. It does not commit, push or publish. It requires two fresh,
separate directories outside the source checkout: the public package and
local preparation evidence. It re-verifies
the recorded plan, actual commands, exit codes, log hashes, saved evidence and
the current game build through the Codex result verifier. It also checks:

- The checkout is clean, and source SHA/tree still match the report.
- Both game and qualification provenance match that source and tree.
- Both worker identities belong to the regular build; candidate A/B workers
  and commercial/native game modes are rejected.
- Game dist matches the exact digest from the successful check.
- Lab input contains only tracked public lab files and six freshly generated
  vendor files whose bytes match the pinned installed sources and licenses.
- Payload consists of allowlisted static files, with no symlinks, hardlinks,
  hidden files, traversal, private directories, evidence or dependency trees.
- Generated route markers and the root index preserve the existing URLs.

Previous generated `qualify/dist`, `qualify/evidence` and `lab/vendor` directories
are preserved under the local evidence directory's `previous/` subtree before
the commands run. Actual command exit codes, log hashes, tool versions and
new file inventories are saved in its `result.json`. Only that receipt's digest
enters the public manifest. Old outputs cannot satisfy a new preparation.
Missing dependencies or failed generation produce a failed local receipt,
not a ready package.

The command returns the manifest SHA-256. Verify a saved package with:

```sh
node game/scripts/codex-pages.mjs verify /abs/new-pages-package <manifest-sha256>
```

Missing, additional or modified files, unexpected package-root entries and an
incorrect manifest digest fail verification. A digest verifies the selected
bytes; it does not independently approve the test plan or a release.

## 2. Integrate and record the immutable artifact

The operator reviews the actual diff and required checks, obtains the required
independent review, and performs the guarded source merge. A technical
`PASS` or `mergeAdmission: NOT_EVALUATED` is not merge or publication authority.
The final merged-main tree must equal the checked source tree. Normal and
squash merges can both satisfy this condition; SHA equality is not assumed.

Commit the package's two top-level entries to `pages-artifacts` using normal
guarded Git writes or the authenticated connector. Preserve previous branch
history and use the exact resulting commit SHA, not a mutable branch name.
Read back its full tree/blobs. Make that artifact commit available in the
local Git object database, for example by fetching the verified commit.

Then check out the exact merged `main` with a synchronized local `main` ref and
generate a proposed release pointer:

```sh
node game/scripts/codex-pages.mjs pointer /abs/restore-public /abs/new-pages-package <artifact-commit> <merged-main-sha> /abs/new-pages-release.json
```

This command writes only the new local JSON file. It performs no Git writes.
It checks the artifact's entire Git inventory and blob identities against the
verified package, the actual checked source tree, and the exact merged main.
The pointer contains only immutable public identity fields:

```json
{
  "schema": 1,
  "kind": "restore-pages-release",
  "repository": "mryandexxx-spec/restore-public",
  "artifactCommit": "<full-artifact-commit-sha>",
  "sourceSha": "<full-tested-source-sha>",
  "sourceTree": "<full-tested-and-merged-tree-sha>",
  "publishedFromMainSha": "<full-merged-main-sha>",
  "manifestSha256": "<sha256-of-pages-manifest.json>"
}
```

The sample is explanatory; use the generated JSON, not placeholders.

## 3. Publish through a pointer-only main commit

Recheck current remote main and the release admission. Use an expected-head
guard to add/update `.github/pages-release.json` on `main` in a new single-parent
commit whose parent is exactly `publishedFromMainSha`. This small release
marker is the only file that may change in that commit. It does not merge or
edit application code. If main moved, stop and reevaluate the source tree and
checks; do not force the marker onto another parent.

Only this pointer path triggers the Pages workflow. The workflow:

1. Checks out the exact marker commit and its parent.
2. Verifies that only the pointer changed, that its parent/tree are exact, and
   that live GitHub main still equals the marker.
3. Checks out the exact artifact commit without persisting Git credentials.
4. Verifies the package's manifest, full public inventory and source identity.
5. Uploads the prebuilt `site/` and rechecks live main before deployment.
6. Deploys that exact run-attempt artifact.

It uses the hosted runner's Node/Git only for these lightweight integrity
checks. It has no dependency installation, build, game tests, browser tests,
asset production, schedule or manual-dispatch fallback. Its permissions are
`contents: read`, `pages: write` and `id-token: write`. The existing pinned
Pages actions and main-only environment are retained.

An old run cannot intentionally redeploy over a newer main: the live-main
check rejects it. A new source commit during delivery can stop the run; finish
the new source's admission and create a fresh release marker. Release writes
remain serialized; these checks do not claim an atomic transaction between
GitHub's branch API and Pages deployment API.

## 4. Confirm the live release

After delivery, check the actual deployment and fetch the live route identities,
game version and relevant asset hashes against the saved manifest. Verify the
PWA behavior required by the change. The route `build-sha.txt` files describe
the compiled source commit; the pointer separately records its merged-main
commit and release marker. Do not expect a rebuilt artifact for the marker SHA.

Successful delivery means the selected bytes reached Pages. It does not replace
Codex checks, independent merge/release review or physical iPhone acceptance.
If a required check is blocked, retain the current published site and save the
checkpoint; do not manufacture a PASS or restore Actions as a build fallback.

No initial release pointer is included merely by installing this process.
The first genuine release uses the same procedure after its required checks.
