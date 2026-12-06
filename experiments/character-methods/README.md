# Character motion study

Isolated visual feasibility study based on game source `9ced72f02f2aea046015acfe04c72b92d88a4524`. This is not a game release, Phaser integration, combat-system replacement, saved progression, or physical-device qualification.

Serve the repository root with a static HTTP server and open `/experiments/character-methods/`. The current game guardian image is reused by relative path. No build, package installation, external requests, or added runtime dependencies are required. Run the five math/flight checks with `node --test experiments/character-methods/motion.test.mjs`.

## What the comparison can show

- A: unchanged current two-pose source or a new six-pose generated source. The new sheet repeats the same leading leg and FAILED the alternating-contact screen. Neither sheet contains a usable two-handed bow sequence. It is deliberately shown as a failed source, not a recommended finished animation.
- B: native image crops for head, torso, hips, cape, eight limb segments and three independently held weapons. Fixed two-bone lengths, alternating contact/swing feet, counter-moving arms, measured grips, a two-hand bow/string/release study, staff emission and a blade-motion placeholder. Same approximate height, camera and identity as A. Mirror reflects the entire demonstration consistently, not just the weapon.
- Bow and staff have fixed heading at release, swept segment contact, nearest obstacle before target, visible travel and a contact-only demonstration counter. The moving target can leave the flight path. A pause stops the simulation; a single-step button advances 1/24 second; slow playback uses 1/4 time.

The jointed rendering is a Canvas2D screening prototype. It is not proof of natural animation, integration with the pinned Phaser version, acceptable mesh/overlap quality, performance or eight-direction art. Limbs rotate as rigid pieces, boots do not articulate separately, source seams and body proportions require art review. The scalar stance model matches a scrolling reference floor, not actual world navigation or a measured foot-lock result in the game.

## Deliberate limits

One identity, one costume and one painted three-quarter view plus mirror. No separate rear view, start/stop/turn, running, dodge, hit/death, opponent, independent costume persistence, resource costs, target death, combat outcome/rewards or hero swap. Blade motion has no melee-hit demonstration. These are future integration work, not implied by the three weapon buttons. The ranged values are demonstration choices, not approved balance or a complete combat contract. In particular movement firing, pre-release cancellation and post-release swap/death/end-of-battle cleanup still need explicit integration decisions.

## Source provenance

`source.png` is an original native-generated study sheet, preserved byte-for-byte, 1254 × 1254 RGBA, 1,514,311 bytes, SHA-256 `3c859c2221ca34487fd5cd393a883983dfd9b89f916ab3f71ed55e6880362936`. One new generation attempt supplied both the failed frames and usable separated source pieces; no asset editing, external character packs or third-party skeleton runtime was used. Region and grip coordinates are explicit in `study.mjs`; crops are rendered at runtime. The current guardian baseline is reused from `game/public/actors/guardian.png` unchanged.

Do not mass-produce a second costume or migrate the game renderer on the strength of the math checks. Review continuous normal-speed motion first, then qualify the chosen approach in the real game and measure second-sample work.
