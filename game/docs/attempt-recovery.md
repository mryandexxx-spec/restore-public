# Encounter attempt recovery

Reference encounters reserve their displayed demo energy only after asset
preparation and confirmed durable entry. Waves and connected areas keep one
attempt. Victory and retreat spend its full cost; defeat spends its displayed
partial cost. Result, ownership, restoration and receipt commit together.

A close or offline download failure preserves the same attempt. Only the last
acknowledged battle checkpoint is durable (periodic fixed-tick and suspension
checkpoints); abrupt termination can lose the unacknowledged interval. A reload
validates the checkpoint, prepares the same assets, claims a new window run ID
and pauses before continuing. Old-window and stale-checkpoint writes are fenced.
Missing assets, graphics context loss and storage errors do not release energy.

For a known-format damaged battle checkpoint, loading first validates every
permanent field and the reservation against the exact compatible content. A
temporary initial battle is used solely to validate the unaffected save; it is
never played or persisted as a replacement. Recovery is refused for a restorable
checkpoint, unknown/future format, terminal checkpoint, incompatible content,
damaged permanent state, stale build or missing authority. If the sole remaining
checkpoint demonstrably fails restoration, one transaction archives the original
under `state/failed-attempt-fault:<revision>`, marks the attempt `released`, restores
the held energy, clears the session, and adds a receipt. It grants no reward or
restoration. An aborted transaction changes nothing; subsequent loads cannot
repeat the release. The world return point and all existing ownership survive.

This is a local demonstrator integrity policy, not commercial anti-cheat or a
promise to recover evicted storage. Device process kill, eviction and sustained
performance require separate physical testing. Numerical values remain test
configuration. Future incompatible migrations must define their own policy.

The v0.1.9 wolf tuning accepts the exact v0.1.8 enemy HP/damage/body tuple in an
acknowledged checkpoint. Its remaining HP and held attempt survive unchanged;
this balance update is not a technical fault. New spawns use the current tuning.
Mixed or otherwise malformed tuples still fail validation.
