# Projectile contact and visible enemy bodies

Ranged projectiles sweep against the currently displayed enemy body silhouette
in projected coordinates. This is separate from the ground radius used for
navigation and melee. Original sword reach remains 105; enemy powerful warning
attacks retain their existing reach.

`body-hit-data.ts` contains eight-source-pixel bands of opaque body runs for each
authored pose, translated by its registered foot and render scale. The fixture
uses the actual enemy body image and excludes the independent weapon layer.
Mirroring follows the renderer. Transparent outer image margins are excluded.
The arrow/fire/ice visible core adds 3/10/8 projected units respectively.

The deterministic sweep uses the same visual release correction as rendering,
splits at its bend, and resolves the earliest band contact. It does not sample a
canvas or rely on frame rate. A broadphase bounds test precedes band checks.
World-wall sweeping retains priority, and blocked line of sight rejects contact
with a body protruding from behind a wall. Projectile impact effects use the
same visual path. Range, damage, charge and melee geometry are unchanged.

To regenerate after changing authored body art or registration: run `npm test`
to compile asset metadata, then `node scripts/build-body-hit.mjs` with local
Python/Pillow available. It installs nothing and is not a build-time dependency.
The generated header records the input SHA. New enemy body art requires its own
registered profile; content validation rejects unknown profile IDs.

Focused tests cover swept mirrored body edges, a transparent miss, wall
protrusion, mixed Factory/ordinary timing, and idempotent old-save grants.
Historical replay goldens explicitly retain their old collision profile; current
contact behavior is checked independently. Multi-shot assertions count both
live shots and same-tick contact receipts so a correctly consumed first arrow
cannot conceal the existence of the second shot.
