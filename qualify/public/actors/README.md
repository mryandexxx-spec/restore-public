# Qualification actor resources

These resources support a technical PWA qualification fixture. The original SVG body and weapons are placeholders, not approved production character art.

## Shared resources

- `technical-atlas.svg` and `technical-atlas.json`: one 768 × 384 SVG source loaded once by Phaser as a JSON hash atlas. Eight empty-hand body frames, two independent weapon frames, and one shadow share the same texture.
- `koschei-atlas.png`: reuse of the existing `lab/assets/koschei-atlas.png` from this repository, copied without editing. Expected Git blob: `26f42caeff8bdc7f8fc3c373f013cc3c950204d0`. The integration commit supplies this binary. It is an eight-frame 256 × 256 sheet.

The player body uses a fixed untrimmed 128 × 192 frame and a foot anchor at (64, 176). Hand positions are explicit in `src/assets.ts`; the weapon grip anchor is (64, 144). Mirroring updates the hand position, sprite flip and swing together. Front/back order uses Container child order rather than child depth. Body and weapon are not merged at runtime.

Koschei remains a baseline with its baked visual equipment. Independent equipment is exercised by the technical player body only.

## Timing and ownership

Core fixed-step pose time selects atlas frames. The renderer does not start a second animation or combat simulation clock. Autoattack windup comes from the selected weapon. Skill impact uses the fixture's current 0.12-second core delay. Boss skill is a windup; the attack pose starts on impact.

Domain foot circles and rectangular walls are separate from display objects. One manual Arcade step resolves the movement batch for each core tick. The isometric projection is `sx = 0.72(x-y), sy = 0.36(x+y)`; a world circle projects to ellipse diameters `2r·sqrt(2)·0.72` and `2r·sqrt(2)·0.36`.

The map and arena share one Phaser Game and canvas. Scene shutdown owns local graphics and physics cleanup, while the texture manager retains the shared actor resources. Diagnostics expose actual body/texture/object counts and calls to Arcade step. POST_RENDER counts renderer submissions; it does not prove display presentation, thermal stability, or physical-device performance.

## Qualification limits

This package has been reviewed against the agreed core API and Phaser 4.2.1 source, commit `41be1e462bc600064e498cba370bfa8c5c055a22`. Compilation, browser execution, context recovery, repeated scene-transition measurements, and physical iPhone acceptance are separate checks. No art-quality, runtime, performance, or device PASS is implied by these assets.
