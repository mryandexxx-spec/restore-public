# Runtime architecture and extension contract

This is the canonical engineering contract for `game/`. Read the relevant row
and its tests before changing behavior. Earlier foundation and lab documents
describe their releases. Use this contract for current ownership and dependency
rules. Keep [checks](codex-checks.md), [delivery](codex-pages.md),
[storage](persistence.md) and [budgets](resource-budgets.md) for their procedures.

## Ownership and dependencies

Paths below are relative to `src/`. The host chooses the profile. It sends
typed actions to the store or commands to the simulation. The renderer and UI
consume projections. A prediction never establishes ownership.

| Owner | Interface and permitted dependencies | How to extend |
| --- | --- | --- |
| `main.ts` | Only game entry. Wires clock, input, renderer, storage, worker, demo commerce and the domain. `creature-reference.ts` owns the separate sample page. | Choose one profile at composition, never load the other entry as a module. Factory, hero lab, trials and bestiary lab keep their own databases and v2 rules. |
| `content.ts`, `factory-content.ts`, `graybox-content.ts` | Typed definitions, stable IDs, physical geometry and lookup. `chapter.ts` composes the ordinary campaign. `equipmentContent` adds the chapter weapon variants. | Extend definition lists with unique IDs. Run `validateContent`, `validateChapter` and `validateRates`. A valid structural fixture alone does not provide equipped art, legal rewards or complete UI. |
| `chapter-arenas.ts`, `graybox-layout.ts`, `thicket.ts`, `story.ts`, `map-navigation.ts` | Region, encounter, gates, placement, restoration and aftermath. `siteFor` binds related events. `canApproachEncounter` and `nearby` decide physical access. | Bind an encounter to its actual region, accessible point, objective, reward and prerequisites. Test every entrance, closed gates, both branch orders, bypasses, return points and restoration. Map paint and hints cannot unlock a site. |
| `activities.ts`, `rhythm.ts` | Versioned definitions, offered encounters and encounter-specific layout/HP changes. | Register an event with stable site and award IDs. Keep prior definitions for reservations. Rotate through the ledger after a win. Reuse objective handlers and the same scout admission. |
| `stats.ts`, `core.ts` | Shared HP, auto, reach, ability, defense and equipment projections. `command` and `step` own live state, activation, cooldown, contact, order and objectives. Projectiles, hostile patterns, thicket and dragon specialists stay typed. | Reuse existing mechanics through data. A new mechanic needs a typed specialist at its actual application point. Keep cast, release, interruption, contact and reward distinct. Test genuine contact, misses and owner changes. Never branch across shared systems for a new hero ID. |
| `battle-resume.ts` | `captureBattle` and `restoreBattle` preserve and validate versioned combat state. | Pair new persistent effects with bounded fields, old defaults and restore tests. Keep 60 Hz simulation independent of 30/60 display cadence. Preserve seeded ordering, projectile ownership and animation-safe emitter timing. |
| `progression.ts`, `validation.ts` | `SaveSnapshot`, `migrateSave`, `validateSave`, `applyAction`, `attemptQuote` and `toProgressView`. Sole durable domain transition. | Add a typed action and validate inputs, entitlement, cost, active session and the resulting snapshot. Preview using the same pure operation on a copy. Never trust a client-supplied amount. |
| `growth.ts`, `equipment.ts`, `rewards.ts` | Instance ownership, rank, XP, claims, slots, recipes, versioned rates and costs. Called by the ledger, queried by views. | Add a recipe with slot and unlock, link a weapon definition where needed and reuse `craftQuote`. Test duplicates, transfers, no funds, retries, old rights and exact source totals. Only committed rights feed `pending`. |
| `practice.ts` and `practice-ui.ts` | Read-only admission, validated copy, temporary team and normal combat commands. | Add a training goal against confirmed `resolution.ts` events. No persistent actions, RNG progress, prices, reservations, awards, worker writes or training-only combat engine. Compare the entire save before and after. |
| `hero-hub.ts`, `hero-values.ts`, `ui-factory.ts`, `scout.ts`, map and battle views | Use content and domain projections. Pass intents through the host. `resolution.ts` is a bounded diagnostic projection since last restore. | Render a prediction separately from its ACK. Record only actual effects. Never settle from a view, animation, diagnostic count or cached rate. Exercise cancellation, retry, both orientations and the smallest supported viewports. |
| `persistence.ts`, `pwa.ts`, `mock-commerce.ts` | IDB state and receipt in one transaction, expected revision, operation replay and active build fence. Worker adoption and demo adapters are platform concerns. | Preserve retries, build proofs and old client refusal. Never enable production payments through the demo ledger. No silent reset, forced update or incompatible rollback. |
| `renderer.ts` and asset specialists | Phaser consumes projections and emits input via host callbacks. `factory-plan.ts` and `factory-residency.ts` bound active resources. | Keep contact geometry independent of cosmetics. Preserve selected-only loading, cancellation, eviction, offline fallback, precache and decoded-memory caps. Measure changes and provide asset source/license before adding material. |

The ordinary hero panels and the settings subpages are presentation modules.
See [UI Factory](ui-factory.md) for projections, original symbol ownership,
thumbnail sources and lifecycle. Route all intents to the existing host.
A confirmed result may reopen the previous receipt in the paused world.
Never replay settlement or reconstruct rewards on return. Keep preview state
outside the save and outside the renderer texture registry.

## Compatibility

Content schema 1, ordinary `restore-foundation` content version 9, IDB version 2,
save schema 2, growth version 1 and ledger rules 3 are separate version axes.
`DEMO_LEDGER` v1 and `Q2_LEDGER` v2 remain supported. An active old session
finishes under its original rules before upgrading. Battle resume v1, encounter
edition, `previous` / `priorRules`, run ID and reward table (absent, 2 or 3)
must agree. Leave unknown editions and future saves untouched. The migration
uses reward identities and historic rates. A previously rewritten record may
lack a per-award price. Apply only the provable supplement. Keep operation
receipts, reservations, issued claims and item instances. Version every change
that could reinterpret a started attempt or entitlement and test old and new
paths including aborts and stale windows.

## Enforcement and bounded exceptions

Run `node scripts/architecture.mjs` from `game/` with the locked TypeScript
version. `codex-check` requires it plus `tests/chapter-architecture.test.mjs`
for runtime and policy inputs. Runtime imports include re-exports, literal
dynamic imports and requires. The domain closure is explicitly classified.
It cannot grow through an unclassified module. Unknown entry scripts,
cycles, platform globals, private paths, lab crossings, unapproved runtime
dependencies and training writers fail. The two practice modules have narrow
named imports. Add a module only after checking its owner and direction.
Type-only references to domain shapes do not create runtime edges.

The contact geometry path currently reads pure frame data through
`projectile-body → actor-assets → actor-art-data`. The asset owner must keep
`actor-assets` free of runtime Phaser and platform access. Move that data
boundary before introducing any such access. Existing versioned kit dispatch
in `core` and `stats` and profile selection in `main` remain explicit.
The combat and host owners must extract a tested handler before extending
those switches to a new family. There is no cycle waiver or file-size rule.

Inspect dynamic behavior separately. An AST check cannot prove semantic
ownership, lifetime of an effect, price correctness, physical performance or
validity of art. Reuse `chapter-trace` for parity, `chapter-effects` for
contacts, `chapter-growth` for transactions and `chapter-world` for routes.
Use the named architecture fixtures for synthetic data extensions and
negative boundary cases. Run affected native journeys. Explain exceptions
with a precise edge, owner, reason, test and removal condition. No new
dependencies or services without evidence, approved scope and license checks.
Preserve strict types, validation and tests. Independent review covers
behavior, compatibility, changed evidence and check policy.
