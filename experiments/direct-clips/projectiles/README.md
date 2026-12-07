# Projectile probe

Isolated shared simulation and Canvas2D presentation, using the original guardian bow/cast clips at256 source body pixels. The standalone HTML embeds all assets. This is a screening prototype, not a second saved game or a Phaser/game-core integration.

Node build.mjs packages the player. Node --test core.test.mjs checks fixed-step release/contact/range/cancellation/pattern behavior. The dedicated public push workflow runs only this probe's tests and a two-viewport WebKit walkthrough using the existing game lockfile. No game build/regression or Pages release is performed.

Patterns and projectile types are data. UI exposes1/2/3 parallel, three-way fan, and three repeated full-gesture shots. Counts above3 are supported/tested by the simulation. Projectile shapes are shared procedural runtime effects, separate from actor pixels; no new generated art is used. Logical flights reuse retired records. A short maxTravel can expire before a target that is inside acquisition range. Contact uses the swept segment and nearest target/obstacle; no hit is assigned before contact. Attacks snapshot type/damage on start. Cancel clears pending releases while flying shots continue; finish clears all.

The playfield is a bounded horizontal-sector study with a complete mirrored view. Dragging and target motion change aim within the sector; it does not qualify a360-degree actor pose set. Flight is a2D gameplay trajectory with a presentation lift offset, not a3D ballistic solver. The staff shot settles its visual lift to the target shield height. Fan spread, damage, ranges and dummy HP are demonstration values, not balance changes. Burst uses one full source animation per release rather than depicting several physical bow draws with one pose.

Moving dummy, wall, range/distance/flight controls, pause/quarter speed, mirror and one/three targets are included. Target dragging is optional; the same controls work with taps. No root scroll; controls can scroll within their bounded panel. Actual iPhone performance/heat/battery, full directional aiming, homing/bounce/piercing/explosions, save/offline integration and live gameplay delivery remain separate.
