# Combat feedback

Feedback reads fixed-step results; it never changes damage, cadence, cooldowns,
charge, collision, invulnerability, AI or persistent progress. Hit facts snapshot
actual HP loss, target, owning hero (for player hits), fatal outcome, direction and
auto/skill/ultimate tier. A blocked or missed attack produces no successful hit cue.
A dodge snapshots its departure point. Released projectiles retain their owner.

The blade trail starts at the existing impact tick, including directional melee
skills. It is a compact follow-through rather than a damage-range indicator.
Small tapered triangles preserve the crescent at the phone's zoom. General path
simplification can erase thin curved polygons. One feedback Graphics and one
ground warning Graphics are reused per scene. No emitter, timer or extra texture
is created. New decorative rays/flecks/dust are capped at 96 per render (48 at
30FPS; 24 with reduced motion); essential contact centres and warning boundaries
remain readable. Fire rises in short flecks; ice falls in angular chips. Neither
implies a gameplay status. The existing projectile renderer owns the contact burst.

A small local lean and warm tint accompany damage. The registered foot and grip
stay attached, movement/input remain live, and a new attack/dodge suppresses the
lean. `prefers-reduced-motion` removes lean/tint and reduces moving debris.
There is no hit-stop, camera movement, full-screen flash or new audio.

Core TTL catches skipped simulation frames. A bounded presentation timeline also
lets the final fatal contact settle after the result freezes simulation time.
Old cues cannot restart on repeated render, pause/resume, retreat, scene change or
hero replacement. Final melee follow-through can finish with the lethal contact.

Review the current visuals normally. Append `feedback=before` to compare with the
previous hit/slash/warning presentation on the same save. The independent
`feel=before` projectile comparison remains available. No save reset is needed.

Validation: original 64 melee traces (180 ticks each) and existing 864 projectile
traces, focused lifecycle tests, matched real-renderer A/B fixtures in both mobile
orientations, reduced-motion 30FPS warning/dodge, and the existing actual game
journeys. Test fixtures use a paused browser clock for precise still frames;
the separate motion clip uses a real clock. Fixtures are served from source in
tests and are not built or precached into the public game. Physical device feel
and sustained performance are separate acceptance steps.
