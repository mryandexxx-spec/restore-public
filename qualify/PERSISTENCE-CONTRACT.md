# Qualification persistence and platform boundary

This module qualifies local PWA storage. The resource names, amounts, offer, schema-1 predecessor and reservation panel are technical fixtures. They do not define production economy, paid products or a server protocol. The older online fixture held progress only in memory and has no durable save to migrate.

## State ownership and checkpoints

The domain owns the current frame and battle. IndexedDB owns durable progression, reward IDs, resource balances, reservations, settings and the latest safe checkpoint. A checkpoint records a world point, selected hero and per-hero weapon IDs; it never imports progression arrays from the live domain. Saving during an arena/result projects to the exact world return point. Reload creates a fresh world state with full fixture health, no enemy, pending hit, cooldown or elapsed offline combat. This is a technical recovery policy, not production encounter persistence.

The host pauses interaction for important commits. It calls checkpoint before allowing arena entry, commits victory immediately before announcing durable success, and commits settings/equipment/checkpoints through one serialized host queue. applySaveProgress mutates only the three domain progression fields after a successful transaction. The host must not save diagnostic benchmark state. visibilitychange/pagehide checkpoints are supplementary; mobile process termination may deliver neither event.

stateFromSave constructs defaults for additional content definitions and overlays saved IDs. Adding definitions for existing mechanics does not require fixed slots. Unknown saved IDs, removed content, invalid points or a different config ID produce an explicit error and preserve the record. Content migration is never a silent reset.

## API

- openPersistence({buildId,dbName?,content?,config?,allowMockCommerce?,onBlocked?,onVersionChange?}) opens the database and returns a FixtureStore. Call load() before mutation.
- load(now?) initializes an entirely new store or migrates the documented schema-1 predecessor atomically. Ordinary reads do not award, advance time, rewrite a checkpoint, adopt a build or change revision.
- execute({id,expectedRevision,action},now?) resolves to {save,receipt,duplicate} only after tx.done.
- Actions: checkpoint, victory, settings, reserve, settle, mock-purchase, explicit reset.
- checkpointFromState, stateFromSave, applySaveProgress, elapsedSince are host helpers.
- close() rejects subsequent writes. diagnostics() identifies the connection and requested durability.

Database restore-qualification, IDB version 2:
state/current holds schema 2; receipts/<operationId> holds each canonical command fingerprint/result; control/current holds update ownership and barrier. Tests use isolated names.

One readwrite transaction covers all three stores. It reads control and canonical save, checks build ownership, command receipt and expected revision, applies the operation and inserts state plus receipt. No network, timer or unrelated await is permitted inside the transaction. A request success alone is not acknowledged as committed. Strict durability is requested where accepted; an unsupported options signature falls back to default and is recorded in diagnostics. Neither mode guarantees survival of every OS/storage failure.

A repeated command ID with the same canonical JSON payload returns its original receipt and the **current** save, even after subsequent operations. Expected revision and wall-clock request time are not part of the command fingerprint. A changed payload for the same ID fails. New IDs require the exact current revision. Two tabs cannot overwrite stale snapshots because check and write share one serialized IDB transaction; the host reloads conflicts rather than silently retrying an obsolete snapshot. Receipts are not pruned in this bounded fixture.

A victory adds its encounter ID to restoration and first-clear reward ownership in the same commit as the configured integer credit. Replaying a cleared encounter with a different operation ID does not credit again. Reservation subtracts available balance exactly once; final commit retains the debit, final refund returns it exactly once. Opposite final outcomes fail. Reusing a reservation ID with different resource/amount fails. Balances, amounts, counters and arithmetic remain nonnegative safe integers.

Explicit reset creates a new generation and initial fixture balances/progression, retaining monotonically increasing revision and old receipts. Retrying an old operation cannot roll back the new state. A new playthrough may clear the same encounter again with a new operation ID. This is deliberate reset semantics, not an ordinary reward replay loophole.

## Failure and migration

PersistenceError.code distinguishes invalid input, corrupt/future data, missing content, revision conflict, mismatched command, insufficient balance, invalid reservation, closed storage, underlying storage failure, pending update, stale build and disabled mock commerce. An underlying DOMException is retained as cause, including quota/abort. Failure aborts the transaction and leaves the previous committed state and journal together.

The schema-1 fixture contains schema,configId,revision,savedAt,checkpoint,restoredIds,rewardedIds,balance,settings?. Migration creates schema 2, generation 0, the configured single resource balance, an empty reservation map and revision +1. It preserves saved time, IDs, value and settings; legacy first-clear IDs prevent re-award. Unknown future schemas/database versions and malformed records are preserved, not deleted. A missing state when journal/control exists is corruption, not a new game.

Blocked database upgrade calls onBlocked and waits for the other connection. versionchange closes this connection and calls onVersionChange('versionchange'); unexpected termination calls the same callback with terminated. The host must pause and display recovery, without repeatedly deleting/reopening the database.

elapsedSince(savedAt,now,maxMs=86400000) returns raw gap, clamped gap and normal/clock-backward/clamped reason. It grants no offline resources and runs no simulation. A backward clock cannot decrease persisted savedAt. This is untrusted local wall time, not commercial server authority.

## Update barrier and build fencing

The PWA manager owns real worker observation, window coordination, freezing and reload. Storage owns an atomic write fence:

- readControl() gives {activeBuildId,barrier}.
- beginUpdate(token,toBuildId) records a preparing barrier after safe clients freeze and flush.
- markUpdateActivating(token) makes the activation intent durable before skipWaiting.
- cancelUpdate(token) can only clear the matching **preparing** barrier. Activating barriers are retried/recovered, never released by a timeout or wall-clock lease.
- adoptActivatedBuild(expectedActiveBuildId) switches ownership to this store's build and clears a matching barrier. The caller must first read control and verify that the real active/controller worker reports this exact bundle build. The argument is a compare-and-swap lease on that observed ownership; a delayed old-worker observation cannot demote a newer owner. Merely fetching a new HTML/bundle is insufficient authority.

For a specific recovery case, reconcileActivatedBuild(expectedControl) aligns control to an already-active later build when an obsolete barrier names a superseded target. The caller must prove that the real active/controller worker matches the current bundle and that no installing or waiting worker exists both before and after the identity handshake. The method never activates a worker. It requires an existing barrier whose target and owner differ from the current build, compares the full observed control (activeBuildId and barrier token/fromBuildId/toBuildId/phase) in the transaction, then changes only control ownership and clears that barrier. Stale proof, no barrier, current ownership or a normal matching target is rejected. Ordinary adoption remains strict. Durable save, revision, balances, reservations and operation receipts are untouched. This recovery is for cooperating application updates, not a bypass of schema/content validation.

While any barrier exists, ordinary writes fail. A newly opened tab reads the same fence before starting. After adoption, an old build fails writes with stale-build. A preparing barrier may legitimately be adopted when all old clients closed and the browser automatically activated the waiting worker; exact active-worker verification is still required. If no barrier exists, worker-proven activation may advance ownership after normal browser activation with no old clients. No generic caller may invoke adoption blindly at load/resume.

These APIs coordinate cooperating application clients, not hostile scripts or user-edited databases. Broadcast messages alone are not a lock. Offline/background/unresponsive windows must veto or delay the PWA handshake. The production architecture must retain this authority boundary when schema/build policies evolve.

## Commerce and limits

CommercePort is an independent interface. mock-commerce.ts creates a qualification adapter only; commercial mode throws. Store-level allowMockCommerce defaults false and gates the grant independently. The qualification build must reject commercial build mode, and a future commercial entry point must exclude the mock implementation and replace local grants with validated/reconciled store/server receipts. A UI label is not sufficient isolation.

There is no real payment, account, cloud sync, anti-cheat, native adapter or import/export promise. Application cache is not a save backup. Browser quota/eviction, clearing origin data, private browsing and user modifications remain outside a local reward-once guarantee. This work does not qualify iPhone disk durability, process-kill ordering, battery, heat or performance.

Focused fake-indexeddb tests exercise transaction invariants, races, injected quota/abort, migration, corruption, ID extension, clock bounds, build fencing and mock exclusion. These synthetic tests do not model WebKit disk or scheduling; actual browser reload/offline/update smoke and physical iPhone acceptance remain separate evidence.
