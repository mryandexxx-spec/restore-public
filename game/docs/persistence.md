# Game progression and persistence boundary

This foundation has one durable authority: `restore-game` IndexedDB, database version 2. It never imports `restore-qualification` data. `progression.ts` owns pure collection and ledger rules; `persistence.ts` atomically stores their results. The combat core receives a committed projection and owns only the current battle.

## Save and actions

`SaveSnapshot` schema 2 contains content/economy family and version, revision, safe world checkpoint, preferences, owned heroes, individual item instances, equipment references, first-clear entitlements, permanent restorations, integer balances, reservations, an optional encounter session and separate collection counters. The current build supports no active expedition. The exported expedition contract describes temporary resources/effects separately and has no automatic path into permanent balances.

The host serializes significant operations and pauses input until their durable acknowledgement. Before entering an arena it commits `begin-encounter` with a unique session ID and the exact world return point. `finish-encounter` derives reward and restoration from that stored session; the caller cannot supply a grant amount. Victory applies reward, restoration, session completion and receipt in one transaction. Defeat, retreat and interruption grant nothing. Ordinary reload does not continue combat or issue offline income: the host explicitly finishes an interrupted session before restoring its world projection.

Reward IDs identify first-clear entitlements, paired with restoration IDs. A later encounter sharing that entitlement cannot re-award it. Different request IDs do not bypass first-clear ownership. Compatible data additions preserve owned state; added definitions are not automatic new entitlements. New games also use an explicit starter collection rather than owning the whole catalogue. Newly introduced resource types start at zero on existing saves, independent of their new-game amounts. Used IDs removed from a bundle, newer configuration versions and unknown families produce explicit errors.

Weapons are individual owned instances. Compatibility and unique equipment references are validated. The selected squad must stay equipped in this demonstrator; an occupied instance must first be freed by equipping another owned item or removing its hero from the squad. Collection edits and upgrades are forbidden during an active encounter. A restored workshop enables a real item-level improvement using the public demo resource. Its amount, costs and configured level ceiling are demonstrator tuning, not production balance or hardcoded content limits.

`reserve` subtracts available balance once; `settle` can commit or refund once and rejects the opposite terminal outcome. All amounts, balances, levels, counters and revisions use safe integer checks. Overflow aborts the complete operation. Pity and target counters have independent stable ID maps but no summons or target selection action is implemented. Time helpers only calculate bounded elapsed time/reset windows; they grant nothing.

## Transaction and error contract

`execute({id,expectedRevision,action})` checks build ownership, current save, the operation fingerprint and revision inside one readwrite transaction covering `state/current`, `receipts/<id>` and `control/current`. The immutable action result, new revision and receipt commit together. The promise resolves only after `tx.done`. Strict durability is requested; unsupported transaction options fall back to default and are reported by diagnostics. Neither option guarantees survival of browser eviction or every device/storage failure.

An identical repeated ID returns the original receipt and the current save, even after subsequent operations. A changed action under the same ID is rejected. New operations require the current revision; a conflict makes the host reload/reconcile, not overwrite the winning state. No network request, timer or non-IDB await occurs inside the transaction. Failure preserves the last committed save and journal; there is no silent reset or automatic database deletion.

Schema 1 is a documented synthetic predecessor used only for migration tests. It has the same durable fields except collection counters. One atomic migration adds empty independent counters and increments revision without changing ownership, balances, preferences, checkpoint or saved time. It is not a migration from any deployed qualification save. Future schemas/database versions and malformed records are preserved with explicit errors. Migrating under a different build owner requires the verified adoption sequence below before retrying `load()`.

## Natural worker activation and build fence

The game uses natural waiting service-worker activation. It never forces activation, calls `clientsClaim`, or sends an activation command. The UI asks users to close every game window and reopen when an update waits. The platform adapter must establish that the actual controller and registration's active worker are the same activated worker, with the exact current bundle ID, before opening storage. `WorkerBuildProof` carries those observed identities; it is a cooperating-client contract, not an anti-cheat token.

`load()` does not adopt an existing save. To adopt a naturally activated new build, the host reads `readControl()`, obtains fresh matching worker identities, then calls `adoptActivatedBuild(expectedActiveBuildId,proof)`. Its atomic compare-and-swap refuses an ownership change that occurred during verification. Every ordinary write, including a duplicate operation retry, verifies the owner. An old window cannot write after a new owner is adopted. Adoption changes neither the save nor the journal.

## Commerce and limits

`CommercePort` is independent of payment SDKs. The demo adapter requires explicit demo mode, and storage independently defaults mock grants off. The commercial contract imports no mock implementation and rejects purchases until a real validated platform integration is supplied. The application build rejects commercial mode while its demo entry includes mock controls. There are no real payments, ads, accounts, cloud sync or server authority.

Targeted synthetic tests cover purity, data expansion, ownership, upgrades, session recovery, receipt replay, revision races, injected transaction failure, acknowledgement ordering, migration, corruption, build fencing and both mock guards. Browser reload/offline/update checks and physical-device acceptance are separate evidence. Local storage and an offline shell are not a cloud backup.
