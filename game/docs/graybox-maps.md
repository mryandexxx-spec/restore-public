# Playable map qualification

Open **Карта → Отправиться в Лесоречье** in the ordinary game. The existing valley remains available. Returning to it requires reaching the settlement. Both maps use the player's current collection, native movement, existing combat, durable encounter entry/results and the existing checkpoint transaction. No save reset is needed.

![Persistent world](../public/maps/world.svg)

The persistent world has ten named places and several loops, with no required trip through the settlement between objectives. S1 opens the choice of S3 or S4. The default guide advances the main objectives and announces the final path after both seals; optional locations remain selectable. S2 restores a shorter southern return; S3 restores the direct ridge road. The final physical road has two separate seals: **S3 AND S4**, in either order. The bath/S2 and workshop/S5 are optional. The final destination is a reachable path marker; the boss is a later content package.

![Adventure](../public/maps/adventure.svg)

S4 is a separate voluntary session: upper route through the ridge, central route through the hut, lower route around the bank. The root cache and ruins are optional pockets. The cache and its branch stay hidden on the player map and in scene labels until approached; these exported review diagrams show the complete authored topology. Visiting the hut and glade opens two cross connections for the current attempt. Defeating the existing guardian at the eastern source ends the session even with optional enemies alive. HP, cooldowns, ultimate and dodge charges stay in the same live combat state across all sections. Retreat/result returns to the precise world entrance. Reload retains the existing interruption behavior; resumable sessions and the full energy contract belong to later work.

This is a geography graybox using accepted assets and existing enemies, with zero supply rewards for its new proof encounters. It does not represent the final bestiary, restoration art or production balance. No new image dependency, service or payment is introduced.

## Resource ownership

Projected surfaces are 512×512 RGBA. The camera requests bounded visible sections, removes departing images/objects, then destroys their texture before allocating replacements. The qualified phone cap is 16 sections (16 MiB level-zero RGBA); it is independent of total map area. The renderer exposes actual resident keys, created/released counts, bake time and active-section estimates. Scene shutdown, region change and return dispose all owned surfaces. Shared scenery/actor atlases remain shared. Text and driver allocations are additional to the section estimate; the browser smoke measures actual tracked WebGL allocations separately.

No network scene loader is added: geometry and the accepted shared art are part of the current identity-checked PWA shell. Offline readiness therefore follows the existing shell preparation; there is no promise that an unprepared future regional pack works offline. Future distinct art packs must use explicit identity/preflight/cancel/eviction contracts.

## Verification

`tests/graybox.test.mjs` checks real collision connectivity, both final prerequisites, optional branches, actual shortening, prerequisite rejection before entry, source-only victory and bounded section planning. `tests/graybox-smoke.mjs` uses read-only snapshots, native joystick and visible controls for both S3/S4 orders, all three S4 routes, optional pockets, return points, offline checkpoint and complete surface release. Its GL hook estimates level-zero RGBA for live tracked handles; it does not measure total process or physical GPU memory. Headless results do not replace physical iPhone acceptance.

Map diagrams reflect `graybox-layout.ts`. The game map provides current gates, position and a collision-aware route to a selected landmark; it pauses combat while open. Only internal directory scrolling is permitted.
