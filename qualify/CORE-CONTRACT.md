# Qualification fixture: domain and clock contract

This isolated diagnostic code does not define production balance or persistence. Progress survives only while its in-memory state exists. Numbers, generic characters and the artificial stress workload are test fixtures.

## Ownership

One host-owned FixedClock advances core.step at exactly 1/60 s. A render callback may advance zero, one or several ticks. The clock caps catch-up at five ticks and reports discarded elapsed time; pause/foreground must call reset, so hidden time is not simulated. Rendering at 30 or 60 does not change domain time.

Phaser-independent core owns state, commands, combat and transitions. A live MovementPort receives all actors and walls once per fixed tick; the Phaser adapter must manually step Arcade exactly once, with its automatic update disabled. The reference circle/wall solver is for domain tests or explicitly labelled diagnostics. state.movementMode does not prove which external engine an adapter uses; the renderer reports its own Arcade evidence.

## Public API

- createState(content?), command(state, { type, id? }), step(state, input, dt?, movement?).
- Commands: scout, decline, enter, retreat, return, swap, equip. Invalid commands return false without executing the requested change. IDs come from content arrays.
- Input: x/y in -1..1 and ability1/ability2/dodge edges. Host consumes action edges once, including when a render advances two ticks.
- getView returns the active hero and weapon, hp/maxHp, boss, encounter, cooldowns, message, result and allowed-action flags. getZone/getActiveHero/getWeapon/getEncounter are available.
- State phases: world/scout/arena/result. result.kind is victory/defeat/retreat. A separate return command restores the exact entry position.
- state.player uses x/y/radius/hp/maxHp/facing/pose/poseTime; its heroId/weaponId follow selection. enemies have the same actor fields, kind/color/damage and a locked telegraph {x,y,radius,remaining,duration}.
- content.heroes/weapons/encounters are arrays; world/arena contain bounds, walls and spawn. Rectangle fields are x/y/width/height in logical world units. Rendering projection does not alter physics coordinates.
- effects and events are bounded; consume events by monotonically increasing id. Their counts cannot grow without bound across scene transitions.
- Equip is permitted outside combat. Swap preserves per-hero hp/equipment and cancels that hero's pending attack. Ordinary entry restores the fixture squad to full health. First-clear restoration/reward IDs are idempotent in memory only.
- Abilities: ability1 wave damage; ability2 ward heal/pulse; dodge grants a short evade window. Wall collision and attack line-of-sight apply. Enemy movement is bounded local steering, not general pathfinding.

## Diagnostic workload

createBenchmarkState('normal' | 'stress') uses finite high hp to keep 1 or 6 enemies active. benchmarkInput(state, tick?) returns deterministic patrol and action edges without randomness. The host retains/restores the user's ordinary in-memory state around a benchmark. These loads are not promises about production capacity. Record preset, actor count, renderer settings, duration and whether reference or Arcade movement ran.

## Targeted verification

Compile src/core.ts and src/clock.ts with TypeScript into test-build/core.js and test-build/clock.js (ES modules); then:
node --test qualify/tests/core.test.mjs

The tests cover voluntary transitions, exact return point, replay first-clear handling, hit timing/range/wall occlusion, swaps, actual abilities and telegraphs, wall/dash contract, explicit movement-adapter boundary, 30/60 simulation parity, capped catch-up and extra data IDs. Reference-collision tests do not qualify Arcade or a physical device.
