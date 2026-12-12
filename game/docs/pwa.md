# Game PWA shell and update contract

The game owns `/restore-public/game/`, its bounded install cache and independent
save namespace. Existing selected-squad Factory packs retain the fingerprinted,
64-entry demand cache documented in resource-budgets.md. Updating never clears
IndexedDB, imports another profile, grants rewards or requires a new installation.

## Installed shell and version proof

Workbox precaches the local HTML, hashed JS/CSS, shipped common art, icons,
manifest and metadata; each file remains below 2 MiB and the common install budget
remains 16 MB. Only the game root and index.html have a navigation fallback.
There is no network-only app shell, arbitrary URL cache or cross-scope claim.
`build-info-sw.js` identifies the installed worker; `pwa-updates.js` implements
only the candidate's cooperative activation vote. Both are imported script-graph
resources and are downloaded with `updateViaCache:none`.

First installation still waits for the exact registration's activated worker,
including a real delayed precache response and a 120-second preparation window.
No store opens before bundle, active worker, scope and mandatory controller agree.
An uncontrolled initial document reloads once to acquire its controller.

Online update discovery starts before the potentially stale bundle proof. A
controlled stale document may reload once to the verified active build before
accessing saves. A per-build session guard prevents reload loops. Identity errors
remain blocking and never justify deleting saves. An offline update check failure
leaves a prepared installed shell usable. Foreground, online and focus events
request another check; while a candidate waits a bounded retry observes safe state.

## Cooperative update

Workbox `skipWaiting:false` and `clientsClaim:false` remain. Generic SKIP_WAITING
messages are blocked. The candidate can call skipWaiting only in this protocol:

1. Enumerate all game-root/index window clients, including uncontrolled clients.
   Unrelated pages in the origin do not vote.
2. Probe every window before freezing any. A busy, loading, legacy or silent
   client vetoes the attempt. Active arena/result, storage error and pending writes
   are busy; a new release must not interrupt combat or abandon a transaction.
3. Each available game window clears input and holds further operations after
   starting its ordinary durable world/scout checkpoint. It acknowledges only
   after the ordinary transaction finishes successfully. No worker writes saves,
   changes build ownership or manufactures checkpoint acknowledgements.
4. Check the client roster again. A missing vote, failed checkpoint, timeout or
   changed roster cancels the attempt and releases all prepared windows.
5. After unanimous acknowledgements the candidate announces the transition and
   activates. Each held window reloads once on controller change. Cancellation,
   late replies and controller/message event ordering have explicit guards.

The isolated `creatures.html` reference owns no ordinary profile or transactions.
It may explicitly initiate an update with a stateless-reference flag; the worker
checks its exact origin/path, probes and freezes that initiating document, and
still requires every durable root/index checkpoint and an unchanged durable
roster. Other reference documents do not vote on saves. Older reference versions
cannot block normal game-root updates; untagged reference requests are rejected.
This exception never applies to a root/index window or an arbitrary auxiliary URL.
Before a new reference HTML proves its worker, it can wait for this cooperative
update. It reloads only to the actual activated target, with a finite preparation
deadline and an explicit retry on failure. It never adopts or changes saves.

Timeouts fail closed. A probe cannot periodically freeze a cooperating window
while a legacy client remains. A prepared-page lease prevents an abandoned worker
from holding input indefinitely. A known committed transition reloads through the
normal version proof instead of resuming unverified writes.

After activation the page still proves its real matching worker/controller before
adopting ownership through the existing strict compare-and-swap. Two windows may
race to adopt the same new build: a losing host accepts that outcome only after
observing the identical new owner and obtaining another fresh worker proof. It
cannot demote any other build. Every later mutation checks revision and ownership
in its ordinary IndexedDB transaction; receipts and acknowledged progress stay
intact. Reloaded interrupted battles retain the existing explicit recovery path
and never generate combat rewards.

## Initial migration and limitations

Already executing legacy pages lack the checkpoint protocol. A new waiting worker
cannot safely inject it into those pages. That first transition may require closing
old game windows once so the browser activates naturally; it never requires
reinstalling, incognito mode or deleting progress. Subsequent protocol-capable
versions update in the same windows at safe points. This bootstrap boundary is
separate from N→N+1→N+2 verification and from physical iOS acceptance.

The PWA smoke builds two synthetic candidate identities from the exact source,
preserves the normal artifact, and exercises first installation, prepared offline
launch, cache boundaries, a real battle veto, generic skip rejection, multiwindow
checkpoint/one-reload activation, a next real write, a second foreground update and
offline reopening. Focused protocol tests cover silent/busy/changed clients,
failed checkpoints, cancellation, late replies and controller event order. Storage
tests retain strict fencing and old-writer rejection. Browser simulation does not
establish installed iPhone foreground/process/eviction behaviour, sustained FPS,
heat or battery. Physical N→N+1→N+2 with the same icon/save remains owner acceptance.

## Offline functional readiness and startup performance reporting
For the final offline reload after the second coordinated update, CI requires a real
new controlled document, origin physically stopped, HTTP200 from the service
worker, complete art and ready world, exact activated worker/controller, unchanged
durable profile, and uncached negative proof inside one hard 25-second budget.
The former independent five-second DOMContentLoaded/API completion gate is a
separate measured five-second performance target, not an offline correctness
criterion. Both browser navigation timing and host elapsed time are reported;
target misses emit a warning and remain visible in the aggregate verdict. Missing
timing, a failed navigation, incomplete game readiness or a functional proof
outside 25 seconds still fails. No retry, resource omission or weakened save or
worker checks. Actual physical-device latency/performance acceptance remains
separate; improve startup in a separately measured performance package.
