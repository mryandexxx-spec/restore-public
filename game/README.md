# RESTORE — game foundation

[Open the game](https://mryandexxx-spec.github.io/restore-public/game/) · v0.1.13

In **Карта → Лесоречье**, clear Околица, then Лесная засека and Заклятая чаща in either order. The eastern pass leads to Змей Горыныч. Tap a head to prioritize it, sidestep the marked attacks and strike between combinations. The bath and workshop are optional.
The map now marks restored sites and shows the remaining seals. Visit **Проклятый двор** to rescue the smith. Select **Мастерская** near the yard to spend supplies on an owned weapon.


**Книга** opens the illustrated field guide. Sightings and victories are recorded from v0.1.12 onward. Previous clears remain intact. Scout liberated Околица for Дозор (+1 supply) or Лесная засека for a rotating Охота (+2). A loss leaves the same hunt available. Both use the normal attempt cost. The previous bestiary URL opens the campaign. The isolated developer profile remains available via `?combat=bestiary-lab`.

A small playable foundation: explore the valley, scout an encounter, choose whether to enter a separate arena, fight with an equipped squad, permanently restore a useful place, and improve an owned weapon. This is early gameplay and placeholder art, not a finished content release or final balance.

The header shows the running version and short build ID, also available in Settings, including offline. Combat presentation reuse and affected verification: [integration standard](docs/combat-integration.md).

## Play

- The left stick moves the active hero. Movement, scouting and restored services do not consume a resource in this demonstrator.
- Approach an encounter and select **Разведать**. The card shows the enemy, warning, objective and first-clear reward; **Уйти** returns to exploration.
- Select heroes and compatible individual weapon instances before entering. The standard squad contains three heroes, with one active at a time.
- Autoattacks happen when a valid target is in range. Two skills, the ultimate, dodge and hero changes are manual. Tap an enemy to give it priority; drag the first skill or ultimate button to aim, or drag far away to cancel.
- The bridge removes a real collision barrier. The workshop unlocks equipment improvement using earned supplies. Replaying a first-clear encounter does not repeat its reward or undo restoration.
- Keyboard: WASD/arrows move, E scouts, 1/2/3 activate abilities, Space dodges. All main actions also have visible controls.

Open the game online once to prepare its offline shell. Progress is local to this browser/device. Lesorechye battles resume from their last durable checkpoint. Legacy encounters return to their saved entry point. A fully installed update applies automatically after every open game window confirms a durable checkpoint and pauses its actions. Battles, unfinished writes and incompatible old windows defer activation. The initial migration from a legacy window may require closing old game windows once; no reinstall or save clearing is needed. See docs/pwa.md for the update and version-proof contract.

The settings panel includes a clearly labelled **test purchase**. It grants a small demo resource amount and never takes money. This demo entry is rejected when built as a commercial application, and storage independently disables mock grants unless explicitly opened in demo mode.

## Implementation boundaries

| Area | Owner |
|---|---|
| Content IDs, definitions, explicit starter grants and references | `src/content.ts` |
| World/scouting/combat/result rules and temporary battle state | `src/core.ts` |
| Collection, unique item ownership, first-clear entitlements, reservations and improvement | `src/progression.ts` |
| Atomic state/receipt transaction, revisions, migrations and build fencing | `src/persistence.ts` |
| Command coordination, commit acknowledgement and interruption recovery | `src/main.ts` |
| Separate world/arena scenes, manual Arcade movement and original placeholder atlas | `src/renderer.ts`, `src/assets.ts` |
| Shared touch/keyboard path, one fixed 60 Hz simulation, optional 30 Hz rendering | `src/input.ts`, `src/clock.ts` |
| Bounded offline shell, worker identity and natural waiting activation | `src/pwa.ts`, `pwa.config.mjs` |
| Demo adapter and future commercial boundary | `src/commerce.ts`, `src/mock-commerce.ts` |

Adding definitions for an existing behavior does not require adding fixed hero, region, weapon or encounter slots to the rules. Catalog definitions are separate from starter ownership; compatible additions preserve an existing profile. New behaviors and future save schemas require their own implementation and checks. The current two encounters, three starter heroes and two weapon families are fixture content, not catalog limits.

The core cannot grant durable rewards. A battle has a persisted session before entry; state, reward, restored function and receipt commit together on completion. The visible result acknowledges that transaction. Duplicate operations return the current committed save, while conflicting revisions require reconciliation. Malformed or future saves are never silently replaced.

## Build and verification

Use the exact toolchain in `package.json` and the lockfile. No new runtime libraries are required beyond the isolated qualified dependency resolution.

The active development executor is Codex. Start with the source-bound plan and
select affected checks in [Codex checks](docs/codex-checks.md). The commands below
are individual building blocks; `npm test` is the complete game unit suite and
is not the default for every task.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
npm run build
npm exec -- playwright install --with-deps --only-shell webkit chromium
npm run preview
```

With preview running, `npm run smoke` exercises the mobile browser journey. `npm run smoke:pwa` starts its own bounded static server and verifies real service workers, fresh offline launch and update preservation. Synthetic next-release identities require an explicit source-bound Codex test context; ordinary release preparation rejects these variants. Build scripts bind output to the actual Git checkout and verify Node/npm and dependency versions.

[Build and publication contract](docs/build.md) · [Persistence contract](docs/persistence.md) · [PWA contract](docs/pwa.md) · [Original actor lineage](public/actors/README.md)

Targeted Codex checks, exact publication identity and physical-device acceptance are separate facts. Browser automation does not measure sustained iPhone frame rate, heat, battery use, OS process termination or storage eviction. Advanced content, reactions, adaptive enemy tactics, full summon/economy/expedition systems, cloud accounts, native wrappers and real payment SDKs remain outside this foundation.
